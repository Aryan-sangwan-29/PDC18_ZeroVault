(function () {
  const origin = location.origin;
  const passInput = document.querySelector('input[type="password"]');
  if (!passInput) return;

  const form = passInput.closest('form') || document.body;
  const userInput =
    form.querySelector('input[type="email"], input[name*="user" i], input[name*="email" i], input[type="text"]') ||
    null;

  const bar = document.createElement('div');
  bar.style.cssText =
    'position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#141418;color:#f4f4f6;border:1px solid #eab308;padding:10px 14px;border-radius:10px;font:13px system-ui,sans-serif;display:flex;gap:8px;align-items:center;box-shadow:0 8px 24px rgba(0,0,0,.45)';
  bar.innerHTML = '<span>ZeroVault</span><button id="zvFillBtn" style="background:#eab308;color:#111;border:none;padding:5px 10px;border-radius:6px;font-weight:700;cursor:pointer">Fill</button>';
  document.body.appendChild(bar);

  bar.querySelector('#zvFillBtn').onclick = async () => {
    const res = await chrome.runtime.sendMessage({ type: 'GET_MATCHES', origin });
    if (!res?.ok || !res.entries?.length) return alert('ZeroVault: Unlock vault or no saved match for this site.');
    const match = res.entries[0];
    if (userInput) {
      userInput.value = match.username;
      userInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    passInput.value = match.password;
    passInput.dispatchEvent(new Event('input', { bubbles: true }));
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    if (!passInput.value) return;
    await chrome.runtime.sendMessage({
      type: 'SAVE_CREDENTIAL',
      origin,
      username: userInput ? userInput.value : '',
      password: passInput.value
    });
  });
})();
