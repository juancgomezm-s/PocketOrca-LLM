(() => {
    const el = id => document.getElementById(id);
    const storeKey = "pocketorca.gpuComparison.v1";
    let last = "";

    function node(tag, content) {
        const item = document.createElement(tag);
        if (content != null) item.textContent = content;
        return item;
    }

    const comparisonLabels = {
        "Comparar cuatro perfiles de Gemma 4 E4B": ["Gemma 4 E4B 四种引擎对比", "Gemma 4 E4B 四種引擎比較", "Compare four Gemma 4 E4B profiles"],
        "Elegir GGUF": ["选择 GGUF", "選擇 GGUF", "Choose GGUF"],
        "Elegir .litertlm": ["选择 .litertlm", "選擇 .litertlm", "Choose .litertlm"],
        "Sin seleccionar": ["尚未选择", "尚未選擇", "None selected"],
        "Prompt para los cuatro perfiles": ["四种引擎共用的提示词", "四種引擎共用的提示詞", "Shared prompt"],
        "Explica en español cómo funciona la memoria caché de un procesador y da un ejemplo práctico.": ["请说明处理器缓存的工作原理，并举一个实际例子。", "請說明處理器快取的運作原理，並舉一個實例。", "Explain how a processor cache works and give a practical example."],
        "Hasta 64 tokens de salida · temperatura 0 · sin reutilizar el prompt": ["最多输出 64 个 token · 温度 0 · 不复用提示词", "最多輸出 64 個 token · 溫度 0 · 不重用提示詞", "Up to 64 output tokens · temperature 0 · no prompt reuse"],
        "Ejecutar comparación": ["开始对比", "開始比較", "Run comparison"],
        "Cancelar": ["取消", "取消", "Cancel"],
        "Resultados por perfil": ["各引擎结果", "各引擎結果", "Results by profile"],
        "Perfil": ["引擎", "引擎", "Profile"],
        "Prefill": ["预填充", "預填充", "Prefill"],
        "Generación": ["生成", "生成", "Generation"],
        "entrada / salida": ["输入 / 输出", "輸入 / 輸出", "input / output"],
        "Dispositivo observado": ["实际设备", "實際裝置", "Observed device"],
        "Capas en GPU": ["GPU 层数", "GPU 層數", "GPU layers"],
        "Sin dato": ["暂无数据", "暫無資料", "No data"],
        "Sin confirmar": ["未确认", "未確認", "Unconfirmed"],
        "Registro de ": ["日志 · ", "日誌 · ", "Log · "],
        "Selecciona el GGUF y el .litertlm de Gemma 4 E4B.": ["请选择 Gemma 4 E4B 的 GGUF 和 .litertlm 文件。", "請選擇 Gemma 4 E4B 的 GGUF 和 .litertlm 檔案。", "Choose the Gemma 4 E4B GGUF and .litertlm files."],
        "Comparación no disponible.": ["无法开始对比。", "無法開始比較。", "Comparison unavailable."],
        "Preparando": ["准备中", "準備中", "Preparing"],
        "Cargando ": ["正在加载 ", "正在載入 ", "Loading "],
        "Midiendo ": ["正在测量 ", "正在測量 ", "Measuring "],
        "Finalizada": ["已完成", "已完成", "Completed"],
        "Cancelada": ["已取消", "已取消", "Cancelled"],
        "Cancelado": ["已取消", "已取消", "Cancelled"],
        "contexto": ["上下文", "上下文", "context"],
        "hilos": ["线程数", "執行緒數", "threads"],
        "Detén el servicio activo antes de iniciar la comparación.": ["请先停止运行中的服务。", "請先停止執行中的服務。", "Stop the active service first."],
        "Selecciona un GGUF local legible.": ["请选择可读取的本地 GGUF 文件。", "請選擇可讀取的本機 GGUF 檔案。", "Choose a readable local GGUF."],
        "Selecciona un archivo .litertlm local legible.": ["请选择可读取的本地 .litertlm 文件。", "請選擇可讀取的本機 .litertlm 檔案。", "Choose a readable local .litertlm file."],
        "Revisa el prompt (1–2048 caracteres), el contexto y los hilos.": ["请检查提示词（1–2048 个字符）、上下文和线程数。", "請檢查提示詞（1–2048 個字元）、上下文和執行緒數。", "Check prompt length (1–2048 characters), context and thread count."],
        "CPU (0 capas en GPU)": ["CPU（GPU 层数为 0）", "CPU（GPU 層數為 0）", "CPU (0 GPU layers)"],
        "El perfil no llegó al estado listo. ": ["引擎未就绪。", "引擎未就緒。", "Engine did not become ready. "],
        "Error de inferencia": ["推理错误", "推論錯誤", "Inference error"],
        "El servidor anterior sigue activo. Comparación interrumpida.": ["上一个服务仍在运行，对比已中止。", "上一個服務仍在執行，比較已中止。", "Previous server is still running. Comparison stopped."],
        "Comparación interrumpida": ["对比已中止", "比較已中止", "Comparison interrupted"]
    };
    function comparisonText(value) {
        if (!value || LANG === "es") return value;
        const key = Object.hasOwn(comparisonLabels, value) ? value :
            Object.keys(comparisonLabels).find(k => k.endsWith(" ") && value.startsWith(k));
        if (!key) return value;
        const locale = LANG === "zh-CN" ? 0 : LANG === "zh-TW" ? 1 : 2;
        return comparisonLabels[key][locale] + value.slice(key.length);
    }
    const panel = el("gpuPanel");
    const labels = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    while (labels.nextNode()) {
        const text = labels.currentNode;
        if (Object.hasOwn(comparisonLabels, text.data)) text.data = comparisonText(text.data);
    }
    panel.querySelector("[aria-label]").setAttribute("aria-label", comparisonText("Resultados por perfil"));

    function rate(value) {
        return Number.isFinite(value) && value > 0 ? value.toFixed(2) + " tok/s" : comparisonText("Sin dato");
    }

    const formats = {gguf:"selectedGguf", litertlm:"selectedLite"};
    const files = {};
    window.onBenchmarkModel = (format, file) => {
        if (!Object.hasOwn(formats,format) || !file?.path) return;
        files[format] = file;
        el(formats[format]).textContent = file.name;
        localStorage.setItem("comparison.file." + format, JSON.stringify(file));
    };
    for (const format of Object.keys(formats)) {
        try { window.onBenchmarkModel(format, JSON.parse(localStorage.getItem("comparison.file." + format))); } catch (_) {}
    }
    el("chooseGguf").onclick = () => bridge("pickBenchmarkModel","gguf");
    el("chooseLite").onclick = () => bridge("pickBenchmarkModel","litertlm");

    function draw(report) {
        el("gpuBegin").disabled = !!report.running;
        el("gpuCancel").hidden = !report.running;
        for (const id of ["chooseGguf","chooseLite","gpuPrompt"]) el(id).disabled = !!report.running;
        el("gpuStatus").textContent = comparisonText(report.phase);
        el("gpuConfig").textContent = [report.model,report.liteModel].filter(Boolean).join(" / ") +  " · " + comparisonText("contexto") + " " + report.context +
             " · " + comparisonText("hilos") + " " + (report.threads || "auto") + " · " + report.prompt;
        const output = el("gpuResults");
        output.replaceChildren();
        for (const label of ["GPU","Adreno b13041","LiteRT CPU","LiteRT GPU"]) {
            const row = report.rows?.find(item => item.profile === label);
            const tr = node("tr");
            const title = node("th",label);
            title.scope = "row";
            tr.append(title);
            const counts = row ? (row.prompt_n ?? "—") + " / " + (row.predicted_n ?? "—") : "—";
            for (const value of [rate(row?.prompt_per_second),rate(row?.predicted_per_second),counts,
                comparisonText(row?.device) || comparisonText("Sin confirmar"),row?.layers == null ? comparisonText("Sin dato") : row.layers + " / " + row.total])
                tr.append(node("td",value));
            output.append(tr);
            if (row?.error || row?.evidence) {
                const info = node("td");
                info.colSpan = 6;
                if (row.error) info.append(node("p",comparisonText(row.error)));
                if (row.evidence) {
                    const details = node("details");
                    details.append(node("summary",comparisonText("Registro de ") + label),node("pre",row.evidence));
                    info.append(details);
                }
                const detailsRow = node("tr");
                detailsRow.append(info);
                output.append(detailsRow);
            }
        }
    }

    function poll() {
        const raw = bridge("gpuComparisonStatus");
        if (!raw || raw === "{}" || raw === last) return;
        const report = JSON.parse(raw);
        last = raw;
        draw(report);
        if (!report.running) localStorage.setItem(storeKey, raw);
    }
    el("gpuBegin").onclick = () => {
        if (!files.gguf || !files.litertlm) {
            el("gpuStatus").textContent = comparisonText("Selecciona el GGUF y el .litertlm de Gemma 4 E4B.");
            return;
        }
        const error = bridge("compareGpu", files.gguf.path, files.litertlm.path, el("gpuPrompt").value, ctxSize, threads);
        if (error !== "") el("gpuStatus").textContent = comparisonText(error) || comparisonText("Comparación no disponible.");
        else { last = ""; poll(); }
    };
    el("gpuCancel").onclick = () => bridge("cancelGpuComparison");
    function findMessages() {
        const list = el("historyResults");
        list.replaceChildren();
        const term = el("historyQuery").value.trim().toLocaleLowerCase();
        for (const bubble of el("chatScroll").querySelectorAll(".bubble")) {
            const text = bubble.textContent.trim();
            if (!text || !text.toLocaleLowerCase().includes(term)) continue;
            const button = node("button",(bubble.classList.contains("user") ? "Tú · " : "Asistente · ") + text.slice(0,160));
            button.onclick = () => {
                el("historyToggle").click();
                bubble.scrollIntoView({block:"center"});
                bubble.classList.add("history-focus");
                setTimeout(() => bubble.classList.remove("history-focus"),1800);
            };
            list.append(button);
        }
        if (!list.children.length) list.append(node("p","Sin mensajes coincidentes."));
    }
    el("historyToggle").onclick = () => {
        const panel = el("historyFind");
        panel.hidden = !panel.hidden;
        el("historyToggle").setAttribute("aria-expanded", String(!panel.hidden));
        if (!panel.hidden) { showArchive(); findMessages(); el("historyQuery").focus(); }
    };
    const archiveKey = "pocketorca.savedChats.v1";
    function savedChats() {
        try { return JSON.parse(localStorage.getItem(archiveKey)) || []; }
        catch (_) { return []; }
    }

    const markdown = window.markdownit({html:false,linkify:false}).disable(["image","link","autolink"]);
    function renderMessage(target, text) {
        const article = node("div");
        article.className = "answer-markdown";
        article.innerHTML = markdown.render(text);
        for (const block of article.querySelectorAll("pre > code")) {
            const button = node("button","Copiar código");
            button.onclick = () => {
                bridge("copyChatCode",block.textContent);
                button.textContent = "Copiado";
            };
            block.parentElement.before(button);
        }
        target.append(article);
    }

    window.onChatReasoning = piece => {
        const current = window._chatUI;
        if (!piece || !current) return;
        chatThink += piece;
        if (!current.reasoningText) {
            const panel = node("details");
            panel.className = "reasoning-stream";
            panel.open = true;
            current.reasoningText = document.createTextNode("");
            const content = node("div");
            content.append(current.reasoningText);
            panel.append(node("summary","Razonamiento"),content);
            current.think.replaceWith(panel);
        }
        current.reasoningText.appendData(piece);
        chatFollow(el("chatScroll"));
    };
    const originalDone = window.onChatDone;
    window.onChatDone = function(code, timings) {
        originalDone.call(this,code,timings);
        const current = window._chatUI;
        if (!current || !chatBody) return;
        current.body.replaceChildren();
        renderMessage(current.body,chatBody);
        const summary = node("details");
        summary.className = "answer-metrics";
        summary.append(node("summary","Estadísticas"));
        let stats;
        try { stats = JSON.parse(timings || "{}") || {}; } catch (_) { stats = {}; }
        const values = [
            ["Tokens generados",stats.completion_tokens],
            ["Primer token (ms)",stats.first_token_ms],
            ["Tiempo total (ms)",stats.total_ms]
        ];
        for (const [label,value] of values) if (Number.isFinite(value)) summary.append(node("p",label + " · " + value));
        summary.append(node("p",el("chatStats").textContent));
        current.bubble.append(summary);
    };
    const plainBubble = chatAddBubble;
    chatAddBubble = function(role,text) {
        const bubble = plainBubble(role,text);
        if (role !== "user" && typeof text === "string") {
            bubble.replaceChildren();
            renderMessage(bubble,text);
        }
        return bubble;
    };
    function showArchive() {
        const list = el("archiveList");
        list.replaceChildren();
        for (const entry of savedChats()) {
            const button = node("button", entry.title + " · " + entry.messages.length + " mensajes");
            button.onclick = () => {
                const reader = el("archiveReader");
                reader.replaceChildren(node("h3",entry.title));
                for (const message of entry.messages) {
                    reader.append(node("strong",message.role === "user" ? "Tú" : "Asistente"));
                    renderMessage(reader,message.content);
                }
                reader.scrollIntoView({block:"nearest"});
            };
            list.append(button);
        }
    }

    el("archiveSave").onclick = () => {
        const messages = chatMsgs.filter(m => typeof m.content === "string" &&
            (m.role === "user" || m.role === "assistant")).map(m => ({role:m.role,content:m.content}));
        if (chatStreaming || !messages.length) {
            el("archiveStatus").textContent = "Guarda la conversación cuando termine una respuesta.";
            return;
        }
        const title = el("archiveTitle").value.trim() || messages[0].content.slice(0,60);
        const entries = savedChats();
        entries.unshift({title,messages});
        try {
            localStorage.setItem(archiveKey,JSON.stringify(entries));
            showArchive();
            el("archiveStatus").textContent = "Conversación guardada en este dispositivo.";
        } catch (_) { el("archiveStatus").textContent = "Espacio de almacenamiento insuficiente."; }
    };
    el("drawerClose").onclick = () => el("historyToggle").click();
    for (const [locale, label] of Object.entries({en:"MTP speculative decoding", "zh-TW":"MTP 推測解碼", es:"MTP / decodificación especulativa"})) {
        if (I18N[locale]) I18N[locale]["MTP 推测解码"] = label;
    }
    el("mtpOption").firstElementChild.textContent = T("MTP 推测解码");
    const mtp = el("enableMtp");
    mtp.checked = localStorage.getItem("pocketorca.mtp") === "on" || profileId === "mtp";
    mtp.onchange = () => localStorage.setItem("pocketorca.mtp",mtp.checked ? "on" : "off");
    if (profileId === "mtp") { setProfile("htp"); mtp.onchange(); }
    const startSelected = doStart;
    doStart = options => {
        const supported = ["htp","ocl","cpu","adreno-b13041","litert","litert-cpu"].includes(options.profileId);
        startSelected({...options, profileId: supported && mtp.checked ? options.profileId + "+mtp" : options.profileId});
    };
    el("historyQuery").oninput = findMessages;
    try { const saved = localStorage.getItem(storeKey); if (saved) draw(JSON.parse(saved)); } catch (_) {}
    setInterval(() => { if (!document.hidden && el("gpuPanel").open) poll(); }, 750);
    poll();
})();
