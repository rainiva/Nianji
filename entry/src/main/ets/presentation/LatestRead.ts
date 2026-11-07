/** 页面投影只接受最新一次读取；编号在连接服务前递增，旧错误也不能覆盖新视图。 */
export class LatestRead<T> {
  private request: number = 0;

  async read(load: (current: () => boolean) => Promise<T | null>): Promise<T | null> {
    const request = ++this.request;
    const current = (): boolean => request === this.request;
    try {
      const result = await load(current);
      return current() ? result : null;
    } catch (error) {
      if (!current()) return null;
      throw error;
    }
  }
}
