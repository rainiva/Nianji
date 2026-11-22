/** 在文件端口注入失败，数据库回滚仍由真实 SQLite 执行。 */
export class MemoryBackupStore {
  files = new Map(); pending = null; before = null; quarantined = null;
  failWritePending = false; failPromotePending = false; failWriteUserFile = false;
  async writeUserFile(uri, text) { if (this.failWriteUserFile) throw new Error('WRITE_USER'); this.files.set(uri, text); }
  async readUserFile(uri) { if (!this.files.has(uri)) throw new Error('MISSING_USER'); return this.files.get(uri); }
  async writePending(text) { if (this.failWritePending) throw new Error('WRITE_PENDING'); this.pending = text; }
  async readPending() { return this.pending; }
  async promotePending() { if (this.failPromotePending) throw new Error('PROMOTE_PENDING'); if (this.pending === null) throw new Error('MISSING_PENDING'); this.before = this.pending; this.pending = null; }
  async discardPending() { this.pending = null; }
  async quarantinePending() { if (this.pending === null) throw new Error('MISSING_PENDING'); this.quarantined = this.pending; this.pending = null; }
  async readBeforeRestore() { return this.before; }
}
