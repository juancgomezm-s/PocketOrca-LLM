package com.dawoer.npullm;

import android.app.Service;
import android.content.Intent;
import android.os.Binder;
import android.os.Bundle;
import android.os.IBinder;
import android.os.ResultReceiver;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** A native abort in the model runtime must not take down the chat WebView. */
public final class QwenEngineService extends Service {
    // Serialize teardown and subsequent binds, including rapid GPU/CPU switches.
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile boolean cancelled;
    private LiteRtServer server;

    @Override public IBinder onBind(Intent args) {
        ResultReceiver reply = args.getParcelableExtra("reply", ResultReceiver.class);
        if (reply == null) return null;
        worker.execute(() -> {
            try {
                File model = new File(args.getStringExtra("model"));
                if (cancelled) return;
                if (!ModelFileHelper.matchesPublishedQwen(model)) {
                    throw new IllegalArgumentException(UiLanguage.text("模型 SHA-256 不匹配",
                            "El SHA-256 del modelo difiere del archivo publicado.",
                            "The model SHA-256 differs from the published checksum.",
                            "模型的 SHA-256 與發布版本不符。"));
                }
                if (cancelled) return;
                boolean cpu = args.getBooleanExtra("cpu", false);
                File cache = new File(getCacheDir(), "qwen-v0200-cpu");
                if (cpu && !cache.isDirectory() && !cache.mkdirs())
                    throw new java.io.IOException("LiteRT CPU cache: " + cache);
                LiteRtServer candidate = new LiteRtServer(args.getStringExtra("host"),
                        args.getIntExtra("port", 8080), model.getAbsolutePath(), cache.getAbsolutePath(),
                        args.getIntExtra("tokens", 4096), args.getStringExtra("key"), cpu,
                        args.getIntExtra("threads", 4), false, null);
                candidate.open();
                server = candidate;
                if (!cancelled) reply.send(1, Bundle.EMPTY);
            } catch (Exception | LinkageError | OutOfMemoryError e) {
                Bundle error = new Bundle();
                error.putString("error", e.toString());
                if (!cancelled) reply.send(0, error);
            }
        });
        return new Binder();
    }

    @Override public boolean onUnbind(Intent intent) {
        cancelled = true;
        worker.execute(() -> {
            if (server != null) server.shutdown();
            server = null;
        });
        return false;
    }
}
