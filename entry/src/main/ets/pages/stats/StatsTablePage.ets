import { StatsDetailPage } from './StatsDetailPage';

export interface StatsTableParam {
  scriptureId: string;
}

@ComponentV2
export struct StatsTablePage {
  @Param stack: NavPathStack = new NavPathStack();
  build() {
    StatsDetailPage({ stack: this.stack, kind: 'TABLE' })
  }
}
