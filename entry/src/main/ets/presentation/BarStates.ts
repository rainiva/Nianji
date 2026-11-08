export interface BarStates {
  headerGlass: boolean;
  tabGlass: boolean;
}

/** Each bar follows content under its own edge; top overscroll keeps the header flat. */
export function barStates(offsetTop: number, atEnd: boolean): BarStates {
  return { headerGlass: offsetTop > 0, tabGlass: !atEnd };
}
