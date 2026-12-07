package com.dawoer.npullm

import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URL
import java.util.UUID

internal object GpuComparison {
    @Volatile private var worker: Thread? = null
    @Volatile private var cancelled = false
    @Volatile private var connection: HttpURLConnection? = null
    @Volatile private var snapshot = "{}"
    @JvmStatic fun status() = snapshot
    @JvmStatic fun busyForCaller() = worker != null && worker !== Thread.currentThread()
    @JvmStatic fun cancel() { cancelled = true; connection?.disconnect() }

    @JvmStatic fun begin(manager: LlamaServerManager, path: String, litePath: String, prompt: String, context: Int, threads: Int): String {
        synchronized(manager) {
            if (worker != null || !manager.isIdleOrError || manager.adoptOrphanIfAny(manager.currentPort()))
                return "Detén el servicio activo antes de iniciar la comparación."
            val model = File(path)
            if (!model.isFile || !model.canRead() || !model.extension.equals("gguf", true))
                return "Selecciona un GGUF local legible."
            val liteModel = File(litePath)
            if (!liteModel.isFile || !liteModel.canRead() || !liteModel.extension.equals("litertlm", true))
                return "Selecciona un archivo .litertlm local legible."
            if (prompt.isBlank() || prompt.length > 2048 || context < 128 || threads < 0)
                return "Revisa el prompt (1–2048 caracteres), el contexto y los hilos."
            val rows = JSONArray()
            val report = JSONObject().put("model", model.name).put("liteModel", liteModel.name).put("prompt", prompt)
                .put("context", context).put("threads", threads).put("rows", rows)
            cancelled = false
            fun publish(phase: String, running: Boolean = true) {
                snapshot = report.put("phase", phase).put("running", running).toString()
            }
            publish("Preparando")
            worker = Thread({
                try {
                    for ((id,label) in listOf("ocl" to "GPU", "adreno-b13041" to "Adreno b13041",
                            "litert-cpu" to "LiteRT CPU", "litert" to "LiteRT GPU")) {
                        if (cancelled) break
                        val lite = id == "litert-cpu" || id == "litert"
                        val file = if (lite) liteModel else model
                        val row = JSONObject().put("profile", label)
                        rows.put(row)
                        val key = UUID.randomUUID().toString()
                        val port = ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { it.localPort }
                        try {
                            publish("Cargando " + label)
                            manager.start(file.path,id,port,context,"off",threads,false,0,0,"q8_0","",false,false,key,"")
                            val deadline = SystemClock.elapsedRealtime() + 125000
                            while (!cancelled && manager.isStarting && SystemClock.elapsedRealtime() < deadline)
                                Thread.sleep(150)
                            if (cancelled) break
                            val startup = manager.log().snapshot()
                            if (!lite) parsePlacement(startup, row)
                            check(manager.isRunning) { "El perfil no llegó al estado listo. " + startup.lines().lastOrNull().orEmpty().take(240) }
                            publish("Midiendo " + label)
                            val timings = measure(port,key,prompt)
                            for (k in listOf("prompt_per_second","predicted_per_second","prompt_n","predicted_n"))
                                if (timings.has(k) && !timings.isNull(k)) row.put(k,timings.get(k))
                            if (!lite) parsePlacement(manager.log().snapshot(), row)
                        } catch (e: Exception) {
                            row.put("error", if (cancelled) "Cancelado" else e.message ?: "Error de inferencia")
                        } finally {
                            manager.stop()
                        }
                        check(!manager.portInUse(port)) { "El servidor anterior sigue activo. Comparación interrumpida." }
                    }
                    publish(if (cancelled) "Cancelada" else "Finalizada", false)
                } catch (e: Exception) {
                    publish(e.message ?: "Comparación interrumpida", false)
                } finally {
                    synchronized(manager) { worker = null }
                }
            }, "gpu-comparison")
            worker!!.start()
            return ""
        }
    }

    private fun parsePlacement(log: String, row: JSONObject) {
        val clean = log.replace(Regex("\u001B\\[[0-9;]*m"), "")
        val layers = Regex("""(?im)offloaded\s+(\d+)/(\d+)\s+layers to GPU""").findAll(clean).lastOrNull()
        if (layers != null) {
            row.put("layers", layers.groupValues[1].toInt()).put("total", layers.groupValues[2].toInt())
        }
        val devices = Regex("""(?im)using device\s+([^\r\n]+)""").findAll(clean)
            .map { it.groupValues[1].substringBefore(" - ").take(160).trim() }.distinct().toList()
        if (row.optInt("layers", -1) == 0) row.put("device","CPU (0 capas en GPU)")
        else if (devices.isNotEmpty()) row.put("device",devices.joinToString(" + "))
        val evidence = clean.lineSequence().filter { it.contains("using device",true) ||
            it.contains("layers to GPU",true) || it.contains("model buffer size",true) }.take(18).toList()
        if (evidence.isNotEmpty()) row.put("evidence",evidence.joinToString("\n"))
    }

    private fun measure(port: Int, key: String, prompt: String): JSONObject {
        val c = URL("http://127.0.0.1:$port/v1/chat/completions").openConnection() as HttpURLConnection
        connection = c
        try {
            check(!cancelled) { "Cancelado" }
            c.connectTimeout = 5000
            c.readTimeout = 240000
            c.requestMethod = "POST"
            c.setRequestProperty("Content-Type","application/json")
            c.setRequestProperty("Authorization","Bearer $key")
            c.doOutput = true
            val messages = JSONArray().put(JSONObject().put("role","user").put("content",prompt))
            val body = JSONObject().put("messages",messages).put("max_tokens",64).put("top_k",1)
                .put("chat_template_kwargs",JSONObject().put("enable_thinking",false))
                .put("temperature",0).put("seed",42).put("cache_prompt",false).put("stream",false)
            c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            check(c.responseCode == 200) { "HTTP ${c.responseCode}: " + c.errorStream?.bufferedReader()?.use { it.readText().take(240) }.orEmpty() }
            return JSONObject(c.inputStream.bufferedReader().use { it.readText() }).getJSONObject("timings")
        } finally { c.disconnect(); connection = null }
    }
}
