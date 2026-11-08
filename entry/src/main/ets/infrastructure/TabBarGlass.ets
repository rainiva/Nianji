/** Only the active tab page publishes; Index observes without owning scroll state. */
@ObservedV2
export class TabBarGlass {
  @Trace glass: boolean = false;
}

export const tabBarGlass: TabBarGlass = new TabBarGlass();
