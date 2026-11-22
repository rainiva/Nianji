import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { CHROME_MAX_FONT_SCALE } from '../../presentation/TextScale';
import { StatsView } from '../../application/StatsService';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { LatestRead } from '../../presentation/LatestRead';
import { statsTaskDetail, statsTableDetail } from '../../presentation/StatsDetails';
import { ChapterTable, StatsPageModel, statsPage, TaskSection } from '../../presentation/StatsSections';
import { LoadFailure } from '../form/FormParts';
import { Icon, ICON_BACK } from '../Icon';
import {
  FS_BODY, FS_SECTION, GUTTER, MIN_TOUCH, SPACE_L, SPACE_XS
} from '../Theme';
import { TaskEditParam } from '../task/TaskEditPage';
import { StatsArchivedLines, StatsChapterTable, StatsTaskSection } from './StatsDetailParts';

export type StatsDetailKind = 'TASK' | 'TABLE' | 'ARCHIVED';

interface StatsDetailParam {
  taskId?: string;
  scriptureId?: string;
}

/** 三种详情共用一次只读投影与刷新生命周期，不在导航参数里保存派生统计。 */
@ComponentV2
export struct StatsDetailPage {
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Require @Param kind: StatsDetailKind;
  @Local signals: AppSignals = appSignals;
  @Local targetId: string = '';
  @Local model: StatsPageModel | null = null;
  @Local failure: string | null = null;
  private reader: LatestRead<StatsView> = new LatestRead<StatsView>();

  @Computed
  get section(): TaskSection | null {
    return this.model === null ? null : statsTaskDetail(this.model, this.targetId);
  }

  @Computed
  get table(): ChapterTable | null {
    return this.model === null ? null : statsTableDetail(this.model, this.targetId);
  }

  @Computed
  get title(): string {
    if (this.kind === 'ARCHIVED') return '已归档';
    if (this.kind === 'TABLE') return this.table === null ? '各品次数' : this.table.title;
    return this.section === null ? '日课详情' : this.section.name;
  }

  @Monitor('signals.foregrounds', 'signals.dataVersion')
  onDataChanged(): void {
    this.reload();
  }

  private async reload(): Promise<void> {
    this.failure = null;
    try {
      const view = await this.reader.read(async (current: () => boolean): Promise<StatsView | null> => {
        const services = await appServices();
        return current() ? services.stats.overview() : null;
      });
      // 重读保留现有内容；旧读取的成功或失败都不能覆盖最新投影。
      if (view !== null) this.model = statsPage(view);
    } catch (error) {
      this.failure = errorMessage(error as Error, 'LOAD');
    }
  }

  private newGoal(): void {
    const param: TaskEditParam = { taskId: this.targetId, expandMore: true };
    this.stack.pushPathByName('task-edit', param, (info: PopInfo): void => { this.reload(); });
  }

  @Builder
  content(): void {
    if (this.model !== null) {
      if (this.kind === 'ARCHIVED' && this.model.archived.length === 0) {
        Text('没有已归档的日课').id('stats-detail-archived-empty').fontSize(FS_BODY)
          .fontColor($r('app.color.muted')).margin({ top: SPACE_L })
      } else if (this.kind === 'ARCHIVED') {
        StatsArchivedLines({ lines: this.model.archived })
      } else if (this.kind === 'TASK' && this.section !== null) {
        StatsTaskSection({ section: this.section, onNewGoal: (): void => this.newGoal() })
      } else if (this.kind === 'TABLE' && this.table !== null) {
        StatsChapterTable({ table: this.table, showTitle: false })
      } else {
        Text(this.kind === 'TABLE' ? '这部经典已不存在' : '这项日课已不存在').id('stats-detail-missing').fontSize(FS_BODY)
          .fontColor($r('app.color.muted')).margin({ top: SPACE_L })
      }
    }
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: SPACE_XS }) {
          Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_BACK }) }
            .flexShrink(0)
            .width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor(Color.Transparent).accessibilityText('返回')
            .onClick((): void => { this.stack.pop('back'); })
          Text(this.title).fontFamily(this.kind === 'TASK' && this.section !== null ? this.fonts.name : this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
            .maxFontScale(CHROME_MAX_FONT_SCALE).maxLines(1).minFontSize(FS_BODY).maxFontSize(FS_SECTION)
            .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
        }.width('100%').padding({ left: 0, right: 12, top: 4, bottom: 8 })
          .backgroundColor($r('app.color.paper'))
        Scroll() {
          Column() {
            if (this.failure !== null) {
              LoadFailure({ message: this.failure, onRetry: (): void => { this.reload(); } })
            }
            this.content()
          }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ left: GUTTER, right: GUTTER, bottom: 28 })
        }.id('stats-detail-scroll').width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onReady((context: NavDestinationContext): void => {
        const param: StatsDetailParam | undefined = context.pathInfo.param as StatsDetailParam | undefined;
        this.targetId = this.kind === 'TASK' ? (param?.taskId ?? '') : (param?.scriptureId ?? '');
      })
      .onShown((): void => { this.reload(); })
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
