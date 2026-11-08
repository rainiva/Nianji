import { StatsView } from '../../application/StatsService';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { LoadFailure } from '../form/FormParts';
import { LatestRead } from '../../presentation/LatestRead';
import {
  ChapterTable, StatsPageModel, statsPage, TaskSection
} from '../../presentation/StatsSections';
import { TextPart } from '../../presentation/TodayView';
import { Icon } from '../Icon';
import { PressFeedback } from '../PressFeedback';
import type { TaskEditParam } from '../task/TaskEditPage';
import { FONT_KAI, FS_BODY, FS_SECTION, FS_TITLE,
  FS_VALUE, GUTTER, MIN_TOUCH } from '../Theme';
import { LotusMark } from '../today/LotusMark';
import { StatsChapterTable, StatsTaskSection, StatsArchivedLines } from './StatsDetailParts';

const INFO: string = 'M3 12 A9 9 0 1 0 21 12 A9 9 0 1 0 3 12 M12 7 L12 7.5 M12 11 L12 17';
const circlePressFeedback: PressFeedback = new PressFeedback(MIN_TOUCH / 2);

/** 统计页只读服务投影；展开状态按业务 id 保留，不随前台或标签刷新重置。 */
@ComponentV2
export struct StatsPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Param active: boolean = false;
  @Local signals: AppSignals = appSignals;
  @Local model: StatsPageModel | null = null;
  @Local loadError: string | null = null;
  @Local showExplanation: boolean = false;
  @Local openCompletions: string[] = [];
  @Local openTables: string[] = [];
  private reader: LatestRead<StatsView> = new LatestRead<StatsView>();

  aboutToAppear(): void {
    this.reload();
  }

  @Monitor('active')
  onActive(): void {
    if (this.active) this.reload();
  }

  @Monitor('signals.foregrounds', 'signals.dataVersion')
  onForeground(): void {
    this.reload();
  }

  private async reload(): Promise<void> {
    this.loadError = null;
    try {
      const view = await this.reader.read(async (current: () => boolean): Promise<StatsView | null> => {
        const services = await appServices();
        return current() ? services.stats.overview() : null;
      });
      // LatestRead 同时挡住旧成功与旧错误；重读期间保留已有模型。
      if (view === null) return;
      this.model = statsPage(view);
    } catch (error) {
      this.loadError = errorMessage(error as Error, 'LOAD');
    }
  }

  private toggleCompletions(id: string): void {
    this.openCompletions = this.openCompletions.includes(id)
      ? this.openCompletions.filter((open: string): boolean => open !== id) : this.openCompletions.concat(id);
  }

  private toggleTable(id: string): void {
    this.openTables = this.openTables.includes(id)
      ? this.openTables.filter((open: string): boolean => open !== id) : this.openTables.concat(id);
  }

  private newGoal(taskId: string): void {
    const param: TaskEditParam = { taskId: taskId, expandMore: true };
    this.stack.pushPathByName('task-edit', param, (info: PopInfo): void => {
      this.reload();
    });
  }

  @Builder
  content(): void {
    if (this.model !== null) {
      Row() {
        Row() {
          ForEach(this.model.daysText, (part: TextPart): void => {
            Text(part.text).fontSize(FS_VALUE).fontColor($r('app.color.text'))
              .fontWeight(part.strong ? FontWeight.Bold : FontWeight.Normal)
          }, (part: TextPart, index: number): string => `${index}-${part.text}`)
        }.id('stats-days').accessibilityGroup(true).flexShrink(1)
        Button({ type: ButtonType.Circle }) {
          Icon({ path: INFO, iconSize: 18, color: $r('app.color.muted') })
        }.width(MIN_TOUCH).height(MIN_TOUCH).stateEffect(false).attributeModifier(circlePressFeedback)
          .accessibilityText('口径说明')
          .onClick((): void => { this.showExplanation = !this.showExplanation; })
          .bindPopup(this.showExplanation, { message: this.model.explanation,
            onStateChange: (event: PopupStateChangeParam): void => { this.showExplanation = event.isVisible; } })
      }.width('100%')
      if (this.model.empty) {
        Column({ space: 20 }) {
          LotusMark({ state: 'EMPTY', markSize: 72, label: '' }).accessibilityLevel('no')
          Text('记录几天后，这里会出现每项日课的累计、长期目标和通读部数。')
            .fontSize(FS_BODY).fontColor($r('app.color.muted')).textAlign(TextAlign.Center)
        }.id('stats-empty').width('100%').padding({ top: 80, bottom: 80, left: 24, right: 24 })
      } else {
        ForEach(this.model.sections, (section: TaskSection, index: number): void => {
          StatsTaskSection({ section: this.model!.sections[index],
            completionsOpen: this.openCompletions.includes(section.taskId), tablesOpen: this.openTables,
            onCompletions: (): void => this.toggleCompletions(section.taskId),
            onTable: (id: string): void => this.toggleTable(id),
            onNewGoal: (): void => this.newGoal(section.taskId) })
        }, (section: TaskSection): string => section.taskId)
        ForEach(this.model.tables, (table: ChapterTable, index: number): void => {
          StatsChapterTable({ table: this.model!.tables[index], expanded: this.openTables.includes(table.scriptureId),
            onToggle: (): void => this.toggleTable(table.scriptureId) })
        }, (table: ChapterTable): string => table.scriptureId)
        if (this.model.archived.length > 0) {
          Column({ space: 12 }) {
            Text('已归档').fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text'))
            StatsArchivedLines({ lines: this.model.archived })
          }.width('100%').alignItems(HorizontalAlign.Start).margin({ top: 18 }).padding({ top: 14 })
            .border({ width: { top: 1 }, color: $r('app.color.rule') })
        }
      }
    }
  }

  build() {
    Scroll() {
      Column() {
        Row() {
          Text('统计').fontFamily(FONT_KAI).fontSize(FS_TITLE).fontColor($r('app.color.text')).layoutWeight(1)
            .maxLines(1).minFontSize(FS_SECTION).maxFontSize(FS_TITLE)
            .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
        }.width('100%').padding({ top: 12, bottom: 12 })
        if (this.loadError !== null) {
          LoadFailure({ message: this.loadError, onRetry: (): void => { this.reload(); } })
        }
        this.content()
      }.width('100%').alignItems(HorizontalAlign.Start).padding({ left: GUTTER, right: GUTTER, bottom: 24 })
    }.width('100%').height('100%').scrollBar(BarState.Off).align(Alignment.Top).backgroundColor($r('app.color.paper'))
  }
}
