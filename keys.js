/* keys.js — валідація Gemini-ключів (content + background) */

const NO_KEYS_MESSAGE =
    "Немає API-ключів.\n\n" +
    "1. Скопіюйте config.example.js → config.js\n" +
    "2. Додайте свої Gemini-ключі в geminiKeys: []\n" +
    "3. Перезавантажте розширення\n\n" +
    "Без ключів ШІ не працює (ні FREE, ні Gemini).";

function getKeysConfig() {
    return typeof AI_HELPER_CONFIG !== "undefined" ? AI_HELPER_CONFIG : { geminiKeys: [] };
}

function normalizeGeminiKeys(cfg) {
    const raw = (cfg && cfg.geminiKeys) || [];
    if (!Array.isArray(raw)) return [];
    return [...new Set(
        raw
            .map((k) => String(k || "").trim())
            .filter((k) => k.length >= 20)
            .filter((k) => !/^YOUR_/i.test(k))
            .filter((k) => !/HERE$/i.test(k))
            .filter((k) => !k.startsWith("//"))
    )];
}

function activeGeminiKeys() {
    return normalizeGeminiKeys(getKeysConfig());
}

function hasGeminiKeys() {
    return activeGeminiKeys().length > 0;
}

function getKeysFingerprint() {
    const keys = activeGeminiKeys();
    if (!keys.length) return "";
    let h = 0;
    const s = keys.join("|");
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return keys.length + ":" + h.toString(16);
}
