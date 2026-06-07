importScripts("config.js", "keys.js", "freeAi.js");

async function capturePageScreenshot(sender) {
    const tabId = sender.tab?.id;
    const windowId = sender.tab?.windowId;

    if (tabId) {
        try {
            await chrome.tabs.update(tabId, { active: true });
        } catch (_) {}
    }

    if (tabId && chrome.tabs.captureTab) {
        try {
            const dataUrl = await chrome.tabs.captureTab(tabId, { format: "png" });
            if (dataUrl) return { img: dataUrl };
        } catch (e) {
            // fallback нижче
        }
    }

    return new Promise((resolve) => {
        chrome.tabs.captureVisibleTab(
            windowId ?? chrome.windows.WINDOW_ID_CURRENT,
            { format: "png" },
            (dataUrl) => {
                if (chrome.runtime.lastError) {
                    resolve({ error: chrome.runtime.lastError.message });
                } else if (!dataUrl) {
                    resolve({ error: "Порожній скріншот" });
                } else {
                    resolve({ img: dataUrl });
                }
            }
        );
    });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "capture") {
        if (!hasGeminiKeys()) {
            sendResponse({ error: NO_KEYS_MESSAGE });
            return;
        }
        capturePageScreenshot(sender)
            .then((result) => sendResponse(result))
            .catch((err) =>
                sendResponse({ error: err.message || "Помилка скріншота" })
            );
        return true;
    }

    if (request.action === "freeAiChat") {
        const tabId = sender.tab?.id;
        getFreeAiResponse(request.prompt || "", tabId, request.keyFingerprint || "")
            .then((result) => sendResponse(result))
            .catch((err) =>
                sendResponse({
                    ok: false,
                    text: err.message || "Помилка FREE ШІ",
                })
            );
        return true;
    }

    if (request.action === "getKeyStatus") {
        sendResponse({
            hasKeys: hasGeminiKeys(),
            count: activeGeminiKeys().length,
            fingerprint: getKeysFingerprint(),
        });
        return;
    }
});
