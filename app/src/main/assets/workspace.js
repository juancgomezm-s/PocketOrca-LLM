(() => {
    const el = id => document.getElementById(id);
    const storeKey = "pocketorca.gpuComparison.v1";
    let last = "";

    function node(tag, content) {
        const item = document.createElement(tag);
        if (content != null) item.textContent = content;
        return item;
    }

    function rate(value) {
        return Number.isFinite(value) && value > 0 ? value.toFixed(2) + " tok/s" : "Sin dato";
    }

    function draw(report) {
        el("gpuBegin").disabled = !!report.running;
        el("gpuCancel").hidden = !report.running;
        el("gpuStatus").textContent = report.phase;
        el("gpuConfig").textContent = report.model + " · contexto " + report.context +
            " · hilos " + (report.threads || "auto") + " · " + report.prompt;
        const output = el("gpuResults");
        output.replaceChildren();
        for (const row of report.rows || []) {
            const card = node("article");
            card.className = "gpu-run";
            card.append(node("strong", row.profile));
            const dl = node("dl");
            for (const [label, value] of [
                ["Dispositivo observado", row.device || "Sin confirmar"],
                ["Capas en GPU", row.layers == null ? "Sin dato" : row.layers + " / " + row.total],
                ["Prefill", rate(row.prompt_per_second)],
                ["Generación", rate(row.predicted_per_second)],
                ["Tokens de entrada / salida", (row.prompt_n ?? "—") + " / " + (row.predicted_n ?? "—")]
            ]) dl.append(node("dt",label), node("dd",value));
            card.append(dl);
            if (row.error) card.append(node("p",row.error));
            if (row.evidence) {
                const detail = node("details");
                detail.append(node("summary","Registro del motor"),node("pre",row.evidence));
                card.append(detail);
            }
            output.append(card);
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
        if (!model || !model.path) {
            el("gpuStatus").textContent = "Selecciona un GGUF en la página del servidor.";
            return;
        }
        const error = bridge("compareGpu", model.path, el("gpuPrompt").value, ctxSize, threads);
        if (error !== "") el("gpuStatus").textContent = error || "Comparación no disponible.";
        else { last = ""; poll(); }
    };
    el("gpuCancel").onclick = () => bridge("cancelGpuComparison");
    el("gpuShortcut").onclick = () => {
        gotoPage("pageServer");
        el("gpuPanel").open = true;
        el("gpuPanel").scrollIntoView({block:"start"});
    };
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

    // Render saved answers with DOM nodes so model output stays inert.
    function renderMessage(target, text) {
        let code = null;
        for (const line of text.split("\n")) {
            if (line.startsWith("```")) {
                if (code) code = null;
                else { code = node("pre"); target.append(code); }
            } else if (code) code.append(document.createTextNode(line + "\n"));
            else {
                const title = line.match(/^#{1,6} (.+)$/);
                target.append(node(title ? "h4" : "p", title ? title[1] : line));
            }
        }
    }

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
    el("historyQuery").oninput = findMessages;
    try { const saved = localStorage.getItem(storeKey); if (saved) draw(JSON.parse(saved)); } catch (_) {}
    setInterval(() => { if (!document.hidden && el("gpuPanel").open) poll(); }, 750);
    poll();
})();
