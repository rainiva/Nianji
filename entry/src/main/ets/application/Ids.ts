/** 生成稳定主键与数据集身份。 */
export interface IdGenerator {
  next(): string;
}
