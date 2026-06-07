/* auth.js — локальний пароль (chrome.storage.local, SHA-256) */

const PASS_STORAGE_KEY = "ai_helper_pass_hash";

async function hashPassword(password) {
    const data = new TextEncoder().encode(String(password));
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
}

function getStoredPassHash() {
    return new Promise((resolve) => {
        chrome.storage.local.get(PASS_STORAGE_KEY, (r) => {
            resolve(r[PASS_STORAGE_KEY] || null);
        });
    });
}

function savePassHash(hash) {
    return new Promise((resolve) => {
        chrome.storage.local.set({ [PASS_STORAGE_KEY]: hash }, resolve);
    });
}

async function isPasswordSet() {
    return !!(await getStoredPassHash());
}

async function verifyPassword(password) {
    const stored = await getStoredPassHash();
    if (!stored) return false;
    return (await hashPassword(password)) === stored;
}

async function setPassword(password) {
    const p = String(password || "").trim();
    if (p.length < 4) throw new Error("Пароль має бути мінімум 4 символи");
    await savePassHash(await hashPassword(p));
}

async function changePassword(currentPassword, newPassword) {
    const ok = await verifyPassword(currentPassword);
    if (!ok) throw new Error("Невірний поточний пароль");
    await setPassword(newPassword);
}
