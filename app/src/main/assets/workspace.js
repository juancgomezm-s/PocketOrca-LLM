(() => {
    const el = id => document.getElementById(id);
    function node(tag, content) {
        const item = document.createElement(tag);
        if (content != null) item.textContent = content;
        return item;
    }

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
        if (summary.children.length === 1) summary.append(node("p",el("chatStats").textContent));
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
        const supported = ["htp","ocl","cpu","adreno-b13041","litert","litert-cpu","litert-npu"].includes(options.profileId);
        startSelected({...options, ctx: model && model.maxContext ? Math.min(options.ctx, model.maxContext) : options.ctx, profileId: supported && !mtp.disabled && mtp.checked ? options.profileId + "+mtp" : options.profileId});
    };
    el("historyQuery").oninput = findMessages;
})();
