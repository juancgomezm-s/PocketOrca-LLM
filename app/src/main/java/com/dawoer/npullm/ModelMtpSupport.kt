package com.dawoer.npullm

import android.util.Log
import com.google.ai.edge.litertlm.ModelInfo
import java.io.File

/** Check the embedded drafter before offering speculative decoding. */
internal object ModelMtpSupport {
    @JvmStatic
    fun supports(file: File): Boolean {
        if (!file.isFile || !file.canRead()) return false
        if (file.extension.equals("litertlm", ignoreCase = true)) {
            return try {
                ModelInfo.from(file.absolutePath).use { it is ModelInfo.Llm && it.hasSpeculativeDecodingSupport() }
            } catch (e: Exception) {
                Log.w("PocketOrca", "Unable to read LiteRT-LM capabilities", e)
                false
            } catch (e: LinkageError) {
                Log.w("PocketOrca", "LiteRT-LM metadata reader unavailable", e)
                false
            }
        }
        if (!file.extension.equals("gguf", ignoreCase = true)) return false
        val count = BmoeModelManager.totalShards(file.name)
        if (count == 1) return GgufProbe.probe(file, true).hasMtp
        var hasMtp = false
        for (index in 1..count) {
            val shard = File(file.parentFile, BmoeModelManager.shardUrl(file.name, index))
            if (!shard.isFile) return false
            if (!hasMtp) hasMtp = GgufProbe.probe(shard, true).hasMtp
        }
        return hasMtp
    }
}
