(function () {
    const toggle = document.getElementById("runtimeSwitch");
    const segment = document.getElementById("engineSeg");
    const buttons = Array.from(segment.querySelectorAll("button"));
    const picker = document.querySelector("#btnPick span");
    const params = document.getElementById("params");
    const labels = {
        en: ["Accelerator", "Choose GGUF", "Choose LiteRT-LM"],
        "zh-TW": ["加速器", "選擇 GGUF", "選擇 LiteRT-LM"],
        es: ["Acelerador", "Elegir GGUF", "Elegir LiteRT-LM"]
    };
    for (const [lang, values] of Object.entries(labels)) {
        if (I18N[lang]) Object.assign(I18N[lang], {
            "加速器": values[0], "选择 GGUF": values[1], "选择 LiteRT-LM": values[2],
            "此模型未确认支持 MTP": {en:"MTP unavailable for this model", es:"MTP no disponible para este modelo", "zh-TW":"此模型未確認支援 MTP"}[lang]
        });
    }
    document.getElementById("acceleratorLabel").textContent = T("加速器");

    const isLite = id => id === "litert" || id === "litert-cpu" || id === "litert-npu";
    const profileKey = lite => "lastEngine." + (lite ? "lite" : "gguf");
    function accepts(file) {
        if (!file || !file.path) return false;
        return toggle.checked ? /\.litertlm$/i.test(file.path) :
            /\.gguf$/i.test(file.path) || file.path.startsWith("__bmoe__");
    }

    function showModel(file) {
        model = accepts(file) ? file : null;
        const npu = segment.querySelector('[data-profile="litert-npu"]');
        npu.disabled = !toggle.checked || model?.supportsLiteRtNpu !== true;
        if (profileId === "litert-npu" && npu.disabled) setProfile("litert");
        syncParameters();
        window._moeIsMoe = false;
        window._moeProbePath = null;
        window._moeImported = false;
        const limit = model && model.maxContext;
        const mtp = document.getElementById("enableMtp");
        mtp.disabled = !model || model.supportsMtp !== true;
        mtp.checked = !mtp.disabled && localStorage.getItem("pocketorca.mtp") === "on";
        const hint = document.getElementById("modelLimits");
        hint.hidden = !model || (!limit && !mtp.disabled);
        hint.textContent = [limit ? limit + " tokens" : "", mtp.disabled ? T("此模型未确认支持 MTP") : ""].filter(Boolean).join(" · ");
        for (const button of document.querySelectorAll("#ctxSeg button")) {
            const size = Number(button.dataset.ctx);
            button.disabled = !!limit && size > limit;
            button.classList.toggle("active", size === (limit ? Math.min(ctxSize, limit) : ctxSize));
        }
        renderCard();
        if (model && !toggle.checked) moeProbe();
        else renderMoeEngine();
    }

    function syncParameters() {
        params.classList.toggle("litert-params", toggle.checked);
        params.classList.toggle("litert-gpu", (profileId === "litert" || profileId === "litert-npu"));
        for (const button of buttons)
            button.setAttribute("aria-pressed", String(button.dataset.profile === profileId));
    }

    function showEngine(file) {
        const lite = toggle.checked;
        const key = lite ? "选择 LiteRT-LM" : "选择 GGUF";
        picker.dataset.i18n = key;
        picker.textContent = T(key);
        document.querySelectorAll("#runtimeChoice [data-runtime]").forEach(label =>
            label.classList.toggle("selected", (label.dataset.runtime === "lite") === lite));
        for (const button of buttons)
            button.style.display = isLite(button.dataset.profile) === lite ? "" : "none";
        let selected = isLite(profileId) === lite ? profileId : localStorage.getItem(profileKey(lite));
        if (!buttons.some(b => b.dataset.profile === selected && isLite(selected) === lite))
            selected = lite ? "litert" : "htp";
        setProfile(selected);
        showModel(file);
        syncParameters();
    }

    toggle.onchange = () => {
        localStorage.setItem(profileKey(!toggle.checked), profileId);
        const saved = bridge("selectModelEngine", toggle.checked);
        showEngine(saved ? JSON.parse(saved) : null);
    };
    segment.addEventListener("click", () => {
        localStorage.setItem(profileKey(toggle.checked), profileId);
        syncParameters();
    });
    window.onModelPicked = file => { if (accepts(file)) showModel(file); };
    toggle.checked = !!bridge("liteRtSelected");
    showEngine(model);

    const errorDetail = document.getElementById("engineStartError");
    const stateMessage = document.getElementById("stateMsg");
    function updateError() {
        errorDetail.hidden = state !== "error" || !stateMessage.textContent;
        errorDetail.textContent = errorDetail.hidden ? "" : stateMessage.textContent;
    }
    new MutationObserver(updateError).observe(stateMessage, { childList: true, subtree: true, characterData: true });
    updateError();
})();
