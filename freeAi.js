/* freeAi.js — FREE ШІ (лише якщо є ключі в config.js) + ліміти */

const SOLVE_INSTRUCTION =
    "Ти — робот-автомат для вирішення тестів. Відповідай СУВОРО за шаблоном.\n" +
    "ІНСТРУКЦІЯ:\n" +
    "1. Знайди питання та варіанти відповідей.\n" +
    "2. Визнач правильні варіанти. Копіюй текст ТОЧНО зі списку.\n" +
    "3. Одна відповідь — перший рядок. Кілька — кожна з нового рядка.\n" +
    "4. ОСТАННІЙ рядок: ПОЯСНЕННЯ: одне речення.\n" +
    "ПРИКЛАД:\n180 градусів\nПОЯСНЕННЯ: Сума суміжних кутів = 180.";

const G4F_URL = "https://g4f.space/v1/chat/completions";
const G4F_MODELS = [
    "srv_monk1pkz433a519ff2be:openrouter/free",
    "srv_mkom688d57c76d8a3542:llama-3.3-70b-versatile",
    "srv_mkombumpae45db46dcb8:meta/llama-3.3-70b-instruct",
    "srv_mkol5tgcd33cc358ddbc:models/gemini-2.5-flash",
    "srv_mp2huzrg06e426ad12f3:deepseek-ai/DeepSeek-V3.2",
    "auto",
];

const FREE_DAILY_MAX = 80;
const FREE_COOLDOWN_MS = 4000;
const FREE_STORAGE_KEY = "ai_helper_free_quota";
let lastFreeRequestAt = 0;

function parseOaiText(data) {
    const c = data?.choices?.[0];
    if (!c) return "";
    return (c.message?.content || c.text || c.delta?.content || "").trim();
}

function cleanAiText(text) {
    return String(text || "")
        .replace(/\*\*/g, "")
        .replace(/^reasoning:.*$/gim, "")
        .trim();
}

function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}

function todayStr() {
    return new Date().toLocaleDateString();
}

function getFreeQuota() {
    return new Promise((resolve) => {
        chrome.storage.local.get(FREE_STORAGE_KEY, (r) => {
            const q = r[FREE_STORAGE_KEY] || { used: 0, date: todayStr(), max: FREE_DAILY_MAX };
            if (q.date !== todayStr()) {
                q.used = 0;
                q.date = todayStr();
                q.max = FREE_DAILY_MAX;
            }
            resolve(q);
        });
    });
}

function saveFreeQuota(q) {
    return new Promise((resolve) => {
        chrome.storage.local.set({ [FREE_STORAGE_KEY]: q }, resolve);
    });
}

async function guardFreeAccess(fingerprint) {
    if (!hasGeminiKeys()) {
        return { ok: false, text: NO_KEYS_MESSAGE };
    }

    const expected = getKeysFingerprint();
    if (!fingerprint || fingerprint !== expected) {
        return { ok: false, text: "Помилка перевірки ключів.\nПерезавантажте сторінку НаУрок." };
    }

    const now = Date.now();
    const since = now - lastFreeRequestAt;
    if (lastFreeRequestAt && since < FREE_COOLDOWN_MS) {
        const wait = Math.ceil((FREE_COOLDOWN_MS - since) / 1000);
        return { ok: false, text: `Зачекайте ${wait} с перед наступним запитом.` };
    }

    const quota = await getFreeQuota();
    if (quota.used >= quota.max) {
        return {
            ok: false,
            text: `Денний ліміт FREE (${quota.max}) вичерпано.\nСпробуйте завтра або вимкніть FREE (режим Gemini).`,
        };
    }

    return { ok: true, quota };
}

async function askG4F(prompt) {
    const errors = [];

    for (const model of G4F_MODELS) {
        try {
            const res = await fetch(G4F_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    model,
                    messages: [{ role: "user", content: prompt }],
                    max_tokens: 400,
                    temperature: 0.1,
                }),
            });

            let data = null;
            try {
                data = await res.json();
            } catch (_) {}

            if (res.status === 429) {
                const retryAfter = data?.error?.retry_after || 30;
                errors.push(`${model}: ліміт (${retryAfter}с)`);
                await sleep(Math.min(retryAfter * 1000, 12000));
                continue;
            }

            if (!res.ok) {
                errors.push(`${model}: HTTP ${res.status}`);
                continue;
            }

            if (data?.error?.message) {
                errors.push(`${model}: ${data.error.message}`);
                continue;
            }

            const text = cleanAiText(parseOaiText(data));
            if (text.length > 2) return text;
            errors.push(`${model}: порожня відповідь`);
        } catch (e) {
            errors.push(`${model}: ${e.message || e}`);
        }
    }

    throw new Error(errors.join("; ") || "G4F недоступний");
}

async function askPuterViaTab(tabId, prompt) {
    if (!tabId || !chrome.scripting?.executeScript) {
        throw new Error("Puter: немає вкладки");
    }

    const results = await chrome.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        func: async (userPrompt) => {
            const loadPuter = () =>
                new Promise((resolve, reject) => {
                    if (window.puter?.ai?.chat) return resolve();
                    const existing = document.querySelector("script[data-ai-helper-puter]");
                    if (existing) {
                        existing.addEventListener("load", () => resolve(), { once: true });
                        existing.addEventListener("error", () => reject(new Error("Puter load fail")), {
                            once: true,
                        });
                        return;
                    }
                    const s = document.createElement("script");
                    s.src = "https://js.puter.com/v2/";
                    s.dataset.aiHelperPuter = "1";
                    s.onload = () => resolve();
                    s.onerror = () => reject(new Error("Puter load fail"));
                    document.head.appendChild(s);
                });

            await loadPuter();
            const models = ["gpt-4o-mini", "gpt-4.1-nano", "claude-sonnet-4"];
            let lastErr = "";

            for (const model of models) {
                try {
                    const r = await puter.ai.chat(userPrompt, { model });
                    const text =
                        r?.message?.content || r?.text || (typeof r === "string" ? r : "");
                    if (text && String(text).trim().length > 2) {
                        return String(text).trim();
                    }
                } catch (e) {
                    lastErr = e?.message || String(e);
                }
            }
            throw new Error(lastErr || "Puter: порожня відповідь");
        },
        args: [prompt],
    });

    const text = cleanAiText(results?.[0]?.result);
    if (!text) throw new Error("Puter: немає відповіді");
    return text;
}

async function getFreeAiResponse(userPrompt, tabId, fingerprint) {
    const guard = await guardFreeAccess(fingerprint);
    if (!guard.ok) return guard;

    const prompt = `${SOLVE_INSTRUCTION}\n\n${userPrompt}`.slice(0, 6000);
    const errors = [];

    try {
        const text = await askG4F(prompt);
        lastFreeRequestAt = Date.now();
        const q = guard.quota;
        q.used++;
        await saveFreeQuota(q);
        return { ok: true, text, provider: "G4F Space (FREE)" };
    } catch (e) {
        errors.push(`G4F: ${e.message || e}`);
    }

    if (tabId) {
        try {
            const text = await askPuterViaTab(tabId, prompt);
            lastFreeRequestAt = Date.now();
            const q = guard.quota;
            q.used++;
            await saveFreeQuota(q);
            return { ok: true, text, provider: "Puter.js (FREE)" };
        } catch (e) {
            errors.push(`Puter: ${e.message || e}`);
        }
    }

    return {
        ok: false,
        text: "Усі FREE-сервіси недоступні.\n" + errors.join("\n") + "\n\nСпробуйте пізніше.",
    };
}
