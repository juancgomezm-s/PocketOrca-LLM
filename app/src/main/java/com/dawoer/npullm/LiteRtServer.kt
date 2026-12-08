package com.dawoer.npullm

import com.google.ai.edge.litertlm.*
import fi.iki.elonen.NanoHTTPD
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.io.File
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.util.concurrent.Semaphore
import kotlin.concurrent.thread

/** Text chat endpoint shared by PocketOrca's streaming chat and non-streaming CLI. */
@OptIn(ExperimentalApi::class)
internal class LiteRtServer(
    host: String, port: Int, modelPath: String, cacheDir: String, context: Int,
    private val apiKey: String?, useCpu: Boolean, threads: Int, mtpRequested: Boolean, private val npuLibraryDir: String?
) : NanoHTTPD(host, port) {
    private val model = File(modelPath).name
    private val qwenComposite = ModelFileHelper.isQwenComposite(File(modelPath))
    private val useAdrenoIr = qwenComposite && !useCpu && npuLibraryDir == null &&
        (android.os.Build.SOC_MODEL.startsWith("SM8550", ignoreCase = true) ||
            android.os.Build.MODEL.startsWith("SM-S918", ignoreCase = true))
    private val gate = Semaphore(1)
    private val engineConfig = EngineConfig(modelPath = modelPath,
        backend = when {
            npuLibraryDir != null -> Backend.NPU(nativeLibraryDir = npuLibraryDir)
            useCpu -> Backend.CPU(threadCount = threads.takeIf { it > 0 })
            else -> Backend.GPU()
        },
        activationDataType = if (qwenComposite && !useCpu && npuLibraryDir == null) ActivationDataType.FLOAT32 else null,
        speculativeDecodingConfig = SpeculativeDecodingConfig(
            if (mtpRequested) SpeculativeDecodingMode.ON else SpeculativeDecodingMode.OFF),
        maxNumTokens = context.takeIf { it > 0 }, cacheDir = if (qwenComposite) ":nocache" else cacheDir)
    private lateinit var engine: Engine
    @Volatile private var closing = false
    @Volatile private var active: Conversation? = null

    fun open() {
        try {
            npuLibraryDir?.let { directory ->
                // QNN opens the DSP skeleton via FastRPC, outside the Android linker.
                for ((key, separator) in listOf("ADSP_LIBRARY_PATH" to ";", "LD_LIBRARY_PATH" to ":")) {
                    val paths = android.system.Os.getenv(key).orEmpty().split(separator)
                    if (directory !in paths)
                        android.system.Os.setenv(key, (listOf(directory) + paths.filter { it.isNotEmpty() }).joinToString(separator), true)
                }
            }
            ExperimentalFlags.enableBenchmark = true
            val previousIr = ExperimentalFlags.gpuUseIrModel
            try {
                if (useAdrenoIr) ExperimentalFlags.gpuUseIrModel = true
                engine = Engine(engineConfig)
                engine.initialize()
            } finally {
                ExperimentalFlags.gpuUseIrModel = previousIr
            }
            if (qwenComposite) verifyDecode()
            start(SOCKET_READ_TIMEOUT, false)
        } catch (e: Throwable) {
            runCatching { engine.close() }
            throw e
        }
    }

    fun gpuPipeline(): String = if (useAdrenoIr) "IrModel" else "default"

    /** Test final-answer decoding on this device before publishing the endpoint. */
    private fun verifyDecode() {
        checkReply("What is 17 times 23? Answer only with the number.", "391", false)
        if (useAdrenoIr)
            checkReply("Responde solo con la palabra azul.", "azul", true)
    }

    private fun checkReply(prompt: String, expected: String, thinking: Boolean) {
        val config = ConversationConfig(maxOutputToken = if (thinking) 96 else 48,
            thinkingConfig = ThinkingConfig(thinking, if (thinking) 48 else -1),
            samplerConfig = SamplerConfig(topK = 1, topP = 1.0, temperature = 0.0))
        engine.createConversation(config).use { conversation ->
            val reply = StringBuilder()
            runBlocking {
                conversation.sendMessageAsync(prompt).collect { reply.append(it.toString()) }
            }
            val normalized = reply.trim().trim(' ', '.', '!', '"', '*', '`').toString()
            if (!normalized.equals(expected, ignoreCase = true)) {
                val sample = normalized.take(80).replace(Regex("""\s+"""), " ")
                throw IllegalStateException(UiLanguage.text("生成检查失败", "Falló la prueba de generación", "Generation check failed", "生成檢查失敗") +
                    " (expected=$expected, output=[$sample])")
            }
        }
    }

    fun shutdown() {
        closing = true
        active?.let { runCatching { it.cancelProcess() } }
        stop()
        gate.acquireUninterruptibly()
        try { engine.close() } finally { gate.release() }
    }

    private fun json(status: Response.Status, body: JSONObject) =
        newFixedLengthResponse(status, "application/json; charset=utf-8", body.toString())

    private fun error(status: Response.Status, message: String) =
        json(status, JSONObject().put("error", JSONObject().put("message", message)))

    // Compression can retain short SSE events until the response ends.
    override fun useGzipWhenAccepted(response: Response): Boolean =
        response.mimeType != "text/event-stream" && super.useGzipWhenAccepted(response)

    override fun serve(session: IHTTPSession): Response {
        if (session.uri == "/health") return json(Response.Status.OK, JSONObject().put("status","ok"))
        if (!apiKey.isNullOrEmpty() && session.headers["authorization"] != "Bearer $apiKey")
            return error(Response.Status.UNAUTHORIZED, UiLanguage.text("API 密钥无效", "Clave API no válida", "Invalid API key", "API 金鑰無效"))
        if (session.uri == "/v1/models") return json(Response.Status.OK, JSONObject().put("object","list")
            .put("data", JSONArray().put(JSONObject().put("id", model).put("object","model"))))
        if (session.uri != "/v1/chat/completions" || session.method != Method.POST)
            return error(Response.Status.NOT_FOUND, UiLanguage.text("未知端点", "Ruta desconocida", "Unknown endpoint", "未知端點"))
        if (!gate.tryAcquire(2, java.util.concurrent.TimeUnit.SECONDS))
            return error(Response.Status.SERVICE_UNAVAILABLE, UiLanguage.text("引擎正在处理另一个请求", "El motor está atendiendo otra solicitud.", "The engine is processing another request.", "引擎正在處理另一個請求。"))
        var streamOwnsGate = false
        try {
            if (closing) return error(Response.Status.SERVICE_UNAVAILABLE, UiLanguage.text("引擎正在停止", "El motor se está deteniendo", "Engine stopping", "引擎正在停止"))
            val fields = mutableMapOf<String, String>()
            if (session.headers["content-type"]?.contains("charset=", ignoreCase = true) != true)
                session.headers["content-type"] = "application/json; charset=utf-8"
            session.parseBody(fields)
            val body = JSONObject(fields["postData"] ?: "")
            require(body.optJSONArray("tools")?.length() ?: 0 == 0) { UiLanguage.text("LiteRT 当前仅支持文本对话，请关闭工具模式。", "LiteRT solo admite chat de texto. Desactiva las herramientas.", "LiteRT supports text chat only. Turn off tools.", "LiteRT 目前僅支援文字對話，請關閉工具模式。") }
            val messages = body.getJSONArray("messages")
            val history = mutableListOf<Message>()
            val system = mutableListOf<String>()
            var prompt = ""
            for (i in 0 until messages.length()) {
                val message = messages.getJSONObject(i)
                val text = message.get("content") as? String ?: throw IllegalArgumentException(UiLanguage.text("LiteRT 仅接受文本", "LiteRT solo admite texto", "LiteRT currently accepts text only", "LiteRT 僅接受文字"))
                val role = message.getString("role")
                if (i == messages.length() - 1) {
                    require(role == "user") { UiLanguage.text("最后一条消息必须来自用户", "El último mensaje debe ser del usuario", "Expected a final user message", "最後一則訊息必須來自使用者") }
                    prompt = text
                } else when (role) {
                    "system" -> system.add(text)
                    "assistant" -> history.add(Message.model(text))
                    "user" -> history.add(Message.user(text))
                    else -> throw IllegalArgumentException(UiLanguage.text("不支持的消息角色", "Rol de mensaje no admitido", "Unsupported message role", "不支援的訊息角色"))
                }
            }
            require(prompt.isNotBlank()) { UiLanguage.text("缺少提示词", "Falta el mensaje de entrada", "Missing prompt", "缺少提示詞") }
            val requestedOutput = body.optInt("max_tokens", -1).takeIf { it > 0 }
            val outputLimit = requestedOutput?.let { minOf(it, engineConfig.maxNumTokens ?: it) }
            val thinking = body.optJSONObject("chat_template_kwargs")?.let {
                val enabled = it.optBoolean("enable_thinking")
                if (enabled && outputLimit != null && outputLimit > 1)
                    ThinkingConfig(true, minOf(512, outputLimit / 2))
                else ThinkingConfig(enabled && outputLimit != 1)
            }
            val config = ConversationConfig(initialMessages = history,
                maxOutputToken = outputLimit,
                thinkingConfig = thinking,
                systemInstruction = system.takeIf { it.isNotEmpty() }?.let { Contents.of(it.joinToString("\n")) },
                samplerConfig = SamplerConfig(topK = body.optInt("top_k", 40), topP = body.optDouble("top_p", 0.95),
                    temperature = body.optDouble("temperature", 0.7), seed = body.optInt("seed", 0)))
            val repetitionPenalty = body.optDouble("repeat_penalty", 1.0).takeIf { it > 1.0 }?.let {
                RepetitionPenaltyConfig(repetitionPenalty = it.toFloat())
            }
            val convo = engine.createConversation(config)
            active = convo
            if (!body.optBoolean("stream")) {
                try {
                    val answer = convo.sendMessage(prompt, repetitionPenaltyConfig = repetitionPenalty)
                    return json(Response.Status.OK, withStats(result("message", answer, "stop"), convo))
                } finally { active = null; convo.close() }
            }
            val pipe = PipedInputStream(65536)
            val output = PipedOutputStream(pipe)
            thread(name = "litert-stream") {
                try {
                    val writer = output.bufferedWriter(Charsets.UTF_8)
                    fun event(data: String) { writer.write("data: " + data + "\n\n"); writer.flush() }
                    val terminal = try {
                        runBlocking { convo.sendMessageAsync(prompt, repetitionPenaltyConfig = repetitionPenalty).collect { msg ->
                            event(result("delta", msg, null).toString())
                        } }
                        withStats(result("delta", null, "stop"), convo)
                    } catch (e: Exception) {
                        runCatching { convo.cancelProcess() }
                        JSONObject().put("error", JSONObject().put("message", e.message ?: UiLanguage.text("推理失败", "Falló la inferencia", "Inference failed", "推理失敗")))
                    } finally {
                        try { convo.close() } catch (e: Exception) { android.util.Log.w("LiteRtServer", "Closing conversation", e) } finally { active = null; gate.release() }
                    }
                    // A client may submit the next turn immediately upon receiving the terminal event.
                    event(terminal.toString()); event("[DONE]")
                } catch (_: IOException) { /* disconnected */ } finally { output.close() }
            }
            streamOwnsGate = true
            return newChunkedResponse(Response.Status.OK, "text/event-stream", pipe)
        } catch (e: Exception) {
            return error(Response.Status.BAD_REQUEST, e.message ?: UiLanguage.text("推理失败", "Falló la inferencia", "Inference failed", "推理失敗"))
        } finally { if (!streamOwnsGate) gate.release() }
    }

    private fun withStats(response: JSONObject, convo: Conversation): JSONObject {
        val stats = runCatching { convo.getBenchmarkInfo() }.getOrNull() ?: return response
        if (stats.lastDecodeTokenCount <= 0) return response
        response.put("usage", JSONObject().put("prompt_tokens", stats.lastPrefillTokenCount)
            .put("completion_tokens", stats.lastDecodeTokenCount)
            .put("total_tokens", stats.lastPrefillTokenCount + stats.lastDecodeTokenCount))
        val timings = JSONObject().put("prompt_n", stats.lastPrefillTokenCount).put("predicted_n", stats.lastDecodeTokenCount)
        if (stats.lastDecodeTokensPerSecond.isFinite()) timings.put("predicted_per_second", stats.lastDecodeTokensPerSecond)
        if (stats.lastPrefillTokensPerSecond.isFinite()) timings.put("prompt_per_second", stats.lastPrefillTokensPerSecond)
        return response.put("timings", timings)
    }

    private fun result(field: String, part: Message?, finish: String?): JSONObject {
        val message = JSONObject().put("role", "assistant").put("content", part?.toString().orEmpty())
        part?.channels?.get("thought")?.let { message.put("reasoning_content", it) }
        val choice = JSONObject().put("index", 0).put(field, message).put("finish_reason", finish ?: JSONObject.NULL)
        return JSONObject().put("model", model).put("choices", JSONArray().put(choice))
    }
}
