(() => {
    const el = id => document.getElementById(id);
    const strings = [
        ["打开对话列表", "Open conversations", "Abrir conversaciones", "開啟對話清單"],
        ["对话列表", "Conversations", "Conversaciones", "對話清單"],
        ["关闭对话列表", "Close", "Cerrar", "關閉對話清單"],
        ["RAG 来源", "RAG sources", "Fuentes RAG", "RAG 來源"],
        ["搜索当前对话", "Search this conversation", "Buscar en esta conversación", "搜尋目前對話"],
        ["单词或短语", "Word or phrase", "Palabra o frase", "單字或片語"],
        ["已保存的对话", "Saved conversations", "Conversaciones guardadas", "已儲存的對話"],
        ["对话名称", "Conversation name", "Nombre de la conversación", "對話名稱"],
        ["保存当前对话", "Save current conversation", "Guardar conversación actual", "儲存目前對話"],
        ["你", "You", "Tú", "你"],
        ["助手", "Assistant", "Asistente", "助理"],
        ["没有匹配的消息。", "No matching messages.", "Sin mensajes coincidentes.", "沒有符合的訊息。"],
        ["复制代码", "Copy code", "Copiar código", "複製程式碼"],
        ["已复制", "Copied", "Copiado", "已複製"],
        ["推理过程", "Reasoning", "Razonamiento", "推理過程"],
        ["生成统计", "Generation statistics", "Estadísticas", "生成統計"],
        ["生成的 token 数", "Generated tokens", "Tokens generados", "產生的 token 數"],
        ["首个 token（毫秒）", "Time to first token (ms)", "Primer token (ms)", "首個 token（毫秒）"],
        ["总耗时（毫秒）", "Total time (ms)", "Tiempo total (ms)", "總耗時（毫秒）"],
        ["{n} 条消息", "{n} messages", "{n} mensajes", "{n} 則訊息"],
        ["请在回复完成后保存对话。", "Save the conversation after the reply finishes.", "Guarda la conversación cuando termine una respuesta.", "請在回覆完成後儲存對話。"],
        ["对话已保存在此设备上。", "Conversation saved on this device.", "Conversación guardada en este dispositivo.", "對話已儲存在此裝置上。"],
        ["存储空间不足。", "Insufficient storage space.", "Espacio de almacenamiento insuficiente.", "儲存空間不足。"]
    ];
    for (const [key, en, es, traditional] of strings) {
        I18N.en[key] = en;
        I18N.es[key] = es;
        I18N["zh-TW"][key] = traditional;
    }
    const toolLabels = [
        ["LiteRT 当前仅支持文本对话，请关闭工具模式。", "Local LiteRT-LM chat supports text only. Choose an engine with tool support to use MCP.", "本機 LiteRT-LM 聊天僅支援文字。若要使用 MCP，請選擇支援工具的引擎。"],
        ["工具档：开启后 Chat 可调用手机工具（MCP）", "Use phone tools via MCP", "透過 MCP 使用手機工具"],
        ["服务返回空响应", "The service returned an empty response", "服務傳回空白回應"],
        ["MCP 调用失败", "MCP request failed", "MCP 請求失敗"],
        ["MCP 服务未运行：先在「MCP 服务」卡打开开关", "Turn on the MCP service first", "請先開啟 MCP 服務"],
        ["MCP 工具列表为空（服务没开或权限全关）", "Check that the MCP service is running and has permission to use tools", "請確認 MCP 服務已啟動且具有工具權限"],
        ["MCP Key 还没生成：先启动一次服务", "Start the MCP service to generate its key", "請啟動 MCP 服務以產生金鑰"],
        ["工具档 开失败：工具表为空", "MCP could not be enabled. No tools are available", "無法啟用 MCP，目前沒有可用工具"],
        ["个工具（下一问生效）", "tools available for the next message", "個工具可用於下一則訊息"],
        ["工具档 关", "MCP off", "MCP 已停用"],
        ["工具档 开", "MCP on", "MCP 已啟用"]
    ];
    for (const [key, en, traditional] of toolLabels) {
        I18N.en[key] = en;
        I18N["zh-TW"][key] = traditional;
    }
    for (const label of document.querySelectorAll("[data-workspace-aria]"))
        label.setAttribute("aria-label", T(label.dataset.workspaceAria));
    applyI18nDom();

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
            const button = node("button",(bubble.classList.contains("user") ? T("你") : T("助手")) + " · " + text.slice(0,160));
            button.onclick = () => {
                el("historyToggle").click();
                bubble.scrollIntoView({block:"center"});
                bubble.classList.add("history-focus");
                setTimeout(() => bubble.classList.remove("history-focus"),1800);
            };
            list.append(button);
        }
        if (!list.children.length) list.append(node("p",T("没有匹配的消息。")));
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
            const button = node("button",T("复制代码"));
            button.onclick = () => {
                bridge("copyChatCode",block.textContent);
                button.textContent = T("已复制");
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
            panel.append(node("summary",T("推理过程")),content);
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
        summary.append(node("summary",T("生成统计")));
        let stats;
        try { stats = JSON.parse(timings || "{}") || {}; } catch (_) { stats = {}; }
        const values = [
            [T("生成的 token 数"),stats.completion_tokens],
            [T("首个 token（毫秒）"),stats.first_token_ms],
            [T("总耗时（毫秒）"),stats.total_ms]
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
            const button = node("button", entry.title + " · " + T("{n} 条消息").replace("{n}", entry.messages.length));
            button.onclick = () => {
                const reader = el("archiveReader");
                reader.replaceChildren(node("h3",entry.title));
                for (const message of entry.messages) {
                    reader.append(node("strong",message.role === "user" ? T("你") : T("助手")));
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
            el("archiveStatus").textContent = T("请在回复完成后保存对话。");
            return;
        }
        const title = el("archiveTitle").value.trim() || messages[0].content.slice(0,60);
        const entries = savedChats();
        entries.unshift({title,messages});
        try {
            localStorage.setItem(archiveKey,JSON.stringify(entries));
            showArchive();
            el("archiveStatus").textContent = T("对话已保存在此设备上。");
        } catch (_) { el("archiveStatus").textContent = T("存储空间不足。"); }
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
