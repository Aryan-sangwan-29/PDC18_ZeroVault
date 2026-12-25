const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(path.join(__dirname, 'zerovault.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS vault_meta (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    kdf_salt TEXT NOT NULL,
    iterations INTEGER NOT NULL DEFAULT 210000,
    verifier_iv TEXT NOT NULL,
    verifier_ct TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS entries (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    username TEXT NOT NULL,
    url TEXT DEFAULT '',
    iv TEXT NOT NULL,
    ciphertext TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );
`);

module.exports = db;
