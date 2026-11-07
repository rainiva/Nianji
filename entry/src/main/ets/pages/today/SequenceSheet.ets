import { window } from '@kit.ArkUI';
import type { DayTask } from '../../application/DayQueryService';
import type { SequencePreview } from '../../application/SequenceService';
import { RuleViolation } from '../../domain/DailyRecord';
import type { DayProjection } from '../../domain/Sequential';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage, retryable } from '../../presentation/Errors';
import { monthDay } from '../../presentation/Format';
import { deleteWarning, SaveAction } from '../../presentation/RecordPanel';
import {
  conflictLines, impactView, ImpactRow, ImpactView, parseChapters, previewFits, readingLines, ReadingLines,
  sequencePrefill, sequenceSaveAction, showsBookChange, stepChapters
} from '../../presentation/SequencePanel';
import { Icon, ICON_ALERT, ICON_CLOSE, ICON_PLUS } from '../Icon';
import {
  BUTTON_HEIGHT, FONT_KAI, FS_BODY, FS_INPUT, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH,
  RADIUS_FIELD, RADIUS_PILL, TOUCH_REGION, WIDE_BUTTON_HEIGHT
} from '../Theme';

type SheetView = 'EDIT' | 'CONFIRM_DELETE' | 'IMPACT' | 'STALE' | 'CONFLICT';
type Operation = 'SAVE' | 'DELETE' | 'CONFIRM' | 'REFRESH' | 'PREVIEW';

/** 顺序面板只展示服务的投影；输入预览可替换，影响确认只使用进入该视图时固定的快照。 */
@ComponentV2
export struct SequenceSheet {
  @Require @Param task: DayTask;
  @Require @Param date: string;
  @Require @Param today: string;
  @Require @Param titles: string[];
  @Require @Param scriptureTitle: string;
  @Require @Param session: number;
  @Event onDone: (saved: boolean, session: number, taskId: string) => void =
    (saved: boolean, session: number, taskId: string): void => {};
  @Local view: SheetView = 'EDIT';
  @Local quantityText: string = '';
  @Local preview: SequencePreview | null = null;
  @Local snapshot: SequencePreview | null = null;
  @Local conflicts: string[] = [];
  @Local busy: boolean = false;
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  @Local keyboardHeight: number = 0;
  private alive: boolean = true;
  private request: number = 0;
  private timer: number = -1;
  private lastOperation: Operation = 'PREVIEW';
  private appWindow: window.Window | null = null;
  private onKeyboard = (height: number): void => {
    this.keyboardHeight = this.getUIContext().px2vp(height);
  };

  aboutToAppear(): void {
    this.alive = true;
    window.getLastWindow(this.getUIContext().getHostContext() as Context).then((win: window.Window): void => {
      // 获取窗口也是异步的，关闭后不能再留下监听器。
      if (!this.alive) return;
      this.appWindow = win;
      win.on('keyboardHeightChange', this.onKeyboard);
    });
    this.quantityText = sequencePrefill(this.task);
    this.previewCurrent();
  }

  aboutToDisappear(): void {
    this.alive = false;
    this.invalidate();
    if (this.appWindow !== null) this.appWindow.off('keyboardHeightChange', this.onKeyboard);
  }

  private invalidate(): number {
    if (this.timer !== -1) clearTimeout(this.timer);
    this.timer = -1;
    this.preview = null;
    return ++this.request;
  }

  private current(request: number): boolean {
    return this.alive && request === this.request;
  }

  private close(): void {
    this.alive = false;
    this.invalidate();
    this.onDone(false, this.session, this.task.taskId);
  }

  private value(): number | null {
    return parseChapters(this.quantityText, this.task.actual !== null).value;
  }

  private saveAction(): SaveAction {
    return sequenceSaveAction(this.date, this.today, this.value(), this.task.unit, this.task.actual !== null);
  }

  private changeQuantity(text: string, debounce: boolean = true): void {
    if (this.busy || this.view !== 'EDIT') return;
    this.quantityText = text;
    this.failure = null;
    const request = this.invalidate();
    const value = this.value();
    if (value === null || value === 0) return;
    if (debounce) {
      this.timer = setTimeout((): void => {
        this.timer = -1;
        this.loadPreview(value, request);
      }, 300);
    } else this.loadPreview(value, request);
  }

  private step(delta: number): void {
    this.changeQuantity(String(stepChapters(this.value() ?? 0, delta)), false);
  }

  private previewCurrent(): void {
    const request = this.invalidate();
    const value = this.value();
    if (value !== null && value > 0) this.loadPreview(value, request);
  }

  private async loadPreview(value: number, request: number): Promise<void> {
    try {
      const services = await appServices();
      if (!this.current(request)) return;
      const preview = await services.sequences.previewDay(this.task.taskId, this.date, value);
      if (this.current(request)) this.preview = preview;
    } catch (error) {
      if (this.current(request)) {
        this.lastOperation = 'PREVIEW';
        await this.handleError(error as Error, request);
      }
    }
  }

  private async handleError(error: Error, request: number): Promise<void> {
    if (!this.current(request)) return;
    if (error instanceof RuleViolation && error.code === 'ANCHOR_CONFLICT') {
      this.view = 'CONFLICT';
      this.failure = null;
      this.conflicts = [];
      try {
        const services = await appServices();
        const day = await services.days.dayView(this.date);
        if (!this.current(request)) return;
        const task = day.tasks.find((item: DayTask): boolean => item.taskId === this.task.taskId);
        if (task !== undefined && task.sequence !== null) {
          this.conflicts = conflictLines(task.sequence.conflicts, this.titles, this.task.unit);
        }
      } catch (readError) {
        // 冲突已由服务确认；补读日期失败不能掩盖冲突，也不能据旧数据列日期。
        if (this.current(request)) this.conflicts = [];
      }
    } else if (error instanceof RuleViolation && error.code === 'STALE_PREVIEW') {
      this.view = 'STALE';
      this.failure = null;
    } else {
      this.failure = errorMessage(error, 'RECORD');
      this.canRetry = retryable(error);
    }
  }

  private async save(): Promise<void> {
    if (this.busy || this.view !== 'EDIT' || !this.saveAction().enabled) return;
    if (this.saveAction().danger) {
      this.invalidate();
      this.view = 'CONFIRM_DELETE';
    } else await this.run('SAVE');
  }

  private async remove(): Promise<void> {
    if (this.view === 'CONFIRM_DELETE') await this.run('DELETE');
  }

  private async confirmImpact(): Promise<void> {
    if (this.view === 'IMPACT') await this.run('CONFIRM');
  }

  private async refresh(): Promise<void> {
    if (this.view === 'STALE') await this.run('REFRESH');
  }

  private back(): void {
    if (this.busy) return;
    this.snapshot = null;
    this.failure = null;
    this.view = 'EDIT';
    this.previewCurrent();
  }

  private retry(): void {
    if (this.busy) return;
    if (this.lastOperation === 'PREVIEW') {
      this.failure = null;
      this.previewCurrent();
    } else this.run(this.lastOperation);
  }

  private async run(operation: Operation): Promise<void> {
    if (this.busy || !this.alive) return;
    const cached = this.preview;
    const request = this.invalidate();
    this.busy = true;
    this.failure = null;
    this.lastOperation = operation;
    try {
      const services = await appServices();
      if (!this.current(request)) return;
      let chosen = this.snapshot;
      if (operation !== 'CONFIRM') {
        const value = operation === 'DELETE' ? 0
          : (operation === 'REFRESH' && chosen !== null ? chosen.edit.quantity : this.value());
        if (value === null) return;
        chosen = operation === 'SAVE' && previewFits(cached, this.task.taskId, this.date, value)
          ? cached : await services.sequences.previewDay(this.task.taskId, this.date, value);
        if (!this.current(request) || chosen === null) return;
        this.preview = chosen;
        // 删除沿用计划规定：仅后续起始品变化才要求进入影响确认。
        if (chosen.impact.requiresReaffirmation || (value !== 0 && showsBookChange(chosen))) {
          this.snapshot = chosen;
          this.view = 'IMPACT';
          return;
        }
        if (operation === 'REFRESH') {
          this.snapshot = null;
          this.view = 'EDIT';
          return;
        }
      }
      if (chosen === null) return;
      // 即使直接保存过期，也保留该份预览供 STALE 展示与重新查看；不自动重试写入。
      this.snapshot = chosen;
      await services.sequences.confirmEdit(chosen, operation === 'CONFIRM' && chosen.impact.requiresReaffirmation);
      // 已发出的写入无法撤销，关闭后成功仍通知今日页重读；session 防止关闭后来打开的面板。
      this.onDone(true, this.session, this.task.taskId);
    } catch (error) {
      await this.handleError(error as Error, request);
    } finally {
      if (this.current(request)) this.busy = false;
    }
  }

  private reading(): ReadingLines | null {
    if (this.preview === null) return null;
    const day = this.preview.impact.after.days.find((item: DayProjection): boolean => item.date === this.date);
    return day === undefined ? null : readingLines(day, this.titles, this.titles.length, this.task.unit);
  }

  private impact(): ImpactView | null {
    return this.snapshot === null ? null : impactView(this.snapshot, this.scriptureTitle, this.titles, this.task.unit);
  }

  @Builder
  header(): void {
    Row() {
      Column() {
        Text(`${monthDay(this.date)} · ${this.date === this.today ? '今天' : '当天'}按顺序读了几${this.task.unit}`)
          .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        Text(this.scriptureTitle).fontFamily(FONT_KAI).fontSize(FS_SECTION)
          .fontColor($r('app.color.text')).margin({ top: 2, bottom: 14 })
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Button({ type: ButtonType.Circle }) {
        Icon({ path: ICON_CLOSE, color: $r('app.color.text') })
      }
      .id('record-close').width(MIN_TOUCH).height(MIN_TOUCH).margin({ top: -12, right: -12 })
      .backgroundColor(Color.Transparent).accessibilityText('关闭').onClick((): void => this.close())
    }.width('100%').alignItems(VerticalAlign.Top)
  }

  @Builder
  editor(): void {
    Row({ space: 18 }) {
      Button({ type: ButtonType.Circle }) {
        Icon({ path: 'M5 12 L19 12' })
      }.id('sequence-minus').width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor($r('app.color.paper'))
        .accessibilityText(`减一${this.task.unit}`).onClick((): void => this.step(-1))
      TextInput({ text: this.quantityText }).id('sequence-input').type(InputType.Number)
        .fontSize(FS_INPUT).fontWeight(FontWeight.Medium).textAlign(TextAlign.Center)
        .backgroundColor(Color.Transparent).layoutWeight(1).height(64)
        .accessibilityText(`当天${this.task.unit}数`)
        .onChange((text: string): void => this.changeQuantity(text))
      Button({ type: ButtonType.Circle }) {
        Icon({ path: ICON_PLUS })
      }.id('sequence-plus').width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor($r('app.color.paper'))
        .accessibilityText(`加一${this.task.unit}`).onClick((): void => this.step(1))
    }.width('100%').enabled(!this.busy && this.view === 'EDIT')
    Text('点数字可直接输入').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      .width('100%').textAlign(TextAlign.Center).margin({ top: 8, bottom: 16 })
    // FIT_CONTENT 面板底部固定；预览状态与品数变化都不能移动手指下的步进器。
    Column() {
      if (parseChapters(this.quantityText, this.task.actual !== null).error !== null) {
        Text(parseChapters(this.quantityText, this.task.actual !== null).error ?? '')
          .fontSize(FS_NOTE).fontColor($r('app.color.danger'))
      } else if (this.value() === 0) {
        Text('删除后这天不再有记录').fontSize(FS_BODY).fontColor($r('app.color.muted'))
      } else if (this.value() !== null) {
        if (this.reading() === null) {
          Text('正在推算…').fontSize(FS_BODY).fontColor($r('app.color.muted'))
        } else {
          Text('按顺序推定的品目').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          Scroll() {
            Column() {
              ForEach(this.reading()?.chapters ?? [], (text: string): void => {
                Text(text).fontFamily(FONT_KAI).fontSize(FS_VALUE).fontColor($r('app.color.text'))
                  .lineHeight(24).width('100%').padding({ top: 8, bottom: 8 })
                  .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
              }, (text: string, index: number): string => `${index}:${text}`)
            }.width('100%').alignItems(HorizontalAlign.Start)
          }.width('100%').height(120).scrollBar(BarState.Off).align(Alignment.Top)
          if (this.reading()?.more !== null) {
            Text(this.reading()?.more ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          }
        }
      }
    }.width('100%').height(170).alignItems(HorizontalAlign.Start)
    // 推算中也保留结果行；读完一部的提示出现或消失时，下次起点与保存按钮不跳动。
    Column() {
      Text(this.reading()?.after ?? '').fontSize(FS_BODY).fontColor($r('app.color.text')).height(24)
      Text(this.reading()?.finished ?? '').fontSize(FS_BODY).fontColor($r('app.color.gold_text'))
        .height(24).margin({ top: 6 })
      Text(this.reading()?.next ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        .height(18).margin({ top: 6 })
    }.width('100%').height(90).alignItems(HorizontalAlign.Start).padding({ top: 12 })
    Button(this.busy ? '正在保存…' : this.saveAction().label).id('sequence-save')
      .width('100%').height(WIDE_BUTTON_HEIGHT).margin({ top: 16 }).borderRadius(RADIUS_PILL)
      .fontSize(FS_VALUE).fontWeight(FontWeight.Medium)
      .fontColor(this.saveAction().danger ? $r('app.color.danger') : $r('app.color.on_ink'))
      .backgroundColor(this.saveAction().danger ? Color.Transparent : $r('app.color.ink'))
      .border({ width: this.saveAction().danger ? 1.2 : 0, color: $r('app.color.danger'), radius: RADIUS_PILL })
      .enabled(this.saveAction().enabled && !this.busy && this.view === 'EDIT')
      .onClick((): void => { this.save(); })
    if (this.view === 'CONFIRM_DELETE') {
      Row({ space: 10 }) {
        Text(deleteWarning(this.date, this.today, this.task.actual ?? 0, this.task.unit))
          .fontSize(FS_BODY).fontColor($r('app.color.text')).layoutWeight(1)
        Button('取消').id('record-delete-cancel').height(BUTTON_HEIGHT).padding({ left: 8, right: 8 })
          .fontSize(FS_BODY).fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
          .responseRegion(TOUCH_REGION).enabled(!this.busy).onClick((): void => this.back())
        Button('删除').id('record-delete-confirm').type(ButtonType.Capsule).height(BUTTON_HEIGHT)
          .padding({ left: 14, right: 14 }).fontSize(FS_BODY).fontColor($r('app.color.danger'))
          .backgroundColor(Color.Transparent).border({ width: 1, color: $r('app.color.danger'), radius: RADIUS_PILL })
          .responseRegion(TOUCH_REGION).enabled(!this.busy).onClick((): void => { this.remove(); })
      }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 }).margin({ top: 12 })
        .borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice'))
    }
  }

  @Builder
  impactContent(): void {
    if (this.view === 'STALE') {
      Row({ space: 10 }) {
        Text('这条记录刚在别处更新过，请重新查看影响').fontSize(FS_BODY)
          .fontColor($r('app.color.text')).layoutWeight(1)
        Button('重新查看').id('impact-refresh').height(MIN_TOUCH).fontSize(FS_BODY)
          .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent).enabled(!this.busy)
          .onClick((): void => { this.refresh(); })
      }.padding(14).borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice')).margin({ bottom: 14 })
    }
    if (this.impact() !== null) {
      Column({ space: 12 }) {
        Text(this.impact()?.heading ?? '').fontSize(FS_BODY).fontColor($r('app.color.text'))
        if (this.impact()?.count !== null) {
          Text(this.impact()?.count ?? '').fontSize(FS_BODY).fontColor($r('app.color.text'))
        }
        Row({ space: 8 }) {
          Text('日期').width(72).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          Text(`${this.task.unit}数`).width(36).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          Text(`起始${this.task.unit}`).layoutWeight(1).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          Text('完成').layoutWeight(1).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }.width('100%')
        ForEach(this.impact()?.rows ?? [], (row: ImpactRow): void => {
          Row({ space: 8 }) {
            Column({ space: 2 }) {
              Text(row.date).fontSize(FS_BODY).fontColor($r('app.color.text'))
              if (row.edited) { Text('所改').fontSize(FS_NOTE).fontColor($r('app.color.ink')) }
            }.width(72).alignItems(HorizontalAlign.Start)
            Text(row.quantity).width(36).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(row.start).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(row.books).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.text'))
          }.width('100%').alignItems(VerticalAlign.Top)
            .padding({ bottom: 10 }).border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        }, (row: ImpactRow): string => `${row.date}:${row.start}:${row.books}:${row.quantity}`)
        Text(this.impact()?.books ?? '').fontSize(FS_BODY).fontColor($r('app.color.text'))
        ForEach(this.impact()?.completions ?? [], (text: string): void => {
          Text(text).fontSize(FS_BODY).fontColor($r('app.color.text'))
        }, (text: string): string => text)
        Text(this.impact()?.progress ?? '').fontSize(FS_BODY).fontColor($r('app.color.text'))
        if (this.impact()?.needsReaffirmation) {
          Text('只有这些日子确实是按新的顺序读的，才确认。如果并非按顺序读，请返回修改。')
            .fontSize(FS_BODY).fontColor($r('app.color.text'))
        }
      }.width('100%').alignItems(HorizontalAlign.Start).opacity(this.view === 'STALE' ? 0.45 : 1)
      Row({ space: 12 }) {
        Button(this.impact()?.needsReaffirmation ? '确认调整记录' : '保存').id('impact-confirm')
          .layoutWeight(1).height(WIDE_BUTTON_HEIGHT).fontSize(FS_BODY).fontColor($r('app.color.ink'))
          .backgroundColor(Color.Transparent).borderRadius(RADIUS_PILL)
          .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_PILL })
          .enabled(!this.busy && this.view === 'IMPACT').onClick((): void => { this.confirmImpact(); })
        Button('返回修改').id('impact-back').layoutWeight(1).height(WIDE_BUTTON_HEIGHT).fontSize(FS_BODY)
          .fontColor($r('app.color.on_ink')).backgroundColor($r('app.color.ink')).borderRadius(RADIUS_PILL)
          .enabled(!this.busy).onClick((): void => this.back())
      }.width('100%').margin({ top: 18 })
    }
  }

  @Builder
  failureRow(): void {
    if (this.failure !== null) {
      Row({ space: 10 }) {
        Icon({ path: ICON_ALERT, iconSize: 20, color: $r('app.color.text') })
        Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.text')).layoutWeight(1)
        if (this.canRetry) {
          Button('重试').id('record-retry').height(BUTTON_HEIGHT).padding({ left: 8, right: 8 })
            .fontSize(FS_BODY).fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
            .responseRegion(TOUCH_REGION).enabled(!this.busy).onClick((): void => this.retry())
        }
      }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 }).margin({ top: 14 })
        .borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice'))
    }
  }

  build() {
    Scroll() {
      Column() {
        this.header()
        if (this.view === 'CONFLICT') {
          Text('这部经的顺序记录前后对不上，暂时不能修改').fontFamily(FONT_KAI)
            .fontSize(FS_SECTION).fontColor($r('app.color.text')).margin({ bottom: 12 })
          Text('其他日课照常记录，已有记录都没有改动。').fontSize(FS_BODY).fontColor($r('app.color.text'))
          ForEach(this.conflicts, (text: string): void => {
            Text(text).fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ top: 12 })
          }, (text: string): string => text)
        } else if (this.view === 'IMPACT' || this.view === 'STALE') {
          this.impactContent()
        } else {
          this.editor()
        }
        this.failureRow()
      }.width('100%').alignItems(HorizontalAlign.Start)
        .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: this.keyboardHeight > 0 ? this.keyboardHeight + 16 : 28 })
    }.width('100%').scrollBar(BarState.Off).align(Alignment.Top)
  }
}
