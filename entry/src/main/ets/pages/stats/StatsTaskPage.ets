import { StatsDetailPage } from './StatsDetailPage';

export interface StatsTaskParam {
  taskId: string;
}

@ComponentV2
export struct StatsTaskPage {
  @Param stack: NavPathStack = new NavPathStack();
  build() {
    StatsDetailPage({ stack: this.stack, kind: 'TASK' })
  }
}
