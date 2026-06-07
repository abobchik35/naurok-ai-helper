// Ключі Gemini — config.js (див. keys.js)
let currentKeyIndex = 0;
let lastAiRequestAt = 0;
const AI_COOLDOWN_MS = 4000;
let lastIcon = "✅", lastFullText = "Система онлайн";
let isUnlocked = false;
let panelVisible = false; // меню лише після Alt+X або відповіді ШІ
let passwordView = "login"; // setup | login | reset
let authError = "";
let lastPageOptions = [];
let isAutoRunActive = false;
let autoRunTimer = null;

// --- ЛОГІКА ДОБОВОЇ ЕНЕРГІЇ (100 ЗАПИТІВ) ---
let dailyQuota = JSON.parse(localStorage.getItem('gemini_daily_100')) || { 
    used: 0, 
    date: new Date().toLocaleDateString(),
    max: 100 
};

function syncQuota(increment = false) {
    let today = new Date().toLocaleDateString();
    if (dailyQuota.date !== today) {
        dailyQuota.used = 0;
        dailyQuota.date = today;
    }
    if (increment) dailyQuota.used++;
    localStorage.setItem('gemini_daily_100', JSON.stringify(dailyQuota));
    
    let left = Math.max(0, dailyQuota.max - dailyQuota.used);
    return { left, total: dailyQuota.max, pct: (left / dailyQuota.max) * 100 };
}

let config = {
    showHighlight: true,
    showReason: true,
    darkMode: false,
    opacity: 0.92,
    stealthMode: false,
    useFreeAi: false,         // FREE ШІ (потрібен хоча б 1 ключ у config.js)
    autoClick: false,
    autoRun: false,           // Авто-прохід тесту (після Alt+Q)
    history: [],
    isSettingsOpen: false,
    isHistoryOpen: false,
    isMini: false
};

if (localStorage.getItem("ai_use_free") === "1" && hasGeminiKeys()) config.useFreeAi = true;
if (!hasGeminiKeys()) config.useFreeAi = false;
if (localStorage.getItem("ai_use_autoclick") === "1") config.autoClick = true;
if (localStorage.getItem("ai_use_autorun") === "1") config.autoRun = true;

// --- СТИЛІ ---
const style = document.createElement('style');
style.innerHTML = `
    @keyframes menu-breathe {
        0% { box-shadow: 0 0 10px rgba(135, 206, 250, 0.4), 0 15px 50px rgba(0,0,0,0.2); border: 1px solid rgba(255, 255, 255, 0.5); }
        50% { box-shadow: 0 0 20px rgba(135, 206, 250, 0.8), 0 15px 50px rgba(0,0,0,0.2); border: 1px solid rgba(135, 206, 250, 0.8); }
        100% { box-shadow: 0 0 10px rgba(135, 206, 250, 0.4), 0 15px 50px rgba(0,0,0,0.2); border: 1px solid rgba(255, 255, 255, 0.5); }
    }
    .ai-box {
        position: fixed; top: 20px; right: 20px; z-index: 10000000;
        font-family: -apple-system, system-ui, sans-serif;
        border-radius: 28px; animation: menu-breathe 3s infinite ease-in-out;
        display: none; cursor: grab; transition: opacity 0.3s;
        width: 360px; padding: 22px;
    }
    .ai-light-theme { background: rgba(255, 255, 255, var(--bg-op, 0.92)); color: #111; backdrop-filter: blur(12px); }
    .ai-dark-theme { background: rgba(28, 28, 30, var(--bg-op, 0.92)); color: #fff; backdrop-filter: blur(12px); }
    
    .ai-ans-frame { 
        position: absolute; z-index: 9999998; border: 2px solid rgba(128, 128, 128, 0.4); 
        border-radius: 8px; background: rgba(128, 128, 128, 0.1); pointer-events: auto; cursor: pointer;
    }


    .mini-mode { width: 60px !important; height: 60px !important; border-radius: 50% !important; padding: 0 !important; display: flex !important; align-items: center; justify-content: center; }
    .setting-row { display: flex; justify-content: space-between; align-items: center; font-size: 11px; font-weight: 600; margin-bottom: 8px; }
    .switch { position: relative; width: 34px; height: 18px; cursor: pointer; }
    .switch input { opacity: 0; width: 0; height: 0; }
    .slider-toggle { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: #ccc; border-radius: 18px; transition: .3s; }
    .slider-toggle:before { position: absolute; content: ""; height: 14px; width: 14px; left: 2px; bottom: 2px; background: white; border-radius: 50%; transition: .3s; }
    input:checked + .slider-toggle { background: #28a745; }
    input:checked + .slider-toggle:before { transform: translateX(16px); }
    .stealth-mode { opacity: 0.02 !important; }
    .stealth-mode:hover { opacity: 1 !important; }
    .pass-input { background: rgba(128,128,128,0.1); border: 1px solid rgba(128,128,128,0.3); color: inherit; border-radius: 10px; padding: 8px; width: 100%; text-align: center; margin-top: 10px; outline: none; box-sizing: border-box; }
    .auth-btn { margin-top: 10px; width: 100%; padding: 10px; border: none; border-radius: 10px; background: #28a745; color: #fff; font-weight: 700; cursor: pointer; font-size: 12px; }
    .auth-btn.secondary { background: rgba(128,128,128,0.25); color: inherit; margin-top: 6px; }
    .auth-link { margin-top: 10px; font-size: 11px; opacity: 0.75; cursor: pointer; text-decoration: underline; display: inline-block; }
    .auth-error { color: #dc3545; font-size: 11px; margin-top: 8px; text-align: center; }
    .auth-label { font-size: 10px; opacity: 0.7; margin-top: 8px; text-align: left; }
`;
document.head.appendChild(style);

// --- ФУНКЦІЇ ОБВЕДЕННЯ ---
function removeHighlights() {
    document.querySelectorAll('.ai-ans-frame').forEach(el => el.remove());
}
document.addEventListener('mousedown', removeHighlights);

function highlightOnPage(text) {
    if (!config.showHighlight) return;
    removeHighlights();
    const target = findAnswerElement(text);
    if (target) {
        const rect = target.getBoundingClientRect();
        const frame = document.createElement('div');
        frame.className = 'ai-ans-frame';
        frame.style.top = (rect.top + window.scrollY - 2) + 'px';
        frame.style.left = (rect.left + window.scrollX - 2) + 'px';
        frame.style.width = (rect.width + 4) + 'px';
        frame.style.height = (rect.height + 4) + 'px';
        frame.onclick = (e) => { e.stopPropagation(); removeHighlights(); };
        document.body.appendChild(frame);
    }
}

function normalizeAnswerText(text) {
    return String(text || "")
        .replace(/^[A-ZА-ЯІЇЄ0-9][).:\-\s]+/i, "")
        .replace(/\*\*/g, "")
        .replace(/^["'`«»]|["'`«»]$/g, "")
        .replace(/\s+(i|і|и)\s+/gi, " i ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

function getElClassName(el) {
    return typeof el.className === "string" ? el.className : "";
}

function isVisibleEl(el) {
    if (!el || el.closest("#ai-res")) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && (el.offsetParent !== null || r.top >= 0);
}

function getElText(el) {
    return (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
}

function cachePageOptions() {
    lastPageOptions = getQuestionTextDirectly().options || [];
}

function matchScore(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 100;
    if (a.includes(b) || b.includes(a)) return 85;
    const wordsA = a.split(" ").filter((w) => w.length > 2);
    const wordsB = new Set(b.split(" ").filter((w) => w.length > 2));
    if (!wordsA.length) return 0;
    const hit = wordsA.filter((w) => wordsB.has(w)).length;
    return Math.round((hit / wordsA.length) * 75);
}

function stripHtml(html) {
    const d = document.createElement("div");
    d.innerHTML = html;
    return (d.textContent || "").replace(/\s+/g, " ").trim();
}

function getOptionTextFromModel(opt) {
    if (!opt) return "";
    let raw =
        opt.value ||
        opt.content ||
        opt.text ||
        opt.title ||
        opt.value_html ||
        "";
    if (typeof raw === "string" && raw.includes("<")) raw = stripHtml(raw);
    return normalizeAnswerText(raw);
}

function angularClick(el) {
    if (!el) return false;
    const ng = window.angular;
    if (ng) {
        try {
            ng.element(el).triggerHandler("click");
            return true;
        } catch (_) {}
    }
    return simulateClick(el);
}

function getNaurokScope() {
    const angular = window.angular;
    if (!angular) return null;

    const pick = (scope) => {
        if (!scope) return null;
        const test = scope.test || scope.$root?.test;
        // Приймаємо scope якщо є test і question (навіть якщо options ще не завантажені)
        if (test?.question) {
            if (!scope.test && scope.$root?.test) scope.test = scope.$root.test;
            return scope;
        }
        // Також перевіряємо якщо options є але question ще не виставлений
        if (test?.questions?.length) {
            if (!scope.test && scope.$root?.test) scope.test = scope.$root.test;
            return scope;
        }
        return null;
    };

    for (const el of document.querySelectorAll("[ng-controller], [data-ng-controller]")) {
        const s = pick(angular.element(el).scope());
        if (s) return s;
    }

    const anchors = [
        document.querySelector(".test-options-grid"),
        document.querySelector(".test-container-inner"),
        document.querySelector("[ng-app]"),
        document.body,
    ].filter(Boolean);

    for (const anchor of anchors) {
        let node = anchor;
        while (node) {
            const s = pick(angular.element(node).scope());
            if (s) return s;
            node = node.parentElement;
        }
    }
    return null;
}

function isMultiAnswerQuestion() {
    const scope = getNaurokScope();
    if (scope?.test?.question?.type === "multiquiz") return true;

    const pageText = (document.body.innerText || "").toLowerCase();
    if (pageText.includes("обери варіанти") || pageText.includes("оберіть варіанти")) {
        return true;
    }

    const grid = document.querySelector(".test-options-grid");
    if (grid) {
        const checks = grid.querySelectorAll('input[type="checkbox"]');
        if (checks.length >= 2) return true;
    }

    return !!findSaveAnswerButton();
}

function findSaveAnswerButton() {
    const nodes = document.querySelectorAll("button, a, [role='button'], .btn, [ng-click]");
    for (const btn of nodes) {
        if (!isVisibleEl(btn)) continue;
        const t = getElText(btn).toLowerCase();
        if (t.includes("зберегти") && t.includes("відповід")) return btn;
    }
    return null;
}

function extractAnswersFromPageOptions(text, pageOptions) {
    if (!pageOptions?.length) {
        console.log("[extract] pageOptions порожній!");
        return [];
    }

    const raw = String(text);
    const textNorm = normalizeAnswerText(raw);
    const textCompact = textNorm.replace(/\s+/g, "");
    console.log("[extract] textCompact:", textCompact.slice(0, 100));
    const found = [];

    for (const opt of pageOptions) {
        const optNorm = normalizeAnswerText(opt);
        const optCompact = optNorm.replace(/\s+/g, "");
        if (optCompact.length < 5) continue;
        const inText = textCompact.includes(optCompact);
        console.log("[extract]", opt, "->", optCompact, "->", inText);
        if (inText) found.push(opt);
    }

    if (!found.length) {
        for (const opt of pageOptions) {
            const optNorm = normalizeAnswerText(opt);
            if (optNorm.length < 5) continue;
            if (matchScore(textNorm, optNorm) >= 55) found.push(opt);
        }
    }

    console.log("[extract] результат:", found);
    return found;
}

function parseAiAnswers(text, pageOptions) {
    if (pageOptions?.length) {
        const fromPage = extractAnswersFromPageOptions(text, pageOptions);
        if (fromPage.length) return fromPage;
    }

    const lines = String(text)
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
    const answers = [];

    for (const line of lines) {
        if (/^(💡|пояснення|пояснення:|explain|🆓|джерело:|☑|кілька відповідей)/i.test(line)) break;
        if (/^(gemini|free|проєкт|авто-прохід)/i.test(line)) continue;
        if (/[⊥⟂]|перпендикуляр/i.test(line) && !/\s+[іiи]\s+/i.test(line)) continue;

        const isPairLine = /\s+[іiи]\s+/i.test(line);
        const chunks = isPairLine
            ? [line]
            : line.split(/\||;|,(?=\s*[A-Za-zА-Яа-яІіЇїЄє0-9])/);

        for (let chunk of chunks) {
            chunk = chunk
                .replace(/^[A-ZА-ЯІЇЄ0-9]\s*[).:\-\s]+/i, "")
                .replace(/\*\*/g, "")
                .replace(/[⊥⟂]/g, " i ")
                .trim();
            if (chunk.length > 4 && !/^(так|ні|yes|no)$/i.test(chunk)) answers.push(chunk);
        }
    }

    if (!answers.length) {
        const first = String(text).split("\n")[0].trim();
        if (first && !/^(☑|кілька)/i.test(first)) answers.push(first);
    }

    const mapped = pageOptions?.length ? mapAnswersToPageOptions(answers, pageOptions) : answers;
    return [...new Set(mapped.length ? mapped : answers)];
}

function resolveMultiAnswers(text) {
    const pageOpts = lastPageOptions.length ? lastPageOptions : getQuestionTextDirectly().options;
    console.log("[resolveMultiAnswers] pageOpts:", pageOpts);
    const answers = parseAiAnswers(text, pageOpts);
    console.log("[resolveMultiAnswers] answers після parseAiAnswers:", answers);
    return { answers: [...new Set(answers)], pageOpts };
}

function mapAnswersToPageOptions(answers, pageOptions) {
    if (!pageOptions?.length) return answers;
    const resolved = [];

    for (const a of answers) {
        const q = normalizeAnswerText(a);
        if (!q || q.length < 2) continue;

        let best = null;
        let bestScore = 0;
        for (const opt of pageOptions) {
            const optNorm = normalizeAnswerText(opt);
            let s = matchScore(optNorm, q);
            // Бонус за точне входження (важливо для коротких варіантів типу "AB і AD")
            if (optNorm === q) s = 100;
            else if (optNorm.includes(q) || q.includes(optNorm)) s = Math.max(s, 85);
            if (s > bestScore) { bestScore = s; best = opt; }
        }
        if (best && bestScore >= 40) resolved.push(best);
    }

    return [...new Set(resolved)];
}

function getGridOptionCells() {
    const grid = document.querySelector(".test-options-grid");
    if (!grid) return [];

    let cells = Array.from(grid.querySelectorAll(":scope > div"));
    if (!cells.length) cells = Array.from(grid.children);
    if (!cells.length) {
        cells = Array.from(grid.querySelectorAll("[ng-click]")).map(
            (el) => el.closest(".test-options-grid > div") || el.parentElement || el
        );
    }
    return [...new Set(cells)].filter(isVisibleEl);
}

function findOptionByText(options, answerText) {
    const query = normalizeAnswerText(answerText);
    if (!query) return null;

    let best = null;
    let bestScore = 0;
    for (const opt of options) {
        const s = matchScore(getOptionTextFromModel(opt), query);
        if (s > bestScore) {
            bestScore = s;
            best = opt;
        }
    }
    return bestScore >= 25 ? best : null;
}

function findGridIndicesForAnswers(answers) {
    const items = getGridOptionCells();
    const pageOptions = lastPageOptions.length ? lastPageOptions : items.map(getElText);
    const indices = new Set();

    for (const ans of answers) {
        const query = normalizeAnswerText(ans);
        if (!query) continue;

        // Літерний префікс (A, B, C...)
        const letter = String(ans).match(/^\s*([A-EА-Е])\s*[).:\-\s]/i);
        if (letter) {
            const li = letter[1].toUpperCase().charCodeAt(0) - 65;
            if (li >= 0 && li < items.length) { indices.add(li); continue; }
        }

        let bestIdx = -1;
        let bestScore = 0;

        // Шукаємо по DOM-клітинках
        items.forEach((cell, i) => {
            const cellText = normalizeAnswerText(getElText(cell));
            let s = matchScore(cellText, query);
            // Додатковий бонус для точного входження (для коротких варіантів типу "AB і AD")
            if (cellText === query) s = 100;
            else if (cellText.includes(query) || query.includes(cellText)) s = Math.max(s, 85);
            if (s > bestScore) { bestScore = s; bestIdx = i; }
        });

        // Fallback по pageOptions якщо не знайшли
        if (bestScore < 40 && pageOptions.length) {
            pageOptions.forEach((opt, i) => {
                const optNorm = normalizeAnswerText(opt);
                let s = matchScore(optNorm, query);
                if (optNorm === query) s = 100;
                else if (optNorm.includes(query) || query.includes(optNorm)) s = Math.max(s, 85);
                if (s > bestScore) { bestScore = s; bestIdx = i; }
            });
        }

        if (bestIdx >= 0 && bestScore >= 40) indices.add(bestIdx);
    }

    return { items, indices: [...indices] };
}

function clickGridCell(cell) {
    if (!cell) return false;
    cell.scrollIntoView({ block: "center", behavior: "instant" });

    // Якщо є чекбокс — клікаємо по ньому (або його label)
    const checkbox = cell.querySelector('input[type="checkbox"]');
    if (checkbox) {
        if (checkbox.checked) return true; // вже вибрано — не чіпаємо
        const label = checkbox.labels?.[0] || checkbox.closest("label");
        if (label) { label.click(); return true; }
        checkbox.click();
        return true;
    }

    // Шукаємо ng-click елемент всередині клітинки
    const ngEl = cell.querySelector("[ng-click]");
    if (ngEl) {
        const ng = window.angular;
        if (ng) {
            try { ng.element(ngEl).triggerHandler("click"); return true; } catch(_) {}
        }
        ngEl.click();
        return true;
    }

    // Пробуємо Angular triggerHandler на самій клітинці
    const ng = window.angular;
    if (ng) {
        try { ng.element(cell).triggerHandler("click"); return true; } catch(_) {}
    }

    // Fallback: один DOM-клік по центру клітинки
    const rect = cell.getBoundingClientRect();
    cell.dispatchEvent(new MouseEvent("click", {
        bubbles: true, cancelable: true, view: window,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
    }));
    return true;
}

function syncMultiAnswerToAngular(answers) {
    const scope = getNaurokScope();
    if (!scope?.test?.question) return 0;

    const question = scope.test.question;
    const options = question.options || [];
    const ids = [];

    for (const ans of answers) {
        const opt = findOptionByText(options, ans);
        if (opt && opt.id != null) ids.push(opt.id);
    }

    if (!ids.length) return 0;

    const run = () => {
        question.answer = [...ids];
        const qi = typeof scope.test.getIndex === "function" ? scope.test.getIndex(question.id) : -1;
        if (qi >= 0 && scope.test.questions?.[qi]) {
            scope.test.questions[qi].answer = [...ids];
        }
    };

    if (scope.$$phase) run();
    else scope.$apply(run);

    return ids.length;
}

function selectMultipleOnPage(answers, onDone) {
    const pageOpts = lastPageOptions.length ? lastPageOptions : getQuestionTextDirectly().options;

    // Якщо mapAnswersToPageOptions не знайшов збіг — використовуємо оригінальні відповіді
    let finalAnswers = mapAnswersToPageOptions(answers, pageOpts);
    if (!finalAnswers.length) finalAnswers = answers;

    // Якщо Angular-метод спрацював — НЕ робимо DOM-кліки, бо подвійний клік знімає вибір
    const angCount = naurokSelectMultipleViaAngular(finalAnswers);
    if (angCount > 0) {
        setTimeout(() => {
            // Натискаємо кнопку підтвердження для мультивибору
            if (config.autoClick || isAutoRunActive) {
                setTimeout(() => {
                    naurokClickSaveAnswer(0);
                    if (onDone) onDone(angCount);
                }, 500);
            } else if (onDone) {
                onDone(angCount);
            }
        }, 400);
        return;
    }

    const items = getGridOptionCells();
    const { indices: textIndices } = findGridIndicesForAnswers(finalAnswers);
    const indices = new Set(textIndices);

    const scope = getNaurokScope();
    const options = scope?.test?.question?.options || [];
    options.forEach((opt, i) => {
        for (const ans of finalAnswers) {
            if (matchScore(getOptionTextFromModel(opt), normalizeAnswerText(ans)) >= 40) {
                indices.add(i);
            }
        }
    });

    const list = [...indices].filter((i) => i >= 0 && i < items.length);

    if (!list.length) {
        const n = syncMultiAnswerToAngular(finalAnswers);
        if (onDone) onDone(n);
        return;
    }

    let step = 0;
    const runClicks = () => {
        if (step >= list.length) {
            setTimeout(() => {
                const n = naurokSelectMultipleViaAngular(finalAnswers) || syncMultiAnswerToAngular(finalAnswers);
                // Натискаємо кнопку підтвердження для мультивибору
                if (config.autoClick || isAutoRunActive) {
                    setTimeout(() => {
                        naurokClickSaveAnswer(0);
                        if (onDone) onDone(Math.max(n, list.length));
                    }, 500);
                } else if (onDone) {
                    onDone(Math.max(n, list.length));
                }
            }, 200);
            return;
        }
        clickGridCell(items[list[step]]);
        step++;
        setTimeout(runClicks, 350);
    };
    runClicks();
}

function naurokSelectMultipleViaAngular(answers) {
    const scope = getNaurokScope();
    if (!scope?.test?.question) {
        console.log("[Angular] scope немає або немає question.");
        return 0;
    }

    const question = scope.test.question;
    const options = question.options || [];
    console.log("[Angular] options з моделі:", options.map(o => ({id: o.id, value: o.value, content: o.content, text: o.text})));
    console.log("[Angular] answers для пошуку:", answers);

    const idsToSelect = [];
    for (const ans of answers) {
        const opt = findOptionByText(options, ans);
        console.log("[Angular] ans:", ans, "-> знайдено opt:", opt?.id, opt?.value || opt?.content || opt?.text);
        if (opt?.id != null && !idsToSelect.includes(opt.id)) idsToSelect.push(opt.id);
    }

    console.log("[Angular] idsToSelect:", idsToSelect);
    if (!idsToSelect.length) return 0;

    const qIdx = typeof scope.test.getIndex === "function" ? scope.test.getIndex(question.id) : -1;
    const targetQ = qIdx >= 0 && scope.test.questions?.[qIdx] ? scope.test.questions[qIdx] : question;

    const run = () => {
        // Спочатку пробуємо setMultiAnswer якщо є
        if (typeof scope.test.setMultiAnswer === "function") {
            for (const optId of idsToSelect) {
                if (!targetQ.answer?.includes(optId)) {
                    scope.test.setMultiAnswer(question.id, optId);
                }
            }
        } else {
            // Fallback: напряму пишемо масив відповідей в модель
            targetQ.answer = [...idsToSelect];
            question.answer = [...idsToSelect];
            // Також пробуємо через setAnswer якщо є (для мультивибору може спрацювати)
            if (typeof scope.test.setAnswer === "function") {
                for (const optId of idsToSelect) {
                    try { scope.test.setAnswer(question.id, optId); } catch(_) {}
                }
            }
        }
    };

    if (scope.$$phase) run();
    else scope.$apply(run);

    return idsToSelect.length;
}

function naurokClickSaveAnswer(attempt = 0) {
    const btn = findSaveAnswerButton();
    if (btn) return angularClick(btn) || simulateClick(btn);

    const scope = getNaurokScope();
    if (scope?.test?.question && (scope.test.question.answer || []).length) {
        const q = scope.test.question;
        const run = () => scope.test.save(q.id, q.answer || []);
        if (scope.$$phase) run();
        else scope.$apply(run);
        return true;
    }

    if (attempt < 10) {
        setTimeout(() => naurokClickSaveAnswer(attempt + 1), 350);
        return true;
    }
    return false;
}

function naurokSelectViaAngular(text) {
    const scope = getNaurokScope();
    if (!scope) return false;

    const question = scope.test.question;
    const options = question.options || [];
    const firstLine = String(text).split("\n")[0];
    const query = normalizeAnswerText(firstLine);
    if (!query && !options.length) return false;

    const pickAndSelect = (opt) => {
        if (!opt || opt.id == null) return false;
        const run = () => {
            if (question.type === "multiquiz") {
                scope.test.setMultiAnswer(question.id, opt.id);
            } else {
                scope.test.setAnswer(question.id, opt.id);
            }
        };
        if (scope.$$phase) run();
        else scope.$apply(run);
        return true;
    };

    const letter = firstLine.match(/^\s*([A-ZА-ЯІЇЄ])\s*[).:\-\s]/i);
    if (letter) {
        const idx = letter[1].toUpperCase().charCodeAt(0) - 65;
        if (idx >= 0 && idx < options.length) return pickAndSelect(options[idx]);
    }

    let best = null;
    let bestScore = 0;
    for (const opt of options) {
        const s = matchScore(getOptionTextFromModel(opt), query);
        if (s > bestScore) {
            bestScore = s;
            best = opt;
        }
    }
    if (best && bestScore >= 40) return pickAndSelect(best);

    if (lastPageOptions.length) {
        let bestIdx = -1;
        let bestOptScore = 0;
        lastPageOptions.forEach((opt, i) => {
            const s = matchScore(normalizeAnswerText(opt), query);
            if (s > bestOptScore) {
                bestOptScore = s;
                bestIdx = i;
            }
        });
        if (bestIdx >= 0 && bestIdx < options.length && bestOptScore >= 40) {
            return pickAndSelect(options[bestIdx]);
        }
    }

    return false;
}

function naurokClickGridOption(text) {
    const grid = document.querySelector(".test-options-grid");
    if (!grid) return false;

    const items = Array.from(grid.children).filter(isVisibleEl);
    if (!items.length) return false;

    const firstLine = String(text).split("\n")[0];
    const query = normalizeAnswerText(firstLine);

    const letter = firstLine.match(/^\s*([A-ZА-ЯІЇЄ])\s*[).:\-\s]/i);
    if (letter) {
        const idx = letter[1].toUpperCase().charCodeAt(0) - 65;
        if (idx >= 0 && idx < items.length) {
            const cell = items[idx];
            const clickEl = cell.querySelector("[ng-click]") || cell;
            return simulateClick(clickEl);
        }
    }

    for (const cell of items) {
        const norm = normalizeAnswerText(getElText(cell));
        if (norm === query || matchScore(norm, query) >= 40) {
            const clickEl = cell.querySelector("[ng-click]") || cell;
            if (simulateClick(clickEl)) return true;
        }
    }
    return false;
}

function collectOptionCandidates() {
    const list = [];
    const seen = new Set();

    const grid = document.querySelector(".test-options-grid");
    if (grid) {
        Array.from(grid.children).forEach((el) => {
            if (!isVisibleEl(el)) return;
            const raw = getElText(el);
            const norm = normalizeAnswerText(raw);
            if (!norm) return;
            seen.add(el);
            list.push({ el, raw, norm });
        });
    }

    const selectors = [
        ".test-options-grid > *",
        ".nc-option",
        ".nc-option-content",
        ".option-content",
        '[class*="option-content"]',
        "label",
        "li",
        "button",
        ".test-option",
        ".question-option",
        '[class*="option"]',
        '[class*="answer"]',
        '[class*="variant"]',
    ];

    for (const sel of selectors) {
        document.querySelectorAll(sel).forEach((el) => {
            if (seen.has(el) || !isVisibleEl(el)) return;
            const raw = getElText(el);
            if (!raw || raw.length > 400) return;
            const norm = normalizeAnswerText(raw);
            if (!norm) return;
            seen.add(el);
            list.push({ el, raw, norm });
        });
    }
    return list;
}

function resolveClickTarget(el) {
    const input =
        el.querySelector?.('input[type="radio"], input[type="checkbox"]') ||
        (el.tagName === "INPUT" ? el : null) ||
        el.closest("label")?.querySelector('input[type="radio"], input[type="checkbox"]');

    if (input) {
        const label = input.labels?.[0] || input.closest("label");
        return label || input;
    }

    let node = el;
    for (let i = 0; i < 8; i++) {
        if (!node) break;
        const tag = node.tagName;
        const cls = getElClassName(node);
        const role = node.getAttribute?.("role") || "";
        if (
            tag === "LABEL" ||
            tag === "BUTTON" ||
            tag === "LI" ||
            role === "button" ||
            role === "radio" ||
            cls.includes("option") ||
            cls.includes("answer") ||
            cls.includes("variant") ||
            cls.includes("nc-")
        ) {
            return node;
        }
        node = node.parentElement;
    }
    return el;
}

function pickBestCandidate(candidates, query) {
    let best = null;
    let bestScore = 0;

    for (const c of candidates) {
        const s = matchScore(c.norm, query);
        if (s > bestScore) {
            bestScore = s;
            best = c;
        }
    }
    return bestScore >= 40 ? best : null;
}

function findAnswerElement(text) {
    const firstLine = String(text).split("\n")[0];
    const query = normalizeAnswerText(firstLine);
    if (!query) return null;

    const candidates = collectOptionCandidates();

    for (const c of candidates) {
        if (c.norm === query) return resolveClickTarget(c.el);
    }

    const fuzzy = pickBestCandidate(candidates, query);
    if (fuzzy) return resolveClickTarget(fuzzy.el);

    const letter = firstLine.match(/^\s*([A-ZА-ЯІЇЄ])\s*[).:\-]/i);
    if (letter && lastPageOptions.length) {
        const idx = letter[1].toUpperCase().charCodeAt(0) - 65;
        if (idx >= 0 && idx < lastPageOptions.length) {
            const optNorm = normalizeAnswerText(lastPageOptions[idx]);
            for (const c of candidates) {
                if (c.norm === optNorm || matchScore(c.norm, optNorm) >= 40) {
                    return resolveClickTarget(c.el);
                }
            }
        }
    }

    if (lastPageOptions.length) {
        let bestOpt = "";
        let bestOptScore = 0;
        for (const opt of lastPageOptions) {
            const s = matchScore(normalizeAnswerText(opt), query);
            if (s > bestOptScore) {
                bestOptScore = s;
                bestOpt = normalizeAnswerText(opt);
            }
        }
        if (bestOptScore >= 40) {
            for (const c of candidates) {
                if (matchScore(c.norm, bestOpt) >= 40) return resolveClickTarget(c.el);
            }
        }
    }

    return null;
}

function simulateClick(target) {
    if (!target) return false;

    target.scrollIntoView({ block: "center", behavior: "instant" });

    const input =
        target.tagName === "INPUT"
            ? target
            : target.querySelector?.('input[type="radio"], input[type="checkbox"]');

    if (input && (input.type === "radio" || input.type === "checkbox")) {
        // Для чекбоксу — тільки клік (toggle), НЕ встановлювати checked вручну перед кліком
        // Якщо вже вибрано — не чіпаємо (щоб не зняти)
        if (input.type === "checkbox" && input.checked) return true;
        const label = input.labels?.[0] || input.closest("label");
        if (label) {
            label.click();
        } else {
            input.click();
        }
        // Після кліку форсуємо Angular-оновлення
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
    }

    const rect = target.getBoundingClientRect();
    const opts = {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
    };

    ["pointerover", "pointerdown", "mousedown", "mouseup", "pointerup", "click"].forEach((type) => {
        target.dispatchEvent(new MouseEvent(type, opts));
    });
    if (typeof target.click === "function") target.click();
    return true;
}

function resolveAnswersForClick(textOrAnswers) {
    if (Array.isArray(textOrAnswers)) {
        const pageOpts = lastPageOptions.length ? lastPageOptions : getQuestionTextDirectly().options;
        return mapAnswersToPageOptions(textOrAnswers, pageOpts);
    }
    return resolveMultiAnswers(textOrAnswers).answers;
}

function autoClickAnswer(textOrAnswers, onDone) {
    const multi = isMultiAnswerQuestion();
    if (!config.autoClick && !multi) {
        if (onDone) onDone();
        return;
    }
    if (multi && !config.autoClick) config.autoClick = true;

    if (multi) {
        const answers = resolveAnswersForClick(textOrAnswers);

        if (!answers.length) {
            if (onDone) onDone(0);
            return;
        }

        answers.forEach((a) => highlightOnPage(a));

        selectMultipleOnPage(answers, (count) => {
            const finish = () => {
                if (isAutoRunActive && config.autoRun) {
                    setTimeout(() => {
                        naurokClickSaveAnswer(0);
                        if (onDone) setTimeout(onDone, 800);
                    }, 700);
                } else if (onDone) {
                    onDone();
                }
            };

            if (count > 0) setTimeout(finish, 500);
            else {
                const angOk = naurokSelectMultipleViaAngular(answers);
                setTimeout(() => {
                    if (angOk) finish();
                    else if (onDone) onDone();
                    if (!angOk) {
                        lastIcon = "⚠️";
                        lastFullText =
                            (lastFullText || "") +
                            "\n\n⚠️ Кліки не спрацювали — обери варіанти вручну на сторінці.";
                        updateUI(lastIcon, lastFullText);
                    }
                }, 500);
            }
        });
        return;
    }

    // Для звичайних питань - завжди передаємо масив з однією відповіддю
    const answers = Array.isArray(textOrAnswers) ? textOrAnswers : [textOrAnswers];
    const text = answers[0];
    
    console.log("[AutoClick] Спроба клікнути на:", text);
    console.log("[AutoClick] config.autoClick:", config.autoClick);
    
    const attempt = () => {
        console.log("[AutoClick] Спроба naurokSelectViaAngular...");
        if (naurokSelectViaAngular(text)) {
            console.log("[AutoClick] naurokSelectViaAngular успішно");
            return true;
        }
        console.log("[AutoClick] Спроба naurokClickGridOption...");
        if (naurokClickGridOption(text)) {
            console.log("[AutoClick] naurokClickGridOption успішно");
            return true;
        }
        console.log("[AutoClick] Спроба simulateClick(findAnswerElement)...");
        const target = findAnswerElement(text);
        console.log("[AutoClick] findAnswerElement повернув:", target);
        if (simulateClick(target)) {
            console.log("[AutoClick] simulateClick успішно");
            return true;
        }
        console.log("[AutoClick] Всі спроби не вдалися");
        return false;
    };

    if (attempt()) {
        if (onDone) onDone();
    } else {
        setTimeout(() => {
            if (attempt()) {
                if (onDone) onDone();
            } else {
                setTimeout(() => {
                    if (attempt() && onDone) onDone();
                }, 600);
            }
        }, 400);
    }
}

// --- ІНТЕРФЕЙС ---
function bindAuthPanel(box) {
    const errEl = () => document.getElementById("ai-auth-error");

    const showErr = (msg) => {
        authError = msg || "";
        const el = errEl();
        if (el) el.textContent = authError;
    };

    const tryUnlock = async () => {
        const pass = document.getElementById("ai-pass-field")?.value || "";
        if (await verifyPassword(pass)) {
            isUnlocked = true;
            authError = "";
            passwordView = "login";
            updateUI(lastIcon, lastFullText);
        } else {
            showErr("Невірний пароль");
        }
    };

    const trySetup = async () => {
        const p1 = document.getElementById("ai-pass-new")?.value || "";
        const p2 = document.getElementById("ai-pass-confirm")?.value || "";
        if (p1 !== p2) {
            showErr("Паролі не збігаються");
            return;
        }
        try {
            await setPassword(p1);
            isUnlocked = true;
            authError = "";
            passwordView = "login";
            updateUI(lastIcon, lastFullText);
        } catch (e) {
            showErr(e.message || "Помилка збереження");
        }
    };

    const tryReset = async () => {
        const cur = document.getElementById("ai-pass-current")?.value || "";
        const p1 = document.getElementById("ai-pass-new")?.value || "";
        const p2 = document.getElementById("ai-pass-confirm")?.value || "";
        if (p1 !== p2) {
            showErr("Нові паролі не збігаються");
            return;
        }
        try {
            await changePassword(cur, p1);
            isUnlocked = true;
            authError = "";
            passwordView = "login";
            updateUI(lastIcon, lastFullText);
        } catch (e) {
            showErr(e.message || "Помилка зміни пароля");
        }
    };

    document.getElementById("ai-auth-submit")?.addEventListener("click", () => {
        if (passwordView === "setup") trySetup();
        else if (passwordView === "reset") tryReset();
        else tryUnlock();
    });

    document.getElementById("ai-auth-reset-link")?.addEventListener("click", () => {
        passwordView = "reset";
        authError = "";
        updateUI(lastIcon, lastFullText);
    });

    document.getElementById("ai-auth-back")?.addEventListener("click", () => {
        passwordView = "login";
        authError = "";
        updateUI(lastIcon, lastFullText);
    });

    box.querySelectorAll(".pass-input").forEach((input) => {
        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                if (passwordView === "setup") trySetup();
                else if (passwordView === "reset") tryReset();
                else tryUnlock();
            }
        });
    });

    const first = box.querySelector(".pass-input");
    if (first) setTimeout(() => first.focus(), 50);
}

function renderAuthPanel() {
    if (passwordView === "setup") {
        return `
            <div style="text-align:center;">
                <div style="font-size:10px; font-weight:800; color:#28a745; margin-bottom:10px; text-transform:uppercase;">Перший запуск</div>
                <div style="font-size:12px; opacity:0.85; line-height:1.4;">Створіть пароль для цього браузера</div>
                <input type="password" id="ai-pass-new" class="pass-input" placeholder="Новий пароль (мін. 4)" autocomplete="new-password">
                <input type="password" id="ai-pass-confirm" class="pass-input" placeholder="Підтвердження" autocomplete="new-password">
                <button type="button" id="ai-auth-submit" class="auth-btn">Зберегти пароль</button>
                <div id="ai-auth-error" class="auth-error">${authError}</div>
            </div>`;
    }
    if (passwordView === "reset") {
        return `
            <div style="text-align:center;">
                <div style="font-size:10px; font-weight:800; color:#28a745; margin-bottom:10px; text-transform:uppercase;">Змінити пароль</div>
                <input type="password" id="ai-pass-current" class="pass-input" placeholder="Поточний пароль" autocomplete="current-password">
                <input type="password" id="ai-pass-new" class="pass-input" placeholder="Новий пароль (мін. 4)" autocomplete="new-password">
                <input type="password" id="ai-pass-confirm" class="pass-input" placeholder="Підтвердження" autocomplete="new-password">
                <button type="button" id="ai-auth-submit" class="auth-btn">Зберегти новий пароль</button>
                <button type="button" id="ai-auth-back" class="auth-btn secondary">Скасувати</button>
                <div id="ai-auth-error" class="auth-error">${authError}</div>
            </div>`;
    }
    return `
        <div style="text-align:center;">
            <div style="font-size:10px; font-weight:800; color:#28a745; margin-bottom:10px; text-transform:uppercase;">Введіть пароль</div>
            <input type="password" id="ai-pass-field" class="pass-input" placeholder="ваш пароль" autocomplete="current-password">
            <button type="button" id="ai-auth-submit" class="auth-btn">Увійти</button>
            <div id="ai-auth-reset-link" class="auth-link">Змінити пароль</div>
            <div id="ai-auth-error" class="auth-error">${authError}</div>
        </div>`;
}

function updateUI(icon, fullText, opts = {}) {
    if (opts.show) panelVisible = true;

    let box = document.getElementById('ai-res') || document.createElement('div');
    if (!box.id) { box.id = 'ai-res'; box.className = 'ai-box'; document.body.appendChild(box); initDrag(box); }
    
    box.style.setProperty('--bg-op', config.opacity);
    const theme = config.darkMode ? 'ai-dark-theme' : 'ai-light-theme';
    const stealth = config.stealthMode ? 'stealth-mode' : '';
    if (!isUnlocked) {
        box.className = `ai-box ${theme} ${stealth}`;
        box.innerHTML = renderAuthPanel();
        bindAuthPanel(box);
        box.style.display = panelVisible ? "block" : "none";
        return;
    }

    if (config.isMini) {
        box.className = `ai-box ${theme} ${stealth} mini-mode`;
        box.innerHTML = `<div style="font-size:26px;">${icon}</div>`;
    } else {
        box.className = `ai-box ${theme} ${stealth}`;
        box.style.width = "360px";
        box.style.padding = "22px";
        const lines = fullText.split('\n');
        const answer = lines[0];
        const reason = lines.slice(1).join('<br>').trim();
        const q = syncQuota();

        box.innerHTML = `
            <div id="ai-min" style="position:absolute; top:18px; right:22px; cursor:pointer; opacity:0.5; font-size:22px;">−</div>
            <div style="font-size:10px; color:${hasGeminiKeys() ? '#28a745' : '#dc3545'}; font-weight:800; letter-spacing:1px; text-transform:uppercase;">${getHeaderLabel()}</div>
            ${!hasGeminiKeys() ? '<div style="font-size:11px; color:#dc3545; margin-top:6px; line-height:1.4;">Додайте ключі в config.js і перезавантажте розширення</div>' : ''}
            ${hasGeminiKeys() ? `<div style="font-size:10px; opacity:0.65; margin-top:4px;">Ключі: ${activeGeminiKeys().length} • активний #${currentKeyIndex + 1} • Gemini: ${q.left}/${q.total}/день</div>` : ''}

            <div style="display:flex; gap:14px; align-items:start; margin-top:8px;">
                <span style="font-size:32px;">${icon}</span>
                <div style="font-size:15px; line-height:1.5; font-weight:500;">
                    <b id="main-ans">${answer}</b>
                    ${config.showReason && reason ? `<div id="reason-box" style="font-size:12px; opacity:0.7; margin-top:8px; border-top:1px solid rgba(128,128,128,0.2); padding-top:5px;"><b>💡 Пояснення:</b><br>${reason}</div>` : ''}
                </div>
            </div>
            <div style="display:flex; justify-content:center; gap:30px; margin-top:20px;">
                <span id="btn-hist" style="cursor:pointer; font-size:20px; opacity:0.7;">📜</span>
                <span id="btn-sett" style="cursor:pointer; font-size:20px; opacity:0.7;">⚙️</span>
            </div>
            <div id="ai-history-panel" style="display: ${config.isHistoryOpen ? 'block' : 'none'}; border-top:1px solid rgba(128,128,128,0.2); margin-top:10px; padding-top:10px; max-height:150px; overflow-y:auto;">
                ${config.history.length === 0 ? '<div style="opacity:0.5; font-size:11px; text-align:center;">Історія порожня</div>' : config.history.map(h => `<div class="ai-hist-item" style="font-size:11px; margin-bottom:5px; padding:5px; background:rgba(128,128,128,0.1); border-radius:5px; cursor:pointer;" title="Клік — обрати на сторінці">${h}</div>`).reverse().join('')}
            </div>
            <div id="ai-settings-menu" style="display: ${config.isSettingsOpen ? 'block' : 'none'}; border-top:1px solid rgba(128,128,128,0.2); margin-top:10px; padding-top:10px;">
                <div class="setting-row">АВТО-КЛІК <label class="switch"><input type="checkbox" id="c-aclk" ${config.autoClick?'checked':''}><span class="slider-toggle"></span></label></div>
                <div class="setting-row" id="autorun-row" style="display:${config.autoClick?'flex':'none'}; padding-left:14px; font-size:10px; opacity:0.92;">
                    <span>↳ АВТО-ПРОХІД</span>
                    <label class="switch"><input type="checkbox" id="c-arun" ${config.autoRun?'checked':''}><span class="slider-toggle"></span></label>
                </div>
                <div class="setting-row">ОБВЕДЕННЯ <label class="switch"><input type="checkbox" id="c-high" ${config.showHighlight?'checked':''}><span class="slider-toggle"></span></label></div>
                <div class="setting-row">ПОЯСНЕННЯ <label class="switch"><input type="checkbox" id="c-reas" ${config.showReason?'checked':''}><span class="slider-toggle"></span></label></div>
                <div class="setting-row">ТЕМНА ТЕМА <label class="switch"><input type="checkbox" id="c-dark" ${config.darkMode?'checked':''}><span class="slider-toggle"></span></label></div>
                <div class="setting-row">СТЕЛЬС <label class="switch"><input type="checkbox" id="c-stlt" ${config.stealthMode?'checked':''}><span class="slider-toggle"></span></label></div>
                <div class="setting-row" style="opacity:${hasGeminiKeys()?1:0.45};">
                    FREE ШІ (текст)
                    <label class="switch">
                        <input type="checkbox" id="c-free" ${config.useFreeAi?'checked':''} ${hasGeminiKeys()?'':'disabled'}>
                        <span class="slider-toggle"></span>
                    </label>
                </div>
                ${!hasGeminiKeys() ? '<div style="font-size:10px; color:#dc3545; margin:-4px 0 8px;">Потрібен хоча б 1 ключ у config.js</div>' : ''}
            </div>
        `;

        document.getElementById('ai-min').onclick = () => { config.isMini = true; updateUI(icon, fullText); };
        document.getElementById('btn-hist').onclick = () => { config.isHistoryOpen = !config.isHistoryOpen; config.isSettingsOpen = false; updateUI(icon, fullText); };
        document.querySelectorAll(".ai-hist-item").forEach((el) => {
            el.onclick = () => {
                const raw = el.textContent || "";
                if (isMultiAnswerQuestion()) {
                    autoClickAnswer(resolveMultiAnswers(raw).answers);
                } else {
                    autoClickAnswer(raw);
                }
            };
        });
        document.getElementById('btn-sett').onclick = () => { config.isSettingsOpen = !config.isSettingsOpen; config.isHistoryOpen = false; updateUI(icon, fullText); };
        document.getElementById('c-aclk').onchange = (e) => {
            config.autoClick = e.target.checked;
            localStorage.setItem("ai_use_autoclick", config.autoClick ? "1" : "0");
            const autorunRow = document.getElementById("autorun-row");
            if (autorunRow) autorunRow.style.display = config.autoClick ? "flex" : "none";
            if (!config.autoClick) {
                config.autoRun = false;
                localStorage.setItem("ai_use_autorun", "0");
                const arun = document.getElementById("c-arun");
                if (arun) arun.checked = false;
                stopAutoRun();
            }
        };
        document.getElementById("c-arun").onchange = (e) => {
            config.autoRun = e.target.checked;
            localStorage.setItem("ai_use_autorun", config.autoRun ? "1" : "0");
            if (!config.autoRun) stopAutoRun();
        };
        document.getElementById('c-high').onchange = (e) => { config.showHighlight = e.target.checked; if(!e.target.checked) removeHighlights(); };
        document.getElementById('c-reas').onchange = (e) => { config.showReason = e.target.checked; updateUI(icon, fullText); };
        document.getElementById('c-dark').onchange = (e) => { config.darkMode = e.target.checked; updateUI(icon, fullText); };
        document.getElementById('c-stlt').onchange = (e) => { config.stealthMode = e.target.checked; updateUI(icon, fullText); };
        document.getElementById('c-free')?.addEventListener("change", (e) => {
            if (!hasGeminiKeys()) {
                e.target.checked = false;
                config.useFreeAi = false;
                return;
            }
            config.useFreeAi = e.target.checked;
            localStorage.setItem("ai_use_free", config.useFreeAi ? "1" : "0");
            updateUI(icon, fullText);
        });
    }

    box.style.display = panelVisible ? "block" : "none";
}

function initDrag(el) {
    let drag = false, oX, oY;
    el.onmousedown = (e) => {
        if (e.target.closest('.switch') || e.target.id === 'ai-min' || e.target.id?.startsWith('btn-') ||
            e.target.closest('.pass-input') || e.target.closest('.auth-btn') || e.target.closest('.auth-link')) return;
        drag = true; oX = e.clientX - el.offsetLeft; oY = e.clientY - el.offsetTop;
    };
    document.onmousemove = (e) => { if (drag) { el.style.left = (e.clientX - oX) + 'px'; el.style.top = (e.clientY - oY) + 'px'; el.style.right = 'auto'; } };
    document.onmouseup = () => { drag = false; if(config.isMini) { config.isMini = false; updateUI(lastIcon, lastFullText); } };
}

// --- ВИКЛИК AI (Gemini + ротація ключів) ---
function shouldRotateKey(status, data) {
    if (status === 429 || status === 403 || status === 401) return true;
    if (status === 400) {
        const msg = JSON.stringify(data || {}).toLowerCase();
        if (msg.includes("api key") || msg.includes("key") || msg.includes("invalid")) return true;
    }
    return false;
}

async function callGemini(img, att = 0, isMulti = false) {
    const keys = activeGeminiKeys();
    if (!keys.length) {
        return { ok: false, text: NO_KEYS_MESSAGE };
    }
    if (att >= keys.length) {
        return { ok: false, text: "Всі ключі вичерпано або заблоковані.\nДодайте нові ключі в config.js." };
    }

    const keyIndex = (currentKeyIndex + att) % keys.length;
    const apiKey = keys[keyIndex];

    const opts = lastPageOptions.length ? lastPageOptions : getQuestionTextDirectly().options;
    const optsBlock =
        opts.length > 0
            ? "\n\nВаріанти на сторінці (копіюй ТОЧНО, кожен з нового рядка):\n" +
              opts.map((o, i) => `${i + 1}) ${o}`).join("\n")
            : "";
    const promptText = isMulti
        ? "Ти — робот для вирішення тестів. Уважно розбери питання і визнач ТІЛЬКИ дійсно правильні варіанти — НЕ всі підряд. Кожну правильну відповідь пиши ТОЧНИМ текстом зі списку нижче, кожну з НОВОГО РЯДКА, без дефісів і цифр. ОСТАННІМ рядком: ПОЯСНЕННЯ: одне речення чому саме ці варіанти." +
          optsBlock
        : "Ти — робот для вирішення тестів. ПЕРШИМ рядком напиши тільки точний текст правильного варіанта зі списку нижче. З другого рядка — коротке пояснення українською." +
          optsBlock;

    try {
        const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [
                        {
                            parts: [
                                { text: promptText },
                                { inlineData: { mimeType: "image/png", data: img.split(",")[1] } },
                            ],
                        },
                    ],
                }),
            }
        );

        let data = null;
        try {
            data = await res.json();
        } catch (_) {}

        if (shouldRotateKey(res.status, data)) {
            return await callGemini(img, att + 1, isMulti);
        }

        if (!res.ok) {
            return await callGemini(img, att + 1, isMulti);
        }

        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) {
            return await callGemini(img, att + 1, isMulti);
        }

        currentKeyIndex = keyIndex;
        syncQuota(true);
        lastAiRequestAt = Date.now();
        return { ok: true, text: text.trim() };
    } catch (_) {
        return await callGemini(img, att + 1, isMulti);
    }
}

// --- АВТОМАТИЧНЕ ЗЧИТУВАННЯ ТЕКСТУ ЗІ СТОРІНКИ ---
function getQuestionTextDirectly() {
    let qEl =
        document.querySelector(".test-content-text-inner") ||
        document.querySelector(".question-content") ||
        document.querySelector(".nc-question-content") ||
        document.querySelector(".question") ||
        document.querySelector('div[class*="question"]');

    let oTexts = [];
    const gridCells = getGridOptionCells();
    if (gridCells.length) {
        gridCells.forEach((el) => {
            const t = getElText(el);
            if (t) oTexts.push(t);
        });
    }

    let qText = qEl ? qEl.innerText.trim() : "";
    if (!qText) {
        let pEls = document.querySelectorAll('p');
        for (let p of pEls) {
            if (p.innerText.length > 15 && p.offsetParent !== null) {
                qText = p.innerText.trim();
                break;
            }
        }
    }
    
    if (!oTexts.length) {
        document
            .querySelectorAll(
                '.option-content, .nc-option-content, .nc-option, .option, label[class*="option"], ' +
                    'div[class*="option"], div[class*="answer-item"], .test-option, .question-option'
            )
            .forEach((el) => {
                if (el.innerText && el.offsetParent !== null) oTexts.push(el.innerText.trim());
            });
    }

    if (oTexts.length === 0) {
        document.querySelectorAll('li, button').forEach(el => {
            if (el.innerText && el.innerText.length < 100 && el.offsetParent !== null) {
                oTexts.push(el.innerText.trim());
            }
        });
    }
    
    return {
        query: qText,
        options: oTexts
    };
}

function buildFreeAiPrompt(extracted) {
    const multi = isMultiAnswerQuestion();
    const parts = multi
        ? [
              "Потрібно КІЛЬКА правильних варіантів. Кожен варіант — з нового рядка (точний текст зі списку, без A/B). Потім коротке пояснення українською.",
          ]
        : [
              "У першому рядку відповіді скопіюй ТОЧНИЙ текст правильного варіанта зі списку (без літери A/B).",
          ];
    if (extracted.query) parts.push("Питання:\n" + extracted.query);
    if (extracted.options && extracted.options.length > 0) {
        parts.push("Варіанти відповіді:");
        extracted.options.forEach((opt, i) => {
            parts.push(`${String.fromCharCode(65 + i)}) ${opt}`);
        });
    }
    return parts.join("\n\n");
}

function applyAiAnswer(text, providerLabel) {
    cachePageOptions();
    console.log("[applyAiAnswer] RAW text від ШІ:", JSON.stringify(text.slice(0, 300)));
    console.log("[applyAiAnswer] lastPageOptions:", lastPageOptions);
    const multi = isMultiAnswerQuestion();
    console.log("[applyAiAnswer] isMulti:", multi);
    let answers;
    let pageOpts = lastPageOptions.length ? lastPageOptions : getQuestionTextDirectly().options;
    if (multi) {
        const resolved = resolveMultiAnswers(text);
        answers = resolved.answers;
        pageOpts = resolved.pageOpts;
        console.log("[applyAiAnswer] multi answers:", answers);
    } else {
        answers = [text.split("\n")[0]];
    }
    const pureAns = answers.join(" | ");

    config.history.push(pureAns);
    if (multi) answers.forEach((a) => highlightOnPage(a));
    else highlightOnPage(answers[0]);

    const afterClick = () => {
        if (isAutoRunActive && config.autoRun) {
            const answeredQuestionId = getCurrentQuestionId();
            setTimeout(() => waitForNextQuestionAndContinue(answeredQuestionId), 300);
        }
    };

    setTimeout(() => autoClickAnswer(answers, afterClick), 200);

    lastIcon = multi ? "✅☑️" : "✅";
    let reason = text.split("\n").slice(answers.length).join("\n").trim();
    if (providerLabel) reason = (reason ? reason + "\n" : "") + `🆓 Джерело: ${providerLabel}`;
    lastFullText = reason ? `${pureAns}\n${reason}` : text;
    if (multi) {
        lastFullText = pureAns || "(не вдалося зчитати варіанти)";
        if (reason) lastFullText += "\n" + reason;
        if (!pureAns) lastIcon = "⚠️";
    }
    if (isAutoRunActive) {
        lastFullText += "\n\n▶️ Авто-прохід: чекаю наступне питання… (Alt+Q — стоп)";
    }
    updateUI(lastIcon, lastFullText, { show: true });
}

function getCurrentQuestionId() {
    const scope = getNaurokScope();
    if (scope?.test?.question?.id != null) return String(scope.test.question.id);
    const extracted = getQuestionTextDirectly();
    const key = (extracted.query || "") + "||" + (extracted.options || []).join("|");
    return key || null;
}

function isNaurokTestActive() {
    const scope = getNaurokScope();
    if (scope?.test?.scene === 3) return false;
    return !!document.querySelector(".test-options-grid");
}

function clearAutoRunTimer() {
    if (autoRunTimer) {
        clearTimeout(autoRunTimer);
        autoRunTimer = null;
    }
}

function stopAutoRun(message) {
    isAutoRunActive = false;
    clearAutoRunTimer();
    if (message) {
        lastIcon = "⏹️";
        lastFullText = message;
        updateUI(lastIcon, lastFullText, { show: true });
    }
}

function failSolve(message) {
    lastIcon = "❌";
    lastFullText = message;
    updateUI(lastIcon, lastFullText, { show: true });
    if (isAutoRunActive) stopAutoRun(message + "\n\nАвто-прохід зупинено.");
}

function waitForNextQuestionAndContinue(previousQuestionId) {
    clearAutoRunTimer();
    const started = Date.now();
    const minWait = 5000; // екран «правильно/неправильно» перед наступним питанням
    const maxWait = 35000;

    const poll = () => {
        if (!isAutoRunActive) return;

        if (!isNaurokTestActive()) {
            stopAutoRun("Тест завершено або сторінка змінилась.");
            return;
        }

        const scope = getNaurokScope();
        const saving = scope?.disableSave === true;
        const currentId = getCurrentQuestionId();
        const elapsed = Date.now() - started;

        if (
            elapsed >= minWait &&
            currentId &&
            currentId !== previousQuestionId &&
            !saving
        ) {
            autoRunTimer = setTimeout(() => solveCurrentQuestion(), 500);
            return;
        }

        if (elapsed >= maxWait) {
            stopAutoRun(
                "Не дочекався наступного питання.\nПереконайтесь, що тест відкритий, або натисніть Alt+Q ще раз."
            );
            return;
        }

        autoRunTimer = setTimeout(poll, 450);
    };

    autoRunTimer = setTimeout(poll, minWait);
}

function getHeaderLabel() {
    if (!hasGeminiKeys()) return "Немає ключів • ШІ вимкнено";
    if (config.useFreeAi) return "FREE ШІ (текст)";
    return `Gemini 2.5 • ключ #${currentKeyIndex + 1}/${activeGeminiKeys().length}`;
}

function guardBeforeAiRequest() {
    if (!hasGeminiKeys()) {
        failSolve(NO_KEYS_MESSAGE);
        return false;
    }
    const since = Date.now() - lastAiRequestAt;
    if (lastAiRequestAt && since < AI_COOLDOWN_MS) {
        const wait = Math.ceil((AI_COOLDOWN_MS - since) / 1000);
        failSolve(`Зачекайте ${wait} с перед наступним запитом.`);
        return false;
    }
    const q = syncQuota();
    if (q.left <= 0 && !config.useFreeAi) {
        failSolve(`Денний ліміт Gemini (${q.total}) вичерпано.\nСпробуйте завтра.`);
        return false;
    }
    return true;
}

function solveCurrentQuestion() {
    if (!isUnlocked) return;
    if (!guardBeforeAiRequest()) return;

    cachePageOptions();

    if (!isNaurokTestActive()) {
        failSolve("Відкрийте питання тесту на НаУрок.");
        return;
    }

    if (config.useFreeAi) {
        const status = isAutoRunActive ? "▶️ Авто-прохід…" : "⌛";
        updateUI(status, isAutoRunActive ? "Аналізую питання…\nAlt+Q — зупинити" : "FREE ШІ...", { show: true });
        const extracted = getQuestionTextDirectly();
        const prompt = buildFreeAiPrompt(extracted);
        if (!prompt.trim()) {
            failSolve("Не знайдено текст питання на сторінці.\nВідкрийте картку питання.");
            return;
        }
        chrome.runtime.sendMessage(
            { action: "freeAiChat", prompt, keyFingerprint: getKeysFingerprint() },
            (res) => {
                if (chrome.runtime.lastError) {
                    failSolve(chrome.runtime.lastError.message);
                    return;
                }
                if (res?.ok) {
                    lastAiRequestAt = Date.now();
                    applyAiAnswer(res.text, res.provider);
                } else {
                    failSolve(res?.text || "Помилка FREE ШІ");
                }
            }
        );
        return;
    }

    updateUI(isAutoRunActive ? "▶️" : "⌛", isAutoRunActive ? "Аналізую (скрін)…" : "Шукаю...", { show: true });
    chrome.runtime.sendMessage({ action: "capture" }, async (res) => {
        if (chrome.runtime.lastError) {
            failSolve("Скріншот: " + chrome.runtime.lastError.message);
            return;
        }
        if (!res?.img) {
            const hint = res?.error ? "\n" + res.error : "";
            failSolve(
                "Не вдалося зробити скріншот." +
                    hint +
                    "\n\nСпробуй: увімкни FREE ШІ (текст) в ⚙️ — без скріншота."
            );
            return;
        }
        const r = await callGemini(res.img, 0, isMultiAnswerQuestion());
        if (r.ok) {
            applyAiAnswer(r.text);
        } else {
            failSolve(r.text);
        }
    });
}

function toggleAutoRun() {
    if (!config.autoRun) {
        solveCurrentQuestion();
        return;
    }

    if (!config.autoClick) {
        config.autoClick = true;
        localStorage.setItem("ai_use_autoclick", "1");
    }

    if (isAutoRunActive) {
        stopAutoRun("Авто-прохід зупинено.\nAlt+Q — знову запустити.");
        return;
    }

    isAutoRunActive = true;
    const mode = config.useFreeAi ? "FREE ШІ" : "Gemini";
    updateUI("▶️", `Авто-прохід (${mode})\nАналізую перше питання…\nAlt+Q — зупинити`, { show: true });
    solveCurrentQuestion();
}


// --- ГАРЯЧІ КЛАВІШІ ---
document.addEventListener('keydown', (e) => {
    if (e.altKey && (e.code === 'KeyX' || e.key === 'ч')) {
        panelVisible = !panelVisible;
        updateUI(lastIcon, lastFullText);
        if (panelVisible && !isUnlocked) {
            setTimeout(() => document.querySelector('#ai-res .pass-input')?.focus(), 50);
        }
    }

    if (isUnlocked && e.altKey && (e.code === 'KeyQ' || e.key === 'й')) {
        if (config.autoRun) {
            toggleAutoRun();
        } else {
            solveCurrentQuestion();
        }
    }
});

async function initAuth() {
    const set = await isPasswordSet();
    passwordView = set ? "login" : "setup";
    if (!hasGeminiKeys()) {
        lastIcon = "🔑";
        lastFullText = NO_KEYS_MESSAGE;
    }
    // Меню не показуємо — лише Alt+X
}

initAuth();
