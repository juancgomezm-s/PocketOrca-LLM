package com.dawoer.npullm

import android.os.Build
import android.util.Log
import com.google.ai.edge.litertlm.*
import java.io.File

internal class LiteRtCapabilities(val mtp: Boolean, val npu: Boolean) {
    companion object {
        private val hexagon = mapOf(
            "SM8550" to 73, "SM8635" to 73,
            "SM8650" to 75,
            "SM8750" to 79,
            "SM8845" to 81, "SM8845P" to 81, "SM8850" to 81,
            "SM8950" to 85, "SM8975" to 85
        )
        private val socPattern = Regex("""(?i)^(SM[0-9]{4}[A-Z]?)(?:-[A-Z]{2})?$""")

        private fun soc(value: String?): String? =
            value?.trim()?.let { socPattern.matchEntire(it)?.groupValues?.get(1)?.uppercase() }

        @JvmStatic
        fun inspect(file: File, nativeDir: String): LiteRtCapabilities {
            return try {
                ModelInfo.from(file.absolutePath).use { info ->
                    if (info !is ModelInfo.Llm) return LiteRtCapabilities(false, false)
                    val device = soc(Build.SOC_MODEL) ?: if (Build.MODEL.startsWith("SM-S918")) "SM8550" else null
                    val arch = hexagon[device]
                    val compatible = arch != null && BackendType.NPU in info.supportedBackends(Modality.TEXT) &&
                        info.npuBrand(Modality.TEXT) == NpuBrand.QUALCOMM && soc(info.socName(Modality.TEXT)) == device &&
                        runtimeSupported(info.minRuntimeVersion()) &&
                        listOf("LiteRtDispatch_Qualcomm", "QnnSystem", "QnnHtp", "QnnHtpV${arch}Stub", "QnnHtpV${arch}Skel")
                            .all { File(nativeDir, "lib${it}.so").canRead() }
                    LiteRtCapabilities(info.hasSpeculativeDecodingSupport(), compatible)
                }
            } catch (e: Exception) {
                Log.w("PocketOrca", "Cannot read LiteRT-LM capabilities", e)
                LiteRtCapabilities(false, false)
            } catch (e: LinkageError) {
                Log.w("PocketOrca", "LiteRT-LM metadata reader unavailable", e)
                LiteRtCapabilities(false, false)
            }
        }

        private fun runtimeSupported(minimum: String?): Boolean {
            if (minimum.isNullOrBlank()) return true
            val parts = minimum.split('.')
            if (parts.size != 3) return false
            val required = parts.map { it.toIntOrNull() ?: return false }
            val installed = listOf(0, 20, 1)
            for (i in installed.indices) if (required[i] != installed[i]) return required[i] < installed[i]
            return true
        }
    }
}
