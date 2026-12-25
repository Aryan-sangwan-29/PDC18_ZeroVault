const path = require('path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const app = express();
const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.STORAGE_URL;
const pool = new Pool(
  dbUrl
    ? { connectionString: dbUrl, ssl: { rejectUnauthorized: false } }
    : { host: "127.0.0.1", port: 5432 }
);

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-vercel';

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));

function auth(req, res, next) {
  const hdr = req.headers.authorization || '';
  const token = hdr.startsWith('Bearer ') ? hdr.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

app.post('/api/auth/register', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password || password.length < 8) {
    return res.status(400).json({ error: 'Email and 8+ char password required' });
  }
  const hash = await bcrypt.hash(password, 12);
  try {
    const { rows } = await pool.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email',
      [email.trim().toLowerCase(), hash]
    );
    const token = jwt.sign({ uid: rows[0].id, email: rows[0].email }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, user: rows[0] });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Email already registered' });
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const { rows } = await pool.query('SELECT id, email, password_hash FROM users WHERE email = $1', [
    String(email || '').trim().toLowerCase()
  ]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password || '', user.password_hash))) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const token = jwt.sign({ uid: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: { id: user.id, email: user.email } });
});

app.get('/api/vault/meta', auth, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM vault_meta WHERE user_id = $1', [req.user.uid]);
  res.json({ initialized: Boolean(rows[0]), meta: rows[0] || null });
});

app.post('/api/vault/meta', auth, async (req, res) => {
  const { kdf_salt, iterations = 210000, verifier_iv, verifier_ct } = req.body || {};
  await pool.query(
    `INSERT INTO vault_meta (user_id, kdf_salt, iterations, verifier_iv, verifier_ct, updated_at)
     VALUES ($1,$2,$3,$4,$5,NOW())
     ON CONFLICT (user_id) DO NOTHING`,
    [req.user.uid, kdf_salt, iterations, verifier_iv, verifier_ct]
  );
  res.status(201).json({ ok: true });
});

app.get('/api/vault/entries', auth, async (req, res) => {
  const origin = (req.query.origin || '').trim();
  const sql = origin
    ? 'SELECT * FROM vault_entries WHERE user_id = $1 AND deleted = FALSE AND origin = $2 ORDER BY updated_at DESC'
    : 'SELECT * FROM vault_entries WHERE user_id = $1 AND deleted = FALSE ORDER BY updated_at DESC';
  const params = origin ? [req.user.uid, origin] : [req.user.uid];
  const { rows } = await pool.query(sql, params);
  res.json({ entries: rows });
});

app.post('/api/vault/entries', auth, async (req, res) => {
  const { id, title, username, origin = '', iv, ciphertext, deleted = false } = req.body || {};
  await pool.query(
    `INSERT INTO vault_entries (user_id, id, title, username, origin, iv, ciphertext, updated_at, deleted)
     VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),$8)
     ON CONFLICT (user_id, id) DO UPDATE SET
       title = EXCLUDED.title,
       username = EXCLUDED.username,
       origin = EXCLUDED.origin,
       iv = EXCLUDED.iv,
       ciphertext = EXCLUDED.ciphertext,
       updated_at = NOW(),
       deleted = EXCLUDED.deleted`,
    [req.user.uid, id, title, username, origin, iv, ciphertext, Boolean(deleted)]
  );
  res.status(201).json({ ok: true });
});


app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, db: "connected" });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

if (require.main === module) {
  const port = process.env.PORT || 4018;
  app.listen(port, () => console.log(`ZeroVault API on ${port}`));
}

module.exports = app;
