/** 平台边界：用户文件写错后可能不完整；暂存快照必须仍可恢复。 */
export interface Digest { sha256Hex(text: string): Promise<string>; }
/** 扩展只交付 incoming；应用发布与消费的路径互不重叠。 */
export interface SystemBackupFiles {
  readExport(): Promise<string | null>;
  writeExport(text: string): Promise<void>;
  readIncoming(): Promise<string | null>;
  removeIncoming(): Promise<void>;
  markIncomingFailed(): Promise<void>;
  readFailed(): Promise<string | null>;
  removeFailed(): Promise<void>;
}
export interface BackupStore {
  writeUserFile(uri: string, text: string): Promise<void>;
  readUserFile(uri: string): Promise<string>;
  writePending(text: string): Promise<void>;
  readPending(): Promise<string | null>;
  promotePending(): Promise<void>;
  discardPending(): Promise<void>;
  quarantinePending(): Promise<void>;
  readBeforeRestore(): Promise<string | null>;
}
