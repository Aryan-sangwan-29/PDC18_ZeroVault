const enc = new TextEncoder();
const dec = new TextDecoder();
let sessionKey = null;

const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));

async function deriveKey(password, saltB64, iterations = 210000) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromB64(saltB64), iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptSecret(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return { iv: toB64(iv), ciphertext: toB64(ct) };
}

async function decryptSecret(key, ivB64, ctB64) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(ivB64) }, key, fromB64(ctB64));
  return dec.decode(pt);
}

async function apiFetch(path, opts = {}) {
  const { zvConfig } = await chrome.storage.local.get('zvConfig');
  if (!zvConfig?.apiUrl || !zvConfig?.token) throw new Error('Login required');
  const r = await fetch(`${zvConfig.apiUrl}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${zvConfig.token}`,
      ...(opts.headers || {})
    }
  });
  if (!r.ok) throw new Error(`API ${r.status}`);
  return r.json();
}


  async function getSessionKey() {
    if (typeof sessionKey !== 'undefined' && sessionKey) return sessionKey;
    try {
      const data = await chrome.storage.session.get('zvSessionJwk');
      if (data?.zvSessionJwk) {
        sessionKey = await crypto.subtle.importKey(
          'jwk',
          data.zvSessionJwk,
          { name: 'AES-GCM', length: 256 },
          true,
          ['encrypt', 'decrypt']
        );
        return sessionKey;
      }
    } catch (_) {}
    return null;
  }
  async function setSessionKey(key) {
    await setSessionKey(key);
    try {
      const jwk = await crypto.subtle.exportKey('jwk', key);
      await chrome.storage.session.set({ zvSessionJwk: jwk });
    } catch (_) {}
  }


  async function persistSessionKey(key) {
    await persistSessionKey(key);
    try {
      const jwk = await crypto.subtle.exportKey("jwk", key);
      await chrome.storage.session.set({ zvSessionJwk: jwk });
    } catch (_) {}
  }
  async function getSessionKey() {
    if (typeof sessionKey !== "undefined" && sessionKey) return sessionKey;
    try {
      const data = await chrome.storage.session.get("zvSessionJwk");
      if (data?.zvSessionJwk) {
        sessionKey = await crypto.subtle.importKey(
          "jwk",
          data.zvSessionJwk,
          { name: "AES-GCM", length: 256 },
          true,
          ["encrypt", "decrypt"]
        );
        return sessionKey;
      }
    } catch (_) {}
    return null;
  }

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === 'UNLOCK_VAULT') {
        const metaRes = await apiFetch('/api/vault/meta');
        if (!metaRes.initialized) {
          const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
          const key = await deriveKey(msg.masterPass, salt, 210000);
          const v = await encryptSecret(key, 'ZV_OK');
          await apiFetch('/api/vault/meta', {
            method: 'POST',
            body: JSON.stringify({ kdf_salt: salt, iterations: 210000, verifier_iv: v.iv, verifier_ct: v.ciphertext })
          });
          await setSessionKey(key);
          return sendResponse({ ok: true });
        }
        const key = await deriveKey(msg.masterPass, metaRes.meta.kdf_salt, metaRes.meta.iterations);
        const check = await decryptSecret(key, metaRes.meta.verifier_iv, metaRes.meta.verifier_ct);
        if (check !== 'ZV_OK') throw new Error('Wrong master password');
        await setSessionKey(key);
        return sendResponse({ ok: true });
      }

      if (msg.type === 'SAVE_CREDENTIAL') {
        const activeKey = await getSessionKey();
          if (!activeKey) return sendResponse({ ok: false, error: 'Vault locked' });
        const encData = await encryptSecret(activeKey, msg.password);
        await apiFetch('/api/vault/entries', {
          method: 'POST',
          body: JSON.stringify({
            id: crypto.randomUUID(),
            title: msg.origin,
            username: msg.username,
            origin: msg.origin,
            iv: encData.iv,
            ciphertext: encData.ciphertext
          })
        });
        return sendResponse({ ok: true });
      }

      if (msg.type === 'GET_MATCHES') {
        const activeKey = await getSessionKey();
          if (!activeKey) return sendResponse({ ok: false, error: 'Vault locked', entries: [] });
        const { entries } = await apiFetch(`/api/vault/entries?origin=${encodeURIComponent(msg.origin)}`);
        const out = [];
        for (const e of entries) {
          try {
            out.push({ id: e.id, username: e.username, password: await decryptSecret(activeKey, e.iv, e.ciphertext) });
          } catch {}
        }
        return sendResponse({ ok: true, entries: out });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err.message });
    }
  })();
  return true;
});
