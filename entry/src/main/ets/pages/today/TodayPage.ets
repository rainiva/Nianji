import type { DayTask, DayView } from '../../application/DayQueryService';
import type { RecordTarget } from '../../application/DailyRecordService';
import type { ChapterRecord } from '../../application/ScriptureRepository';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { motionReduced, saveVibration } from '../../infrastructure/Feedback';
import { clockReading } from '../../infrastructure/SystemClock';
import { errorMessage } from '../../presentation/Errors';
import { targetRecord, taskRow, TaskRowModel, TextPart, todayHeader, TodayHeader } from '../../presentation/TodayView';
import { Icon, ICON_PLUS } from '../Icon';
import {
  FONT_KAI, FS_BODY, FS_NOTE, FS_SECTION, FS_TITLE, FS_VALUE, GUTTER, MIN_TOUCH, RADIUS_FIELD, RADIUS_PILL, WIDE_BUTTON_HEIGHT
} from '../Theme';
import { LotusMark } from './LotusMark';
import { RecordSheet } from './RecordSheet';
import { SequenceSheet } from './SequenceSheet';
import { TaskRow } from './TaskRow';

/**
 * 今日页：页头（标题、日期、日界提示，右上角“＋”）、概览与莲花、记数台账。
 * 保存成功后重读当天视图，刚保存的那一行的记数圈依次填实并轻微震动。
 * 记录面板打开时固定日课与日期（sheetDate）；回到前台跨过日界时面板仍写原来那天，按钮随 today 写出日期。
 */
@ComponentV2
export struct TodayPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Param createRoute: string = '';
  @Local signals: AppSignals = appSignals;
  @Local view: DayView | null = null;
  @Local header: TodayHeader | null = null;
  @Local rows: TaskRowModel[] = [];
  @Local loadError: string | null = null;
  @Local busy: boolean = false;
  @Local animateTaskId: string = '';
  @Local menuShown: boolean = false;
  @Local sheetShown: boolean = false;
  @Local sheetTask: DayTask | null = null;
  @Local sheetDate: string = '';
  @Local sheetTotal: number = 0;
  @Local sheetTitles: string[] = [];
  @Local sheetScriptureTitle: string = '';
  @Local sheetSession: number = 0; // 每打开一次面板加 1；迟到的保存结果据此认出不是当前面板

  aboutToAppear(): void {
    this.reload();
  }

  @Monitor('signals.foregrounds')
  onForeground(): void {
    this.reload();
  }

  private async reload(): Promise<void> {
    try {
      const services = await appServices();
      const view = await services.days.dayView(await services.settings.today());
      this.view = view;
      this.header = todayHeader(view, clockReading());
      this.rows = view.tasks.map((task: DayTask): TaskRowModel => taskRow(task));
      this.loadError = null;
    } catch (error) {
      this.loadError = errorMessage(error as Error, 'LOAD');
    }
  }

  private toast(message: string): void {
    this.getUIContext().getPromptAction().showToast({ message: message });
  }

  private async saved(taskId: string): Promise<void> {
    this.animateTaskId = motionReduced() ? '' : taskId;
    saveVibration();
    await this.reload();
  }

  private async recordTarget(task: DayTask, date: string): Promise<void> {
    this.busy = true;
    try {
      const services = await appServices();
      const target: RecordTarget = { taskId: task.taskId, date: date, expected: task.version };
      const record = targetRecord(task);
      if (record.mode === 'SUBTASK') await services.records.replaceDailySubtasks(target, record.values);
      else await services.records.setDailyQuantity(target, record.quantity);
      await this.saved(task.taskId);
    } catch (error) {
      this.toast(errorMessage(error as Error, 'RECORD'));
    } finally {
      this.busy = false;
    }
  }

  private async openSheet(task: DayTask, date: string): Promise<void> {
    this.busy = true;
    try {
      const services = await appServices();
      if (task.kind === 'SEQUENTIAL') {
        const scripture = await services.scriptures.getScripture(task.scriptureId as string);
        this.sheetTitles = scripture.scripture.chapters.map((chapter: ChapterRecord): string => chapter.title);
        this.sheetScriptureTitle = scripture.scripture.title;
      } else this.sheetTotal = await services.stats.savedTotal(task.taskId);
      this.sheetTask = task;
      this.sheetDate = date;
      this.sheetSession++;
      this.sheetShown = true;
    } catch (error) {
      this.toast(errorMessage(error as Error, 'LOAD'));
    } finally {
      this.busy = false;
    }
  }

  // 一直停在前台跨过日界时，页面上仍是前一天：发起新记录或打开面板前核对当前修习日，
  // 变了就换到新的一天并提示，不把新记录写进前一天。已打开的面板不受影响（它记的是打开时那天）。
  private async stillToday(view: DayView): Promise<boolean> {
    const services = await appServices();
    if (await services.settings.today() === view.date) return true;
    await this.reload();
    this.toast('已到新的一天，今日页已更新，请再点一次');
    return false;
  }

  private async primary(index: number): Promise<void> {
    const view = this.view;
    if (view === null || this.busy) return;
    const task = view.tasks[index];
    const action = this.rows[index].primaryAction;
    if (!(await this.stillToday(view))) return;
    if (action === 'RECORD_TARGET') await this.recordTarget(task, view.date);
    else await this.openSheet(task, view.date);
  }

  private async open(index: number): Promise<void> {
    const view = this.view;
    if (view === null || this.busy) return;
    const task = view.tasks[index];
    if (!(await this.stillToday(view))) return;
    await this.openSheet(task, view.date);
  }

  // 保存进行中用户可能关掉面板、又打开另一项；迟到的结果只重读页面，不关掉后来打开的面板。
  private sheetDone(saved: boolean, session: number, taskId: string): void {
    if (session === this.sheetSession) this.sheetShown = false;
    if (saved) this.saved(taskId);
  }

  private createTask(): void {
    this.menuShown = false;
    // 第二个参数是传给目的页的参数（类型 Object），新建页不需要，传空字符串。
    this.stack.pushPathByName(this.createRoute, '', (info: PopInfo): void => {
      this.reload();
    });
  }

  // 菜单只导航到统一的新建入口。
  @Builder
  addMenu(): void {
    Column() {
      Column({ space: 2 }) {
        Text('新建日课').fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
        Text('普通日课、顺序通读或固定品').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
      .constraintSize({ minHeight: 56 })
      .padding({ left: 16, right: 16, top: 8, bottom: 8 })
      .alignItems(HorizontalAlign.Start)
      .justifyContent(FlexAlign.Center)
      .onClick((): void => this.createTask())
    }
    .padding({ top: 6, bottom: 6 })
  }

  @Builder
  sheetContent(): void {
    if (this.sheetTask !== null && this.view !== null) {
      if (this.sheetTask.kind === 'SEQUENTIAL') {
        SequenceSheet({
          task: this.sheetTask,
          date: this.sheetDate,
          today: this.view.date,
          titles: this.sheetTitles,
          scriptureTitle: this.sheetScriptureTitle,
          session: this.sheetSession,
          onDone: (saved: boolean, session: number, taskId: string): void => this.sheetDone(saved, session, taskId),
        })
      } else {
        RecordSheet({
          task: this.sheetTask,
          date: this.sheetDate,
          today: this.view.date,
          savedTotal: this.sheetTotal,
          session: this.sheetSession,
          onDone: (saved: boolean, session: number, taskId: string): void => this.sheetDone(saved, session, taskId),
        })
      }
    }
  }

  @Builder
  pageHead(): void {
    Row() {
      Column({ space: 2 }) {
        Text(this.header === null ? '今日日课' : this.header.title)
          .fontFamily(FONT_KAI).fontSize(FS_TITLE).fontColor($r('app.color.text'))
        if (this.header !== null) {
          Text(this.header.dateText).fontSize(FS_BODY).fontColor($r('app.color.muted'))
          if (this.header.hint !== null) {
            Text(this.header.hint).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          }
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      // 设置齿轮随设置页在 C5 加入，放在“＋”右侧。
      Button({ type: ButtonType.Circle }) {
        Icon({ path: ICON_PLUS })
      }
      .id('today-add')
      .width(MIN_TOUCH)
      .height(MIN_TOUCH)
      .margin({ top: -6, right: -12 })
      .backgroundColor(Color.Transparent)
      .accessibilityText('新建')
      .onClick((): void => {
        this.menuShown = true;
      })
      .bindMenu(this.menuShown, this.addMenu(), {
        backgroundColor: $r('app.color.surface'),
        backgroundBlurStyle: BlurStyle.NONE,
        onDisappear: (): void => {
          this.menuShown = false;
        },
      })
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 12 })
  }

  @Builder
  emptyToday(): void {
    Column() {
      LotusMark({ state: 'EMPTY', label: '还没有日课', markSize: 64 })
      Text('从一项日课开始')
        .fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text'))
        .margin({ top: 20, bottom: 12 })
      Text('把每天要做的功课建成日课，比如念佛三千声、大悲咒七遍。做完回来记下实际数量，念迹替你累计。')
        .fontSize(FS_VALUE).lineHeight(FS_VALUE * 1.7).fontColor($r('app.color.text'))
        .margin({ bottom: 28 })
      Button('新建日课')
        .id('today-create-first')
        .width('100%')
        .height(WIDE_BUTTON_HEIGHT)
        .borderRadius(RADIUS_PILL)
        .fontSize(FS_VALUE)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.on_ink'))
        .backgroundColor($r('app.color.ink'))
        .onClick((): void => this.createTask())
    }
    .alignItems(HorizontalAlign.Start)
    .padding({ left: 28, right: 28, top: 72 })
  }

  build() {
    Column() {
      this.pageHead()
      if (this.header !== null && this.header.lotus !== null && this.header.summaryLine !== null) {
        Row({ space: 10 }) {
          LotusMark({ state: this.header.lotus, label: this.header.lotusLabel ?? '' })
          Row() {
            ForEach(this.header.summaryParts, (part: TextPart): void => {
              Text(part.text)
                .fontSize(FS_BODY)
                .fontColor($r('app.color.text'))
                .fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
            }, (part: TextPart, index: number): string => `${index}-${part.text}`)
          }
          .accessibilityGroup(true)
          .accessibilityText(this.header.summaryLine)
        }
        .width('100%')
        .padding({ left: GUTTER, right: GUTTER, bottom: 14 })
      }
      // 页头与概览固定，只让台账及其空态、错误提示占用剩余空间滚动。
      Scroll() {
        Column() {
          if (this.loadError !== null) {
            Column({ space: 8 }) {
              Text(this.loadError).fontSize(FS_BODY).fontColor($r('app.color.danger'))
              Button('重试')
                .height(MIN_TOUCH)
                .fontColor($r('app.color.ink'))
                .backgroundColor(Color.Transparent)
                .onClick((): void => {
                  this.reload();
                })
            }
            .alignItems(HorizontalAlign.Start)
            .padding({ left: GUTTER, right: GUTTER })
          } else if (this.view !== null && this.view.tasks.length === 0) {
            this.emptyToday()
          } else {
            Column() {
              ForEach(this.rows, (row: TaskRowModel, index: number): void => {
                TaskRow({
                  row: this.rows[index],
                  rowId: `today-row-${index}`,
                  animate: this.rows[index].taskId === this.animateTaskId,
                  busy: this.busy,
                  onPrimary: (): void => {
                    this.primary(index);
                  },
                  onOpen: (): void => {
                    this.open(index);
                  },
                })
              }, (row: TaskRowModel): string => row.taskId)
            }
            .margin({ left: GUTTER, right: GUTTER })
            .border({ width: { top: 1 }, color: $r('app.color.rule') })
          }
        }
        .width('100%')
        .padding({ bottom: 24 })
      }
      .width('100%')
      .layoutWeight(1)
      .scrollBar(BarState.Off)
      .align(Alignment.Top)
    }
    .width('100%')
    .height('100%')
    .expandSafeArea([SafeAreaType.KEYBOARD])
    .backgroundColor($r('app.color.paper'))
    .bindSheet(this.sheetShown, this.sheetContent(), {
      height: SheetSize.FIT_CONTENT,
      dragBar: true,
      showClose: false,
      // 系统避让只抬到输入框露出为止，保存按钮仍被挡；两种面板各自按键盘高度留白。
      keyboardAvoidMode: SheetKeyboardAvoidMode.NONE,
      backgroundColor: $r('app.color.surface'),
      maskColor: $r('app.color.scrim'),
      onDisappear: (): void => {
        this.sheetShown = false;
        this.sheetTask = null;
      },
    })
  }
}
