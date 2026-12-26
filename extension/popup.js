const $ = (id) => document.getElementById(id);

async function loadCfg() {
  const { zvConfig = {} } = await chrome.storage.local.get('zvConfig');
  $('apiUrl').value = zvConfig.apiUrl || 'https://pdc18zerovault.vercel.app';
  if (zvConfig.email) $('email').value = zvConfig.email;
  $('status').textContent = zvConfig.token ? 'Logged in — unlock master password' : 'Not logged in';
}

async function auth(mode) {
  const apiUrl = $('apiUrl').value.trim().replace(/\/+$/, '');
  const email = $('email').value.trim();
  const password = $('password').value;
  if (!apiUrl || !email || !password) {
    $('status').textContent = 'API URL, email, and password required';
    return;
  }
  $('status').textContent = `${mode === 'register' ? 'Registering' : 'Logging in'}...`;
  try {
    const r = await fetch(`${apiUrl}/api/auth/${mode}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const raw = await r.text();
    let data = {};
    try { data = JSON.parse(raw); } catch { data = { error: raw.slice(0, 140) || `HTTP ${r.status}` }; }
    if (!r.ok) {
      $('status').textContent = data.error || `Auth failed (${r.status})`;
      return;
    }
    await chrome.storage.local.set({ zvConfig: { apiUrl, email, token: data.token } });
    $('status').textContent = mode === 'register' ? 'Registered & logged in' : 'Logged in';
  } catch (err) {
    $('status').textContent = `Fetch error: ${err.message}`;
  }
}

$('loginBtn').onclick = () => auth('login');
$('regBtn').onclick = () => auth('register');

$('unlockBtn').onclick = async () => {
  const masterPass = $('masterPass').value;
  if (!masterPass) {
    $('status').textContent = 'Enter master password';
    return;
  }
  $('status').textContent = 'Unlocking...';
  try {
    const res = await chrome.runtime.sendMessage({ type: 'UNLOCK_VAULT', masterPass });
    $('status').textContent = res?.ok ? 'Vault unlocked in session' : (res?.error || 'Unlock failed');
  } catch (err) {
    $('status').textContent = `Unlock error: ${err.message}`;
  }
};

loadCfg();
