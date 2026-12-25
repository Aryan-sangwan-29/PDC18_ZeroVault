let vaultKey = null;
let metaCache = null;
let decryptedCache = [];

const enc = new TextEncoder();
const dec = new TextDecoder();
const $ = (id) => document.getElementById(id);

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}

async function deriveKey(password, saltB64, iterations = 210000) {
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromB64(saltB64), iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptText(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return { iv: toB64(iv), ciphertext: toB64(ct) };
}

async function decryptText(key, ivB64, ctB64) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(ivB64) }, key, fromB64(ctB64));
  return dec.decode(pt);
}

async function initApp() {
  const res = await fetch('/api/meta').then((r) => r.json());
  metaCache = res.meta;
  $('authTitle').textContent = res.initialized ? 'Unlock ZeroVault' : 'Create Master Password';
  $('authSubmit').textContent = res.initialized ? 'Unlock Vault' : 'Initialize Vault';
}

$('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pass = $('masterPass').value;

  if (!metaCache) {
    const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
    const key = await deriveKey(pass, salt, 210000);
    const verifier = await encryptText(key, 'ZV_OK');
    const r = await fetch('/api/meta/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kdf_salt: salt,
        iterations: 210000,
        verifier_iv: verifier.iv,
        verifier_ct: verifier.ciphertext
      })
    });
    if (!r.ok) return alert((await r.json()).error || 'Failed to initialize');
    vaultKey = key;
  } else {
    const key = await deriveKey(pass, metaCache.kdf_salt, metaCache.iterations);
    try {
      const check = await decryptText(key, metaCache.verifier_iv, metaCache.verifier_ct);
      if (check !== 'ZV_OK') throw new Error();
      vaultKey = key;
    } catch {
      return alert('Wrong master password');
    }
  }

  $('masterPass').value = '';
  $('authCard').hidden = true;
  $('vaultSection').hidden = false;
  $('lockBtn').hidden = false;
  $('statusText').textContent = 'Unlocked (Local AES-GCM)';
  await loadEntries();
});

$('entryForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const { iv, ciphertext } = await encryptText(vaultKey, fd.get('secret'));
  await fetch('/api/entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: crypto.randomUUID(),
      title: fd.get('title'),
      username: fd.get('username'),
      url: fd.get('url'),
      iv,
      ciphertext
    })
  });
  e.target.reset();
  await loadEntries();
});

function renderEntries() {
  const q = ($('searchInput').value || '').trim().toLowerCase();
  const list = $('entriesList');
  list.innerHTML = '';

  const filtered = decryptedCache.filter((row) =>
    !q ||
    row.title.toLowerCase().includes(q) ||
    row.username.toLowerCase().includes(q) ||
    (row.url || '').toLowerCase().includes(q)
  );

  if (!filtered.length) {
    list.innerHTML = '<div class="card muted">No matching vault entries.</div>';
    return;
  }

  for (const row of filtered) {
    const div = document.createElement('div');
    div.className = 'item';
    div.innerHTML = `
      <div>
        <strong>${esc(row.title)}</strong>
        <div class="mono muted">${esc(row.username)}</div>
        ${row.url ? `<div class="mono muted">${esc(row.url)}</div>` : ''}
        <div class="mono secret" data-val="${esc(row.secret)}">••••••••</div>
      </div>
      <div class="row">
        <button class="btn ghost toggleBtn" type="button">Reveal</button>
        <button class="btn danger delBtn" type="button">Delete</button>
      </div>
    `;
    const secEl = div.querySelector('.secret');
    div.querySelector('.toggleBtn').onclick = (ev) => {
      const shown = secEl.dataset.open === '1';
      secEl.textContent = shown ? '••••••••' : secEl.dataset.val;
      secEl.dataset.open = shown ? '0' : '1';
      ev.target.textContent = shown ? 'Reveal' : 'Hide';
    };
    div.querySelector('.delBtn').onclick = async () => {
      await fetch(`/api/entries/${encodeURIComponent(row.id)}`, { method: 'DELETE' });
      await loadEntries();
    };
    list.appendChild(div);
  }
}

async function loadEntries() {
  const { entries } = await fetch('/api/entries').then((r) => r.json());
  const next = [];
  for (const row of entries) {
    let secret = '•••';
    try { secret = await decryptText(vaultKey, row.iv, row.ciphertext); } catch { secret = 'Decrypt error'; }
    next.push({ ...row, secret });
  }
  decryptedCache = next;
  renderEntries();
}

$('searchInput').addEventListener('input', renderEntries);

$('exportBtn').onclick = async () => {
  const data = await fetch('/api/backup/export').then((r) => r.json());
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `zerovault-backup-${Date.now()}.json`;
  a.click();
};

$('importInput').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const payload = JSON.parse(await file.text());
  await fetch('/api/sync/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  await initApp();
  if (vaultKey) await loadEntries();
  alert('Encrypted sync merged');
};

$('lockBtn').onclick = () => {
  vaultKey = null;
  decryptedCache = [];
  $('vaultSection').hidden = true;
  $('lockBtn').hidden = true;
  $('authCard').hidden = false;
  $('statusText').textContent = 'Locked (Zero-Knowledge, Offline)';
  initApp();
};

initApp();

// Idle auto-lock (120 seconds) + clipboard helper
let idleTimer = null;
function resetIdleLock() {
  if (!vaultKey) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    $('lockBtn').click();
  }, 120000);
}
['click', 'keydown', 'mousemove'].forEach((ev) => {
  document.addEventListener(ev, resetIdleLock, { passive: true });
});
