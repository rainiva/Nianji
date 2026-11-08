/** 平台边界：用户文件写错后可能不完整；暂存快照必须仍可恢复。 */
export interface Digest { sha256Hex(text: string): Promise<string>; }
export interface BackupStore {
  writeUserFile(uri: string, text: string): Promise<void>;
  readUserFile(uri: string): Promise<string>;
  writePending(text: string): Promise<void>;
  readPending(): Promise<string | null>;
  promotePending(): Promise<void>;
  discardPending(): Promise<void>;
  readBeforeRestore(): Promise<string | null>;
}
