import fs from 'node:fs';
import path from 'node:path';

/**
 * Tiny JSON-file store. In-memory object + atomic write (tmp file + rename).
 * Pass file=null for a purely in-memory store (used by tests).
 * Swap this class for Postgres/SQLite later; services only touch `store.data` and `store.save()`.
 */
export class Store {
  constructor(file = null) {
    this.file = file;
    this.data = { users: [], sessions: [], plans: [], assets: [], audit: [] };
    if (file && fs.existsSync(file)) {
      this.data = { ...this.data, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
    }
  }

  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
}
