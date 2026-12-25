# ZeroVault (`PDC18_ZeroVault`)

Zero-knowledge encrypted password manager with a **Vercel + Neon Postgres** backend and a **Manifest V3 Chrome Extension** for save/autofill.

## How Evaluators Load the Extension
1. Download or clone `https://github.com/Aryan-sangwan-29/PDC18_ZeroVault`.
2. Open `chrome://extensions` in Chrome/Edge and enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder.
4. Open the extension popup, enter the live Vercel URL, register/login, and unlock with the Master Password.

## Vercel Environment Variables
- `DATABASE_URL` — Neon Postgres connection string (run `schema.sql` first)
- `JWT_SECRET` — strong random secret
