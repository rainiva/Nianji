import { StatsDetailPage } from './StatsDetailPage';

@ComponentV2
export struct StatsArchivedPage {
  @Param stack: NavPathStack = new NavPathStack();
  build() {
    StatsDetailPage({ stack: this.stack, kind: 'ARCHIVED' })
  }
}
