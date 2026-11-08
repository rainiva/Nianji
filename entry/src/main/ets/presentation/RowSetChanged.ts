/** 首次加载不播放行增减过渡；只比较稳定日课标识，不把排序视为增减。 */
export function rowSetChanged(oldIds: string[], newIds: string[]): boolean {
  if (oldIds.length === 0) return false;
  const oldSet = new Set<string>(oldIds);
  const newSet = new Set<string>(newIds);
  if (oldSet.size !== newSet.size) return true;
  return oldIds.some((id: string): boolean => !newSet.has(id));
}
