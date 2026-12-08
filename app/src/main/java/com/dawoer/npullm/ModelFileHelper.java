package com.dawoer.npullm;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * v0.3.0: quant whitelist only. All SAF/content-URI resolution (fd probe,
 * MediaStore, cache copy) was removed together with the v0.2.0 model-pick
 * flow — models now come from the native directory browser as real paths
 * under /storage/emulated/0 (llama-npu.apk verified core).
 */
final class ModelFileHelper {
    // Published text-only GPU composite export; its KV cache is fixed at export.
    static final int QWEN_COMPOSITE_CONTEXT = 4096;
    static boolean isQwenComposite(java.io.File file) {
        return "Qwen3.5-4B_mixed_int4_gpu_composite_v0200.litertlm".equalsIgnoreCase(file.getName());
    }

    static boolean matchesPublishedQwen(java.io.File file) throws java.io.IOException {
        final java.security.MessageDigest digest;
        try {
            digest = java.security.MessageDigest.getInstance("SHA-256");
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
        try (java.io.InputStream input = new java.io.FileInputStream(file)) {
            byte[] buffer = new byte[1024 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        StringBuilder hex = new StringBuilder(64);
        for (byte value : digest.digest()) hex.append(String.format(Locale.ROOT, "%02x", value & 255));
        return hex.toString().equals("50bdbc9196d24b427e8b36175bec357dcb5200986f331f5ecd77ded009c187ef");
    }

    private ModelFileHelper() {}

    private static final Pattern OK_QUANT =
            Pattern.compile("(Q4_0|Q4_1|Q8_0|IQ4_NL|MXFP4|F16|F32)", Pattern.CASE_INSENSITIVE);
    private static final Pattern BAD_QUANT =
            Pattern.compile("(Q[2-8]_K|IQ[1-3]_XXS|IQ[1-3]_S|IQ[1-3]_M|IQ[1-3]_L)", Pattern.CASE_INSENSITIVE);

    static final class Quant {
        final String label;
        final boolean npuOk;
        Quant(String label, boolean npuOk) { this.label = label; this.npuOk = npuOk; }
    }

    static Quant quantOf(String filename) {
        Matcher bad = BAD_QUANT.matcher(filename);
        if (bad.find()) return new Quant(bad.group(1).toUpperCase(Locale.US), false);
        Matcher ok = OK_QUANT.matcher(filename);
        if (ok.find()) return new Quant(ok.group(1).toUpperCase(Locale.US), true);
        return new Quant(UiLanguage.text("未知量化", "Cuantización desconocida"), true);
    }
}
