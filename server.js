const path = require('path');
const express = require('express');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 4018;

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/meta', (req, res) => {
  const meta = db.prepare('SELECT * FROM vault_meta WHERE id = 1').get();
  res.json({ initialized: Boolean(meta), meta: meta || null });
});

app.post('/api/meta/init', (req, res) => {
  const { kdf_salt, iterations, verifier_iv, verifier_ct } = req.body || {};
  if (!kdf_salt || !verifier_iv || !verifier_ct) {
    return res.status(400).json({ error: 'Missing KDF verifier fields.' });
  }
  const existing = db.prepare('SELECT id FROM vault_meta WHERE id = 1').get();
  if (existing) return res.status(409).json({ error: 'Vault already initialized.' });

  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO vault_meta (id, kdf_salt, iterations, verifier_iv, verifier_ct, updated_at)
    VALUES (1, ?, ?, ?, ?, ?)
  `).run(kdf_salt, Number(iterations) || 210000, verifier_iv, verifier_ct, now);

  res.status(201).json({ ok: true, updated_at: now });
});

app.get('/api/entries', (req, res) => {
  const rows = db.prepare('SELECT * FROM entries WHERE deleted = 0 ORDER BY updated_at DESC').all();
  res.json({ entries: rows });
});

app.post('/api/entries', (req, res) => {
  const { id, title, username, url, iv, ciphertext } = req.body || {};
  if (!id || !title || !iv || !ciphertext) {
    return res.status(400).json({ error: 'Missing entry fields.' });
  }
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO entries (id, title, username, url, iv, ciphertext, updated_at, deleted)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      username = excluded.username,
      url = excluded.url,
      iv = excluded.iv,
      ciphertext = excluded.ciphertext,
      updated_at = excluded.updated_at,
      deleted = 0
  `).run(id, title, username || '', url || '', iv, ciphertext, now);

  res.status(201).json({ id, updated_at: now });
});

app.delete('/api/entries/:id', (req, res) => {
  const now = new Date().toISOString();
  db.prepare('UPDATE entries SET deleted = 1, updated_at = ? WHERE id = ?').run(now, req.params.id);
  res.json({ ok: true });
});

app.get('/api/backup/export', (req, res) => {
  const meta = db.prepare('SELECT * FROM vault_meta WHERE id = 1').get();
  const entries = db.prepare('SELECT * FROM entries').all();
  res.json({ format: 'zerovault-v1', exported_at: new Date().toISOString(), meta, entries });
});

app.post('/api/sync/import', (req, res) => {
  const { meta, entries } = req.body || {};
  if (!Array.isArray(entries)) return res.status(400).json({ error: 'Invalid backup payload.' });

  const tx = db.transaction(() => {
    if (meta && !db.prepare('SELECT id FROM vault_meta WHERE id = 1').get()) {
      db.prepare(`
        INSERT INTO vault_meta (id, kdf_salt, iterations, verifier_iv, verifier_ct, updated_at)
        VALUES (1, ?, ?, ?, ?, ?)
      `).run(meta.kdf_salt, meta.iterations || 210000, meta.verifier_iv, meta.verifier_ct, meta.updated_at || new Date().toISOString());
    }
    const upsert = db.prepare(`
      INSERT INTO entries (id, title, username, url, iv, ciphertext, updated_at, deleted)
      VALUES (@id, @title, @username, @url, @iv, @ciphertext, @updated_at, @deleted)
      ON CONFLICT(id) DO UPDATE SET
        title = CASE WHEN excluded.updated_at > entries.updated_at THEN excluded.title ELSE entries.title END,
        username = CASE WHEN excluded.updated_at > entries.updated_at THEN excluded.username ELSE entries.username END,
        url = CASE WHEN excluded.updated_at > entries.updated_at THEN excluded.url ELSE entries.url END,
        iv = CASE WHEN excluded.updated_at > entries.updated_at THEN excluded.iv ELSE entries.iv END,
        ciphertext = CASE WHEN excluded.updated_at > entries.updated_at THEN excluded.ciphertext ELSE entries.ciphertext END,
        updated_at = CASE WHEN excluded.updated_at > entries.updated_at THEN excluded.updated_at ELSE entries.updated_at END,
        deleted = CASE WHEN excluded.updated_at > entries.updated_at THEN excluded.deleted ELSE entries.deleted END
    `);
    for (const e of entries) upsert.run({ ...e, deleted: e.deleted ? 1 : 0 });
  });
  tx();
  res.json({ ok: true, merged: entries.length });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`ZeroVault local running at http://127.0.0.1:${PORT}`);
});
