# ZeroVault — Multi-User Password Vault

A clean, zero-knowledge, web-based password and file vault built for managing multiple users and customers with client-side encryption.

**Live Demo:** https://pdc18zerovault.vercel.app/

---

## Key Features

- **Multi-User Authentication**
  - Dedicated **Login / Create Account** screen on launch.
  - Per-user account isolation with salted SHA-256 password verification and one-click **Logout**.
- **Master Password Encryption**
  - First-time users create a **Master Password** after signing in.
  - Returning users unlock their encrypted vault using the same Master Password.
  - Client-side **PBKDF2 (120,000 iterations, SHA-256)** key derivation + **AES-GCM (256-bit)** encryption via the Web Crypto API.
- **Multi-Customer Workspace**
  - Organize credentials and files under separate **Customers** (clients/projects) with a sidebar switcher, add, and delete controls.
- **Separate Pages & SaaS Record View**
  - **Create Password:** Add site/file title, username, password, notes, and **Upload File** attachments.
  - **Saved Passwords:** Searchable card grid with password visibility toggle, **View Details**, **Edit**, and **Delete** actions.
  - **Full-Page View Details:** Complete SaaS-style record view with breadcrumb navigation, copy buttons, password reveal, strength badge, timestamps, inline **Uploaded File** preview, and **Download File** button.
- **Security Radar & Activity Log**
  - Client-side check for **weak** and **reused** passwords.
  - **Export Encrypted Snapshot** to download a JSON backup of the encrypted local vault.
  - Compact live activity timeline for sign-ins, unlocks, saves, copies, downloads, and deletions.


---

## Project Structure

```text
PDC18_ZeroVault/
├── index.html                  # Standalone ZeroVault web application (Auth, Master Vault, UI, Crypto)
├── README.md                   # Project documentation
├── api/                        # Optional serverless API routes (if backend sync is enabled)
│   └── vault/                  # Vault metadata & encrypted entries endpoints
├── extension/                  # Legacy / optional MV3 extension files (archived / not required for web app)
│   ├── background.js           # Service worker key & message handler
│   ├── content.js              # Page credential bar & form hook
│   └── manifest.json           # Extension manifest
└── public/                     # Static assets / fallback HTML (if present in deployment)
    └── index.html              # Mirrored entry point for static hosts
```

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3, JavaScript (Single-file standalone `index.html`)
- **Cryptography:** Web Crypto API (`PBKDF2`, `AES-GCM` 256-bit, `SHA-256`)
- **Storage:** Client-side encrypted `localStorage` (zero-knowledge; plaintext secrets never leave the browser)
- **Deployment:** Vercel

## Storage & Persistence

- **Primary Database:** **Neon** (serverless PostgreSQL) for cloud persistence and multi-device access (when backend API routes are connected).
- **Client-Side Cache / Fallback:** Encrypted `localStorage` (`zv_v2_*`) using **PBKDF2 (SHA-256)** + **AES-GCM (256-bit)** for instant zero-knowledge reads and offline continuity.
- **Snapshot Backups:** **Export Encrypted Snapshot** downloads a JSON dump of the encrypted vault state.