const $ = (id) => document.getElementById(id);

async function loadCfg() {
  const { zvConfig = {} } = await chrome.storage.local.get('zvConfig');
  if (zvConfig.apiUrl) $('apiUrl').value = zvConfig.apiUrl;
  if (zvConfig.email) $('email').value = zvConfig.email;
  $('status').textContent = zvConfig.token ? 'Logged in — unlock master password' : 'Not logged in';
}

async function auth(mode) {
  const apiUrl = $('apiUrl').value.trim().replace(/\/+$/, '');
  const email = $('email').value.trim();
  const password = $('password').value;
  const r = await fetch(`${apiUrl}/api/auth/${mode}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await r.json();
  if (!r.ok) return ($('status').textContent = data.error || 'Auth failed');
  await chrome.storage.local.set({ zvConfig: { apiUrl, email, token: data.token } });
  $('status').textContent = 'Logged in';
}

$('loginBtn').onclick = () => auth('login');
$('regBtn').onclick = () => auth('register');

$('unlockBtn').onclick = async () => {
  const masterPass = $('masterPass').value;
  const res = await chrome.runtime.sendMessage({ type: 'UNLOCK_VAULT', masterPass });
  $('status').textContent = res?.ok ? 'Vault unlocked in session' : (res?.error || 'Unlock failed');
};

loadCfg();
