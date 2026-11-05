/**
 * 读取时的行身份与版本。修改或删除已有记录时两者都要对上：删除后同一天重建的新行版本也从 1 开始，
 * 只比版本会把旧画面上的修改写到新行上。
 */
export interface RowVersion {
  id: string;
  revision: number;
}
