import { LengthMetrics } from '@kit.ArkUI';
import { EVERY_DAY_SCHEDULE, type ScheduleSpec } from '../../domain/Schedule';
import { safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import type { TaskRecord } from '../../application/TaskRepository';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { localDate } from '../../presentation/Format';
import {
  buildNewTask, buildSequenceTask, buildFixedTask, DEFAULT_COUNT_UNIT, FIXED_DEFAULTS, FieldError, kindHint, SequenceForm,
  TaskField, taskErrorField
} from '../../presentation/TaskForm';
import { CountTaskFields, CountFieldsForm, CountFormRow } from './CountTaskFields';
import { SequenceTaskFields } from './SequenceTaskFields';
import { FixedTaskFields } from './FixedTaskFields';
import { ScheduleSheet } from './ScheduleSheet';
import { SAVE_BAR_FLAT, SAVE_BAR_RAISED, SegmentSwitch } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import type { ScripturePickParam, ScripturePickResult } from '../scripture/ScripturePickPage';
import {
  FS_BODY, FS_META, FS_NOTE, FS_VALUE, GUTTER, RADIUS_PILL, RADIUS_SHEET, SPACE_L, SPACE_M, SPACE_S,
  WIDE_BUTTON_HEIGHT
} from '../Theme';
import { appearEffect, expandAnimation, expandEffect } from '../Motion';

type CreateKind = 'COUNT' | 'SEQUENTIAL' | 'FIXED';

/** id 保持删除中间行后其余输入框的身份。字段修改统一由页面接收事件。 */
@ObservedV2
class FormRow implements CountFormRow {
  key: string | null = null;
  readonly id: number;
  @Trace name: string = '';
  @Trace target: string = '';
  constructor(id: number) { this.id = id; }
}

@ObservedV2
class CountState implements CountFieldsForm {
  @Trace name: string = '';
  @Trace unit: string = '';
  @Trace dailyTarget: string = '';
  @Trace longGoal: string = '';
  @Trace baseline: string = '';
  @Trace activeFrom: string = '';
  @Trace subtasks: FormRow[] = [];
  @Trace schedule: ScheduleSpec = EVERY_DAY_SCHEDULE;
  @Trace customUnit: boolean = false;
  @Trace more: boolean = false;

  set(field: TaskField, value: string): void {
    if (field === 'name') this.name = value;
    else if (field === 'unit') this.unit = value;
    else if (field === 'dailyTarget') this.dailyTarget = value;
    else if (field === 'longGoal') this.longGoal = value;
    else if (field === 'baseline') this.baseline = value;
    else if (field === 'activeFrom') this.activeFrom = value;
  }
}

@ObservedV2
class SequenceState implements SequenceForm {
  @Trace name: string = '';
  @Trace scriptureId: string | null = null;
  @Trace chapterCount: number = 0;
  @Trace segmentUnit: string = '品';
  @Trace dailyTarget: string = '';
  @Trace longGoal: string = '';
  @Trace baselineBooks: string = '';
  @Trace baselineProgress: string = '';
  @Trace activeFrom: string = '';
  @Trace schedule: ScheduleSpec = EVERY_DAY_SCHEDULE;
  @Trace more: boolean = false;

  set(field: string, value: string): void {
    if (field === 'name') this.name = value;
    else if (field === 'dailyTarget') this.dailyTarget = value;
    else if (field === 'longGoal') this.longGoal = value;
    else if (field === 'baselineBooks') this.baselineBooks = value;
    else if (field === 'baselineProgress') this.baselineProgress = value;
  }
}

/** 三份状态由页面持有；条件分支销毁字段组件时仍保留输入。 */
@ComponentV2
export struct TaskCreatePage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local kind: CreateKind = 'COUNT';
  @Local count: CountState = new CountState();
  @Local sequence: SequenceState = new SequenceState();
  @Local fixed: CountState = new CountState();
  @Local sequencePick: ScripturePickResult | null = null;
  @Local fixedPick: ScripturePickResult | null = null;
  @Local today: string = '';
  @Local names: string[] = [];
  @Local errors: FieldError[] = [];
  @Local failure: string | null = null;
  @Local busy: boolean = false;
  // 表单内容是否还压在保存栏下：决定保存栏是否浮起投影；顶部滚动时开启渐进柔雾。
  @Local barRaised: boolean = false;
  @Local scheduleShown: boolean = false;
  @Local headerHeight: number = 60 + safeAreaSignal.top;
  @Local topFog: boolean = false;
  private formScroller: Scroller = new Scroller();

  private updateScrollChrome(): void {
    this.barRaised = !this.formScroller.isAtEnd();
    const offset = this.formScroller.currentOffset();
    if (offset === undefined) return;
    const next = offset.yOffset > 2;
    if (next !== this.topFog) this.topFog = next;
  }
  private nextRowId: number = 0;
  private sequenceAutoName: string = '';
  private fixedAutoName: string = '';

  aboutToAppear(): void {
    this.headerHeight = 60 + safeAreaSignal.top;
    this.count.unit = DEFAULT_COUNT_UNIT;
    this.fixed.unit = FIXED_DEFAULTS.unit;
    this.fixed.dailyTarget = FIXED_DEFAULTS.dailyTarget;
    this.load();
  }

  private async load(): Promise<void> {
    try {
      const services = await appServices();
      this.today = await services.settings.today();
      this.count.activeFrom = this.today;
      this.sequence.activeFrom = this.today;
      this.fixed.activeFrom = this.today;
      this.names = (await services.tasks.listTasks()).map((task: TaskRecord): string => task.definition.name);
    } catch (error) {
      this.failure = errorMessage(error as Error, 'LOAD');
    }
  }

  private pickScripture(chapter: boolean): void {
    const param: ScripturePickParam = { mode: chapter ? 'CHAPTER' : 'SCRIPTURE' };
    this.stack.pushPathByName('scripture-pick', param, (info: PopInfo): void => {
      if (info.result === undefined || info.result === null) return;
      const selected = info.result as ScripturePickResult;
      // 只替换空名或上次的自动名，保留用户手工起的名称。
      if (chapter) {
        this.fixedPick = selected;
        if (this.fixed.name.trim() === '' || this.fixed.name === this.fixedAutoName) {
          this.fixed.name = selected.chapterTitle ?? '';
        }
        this.fixedAutoName = selected.chapterTitle ?? '';
      } else {
        this.sequencePick = selected;
        this.sequence.scriptureId = selected.scriptureId;
        this.sequence.chapterCount = selected.chapterCount;
        this.sequence.segmentUnit = selected.segmentUnit;
        if (this.sequence.name.trim() === '' || this.sequence.name === this.sequenceAutoName) {
          this.sequence.name = selected.title;
        }
        this.sequenceAutoName = selected.title;
      }
    });
  }

  private pickStartDate(): void {
    const form = this.kind === 'SEQUENTIAL' ? this.sequence : (this.kind === 'FIXED' ? this.fixed : this.count);
    const parts = form.activeFrom.split('-').map((part: string): number => Number(part));
    const todayParts = this.today.split('-').map((part: string): number => Number(part));
    this.getUIContext().showDatePickerDialog({
      start: new Date(2000, 0, 1), end: new Date(todayParts[0], todayParts[1] - 1, todayParts[2]),
      selected: new Date(parts[0], parts[1] - 1, parts[2]),
      onDateAccept: (value: Date): void => {
        form.activeFrom = localDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
      },
    });
  }

  private revealErrors(): void {
    if (this.errors.some((error: FieldError): boolean =>
      error.field === 'subtasks' || error.field === 'longGoal' || error.field === 'baseline' || error.field === 'activeFrom')) {
      if (this.kind === 'SEQUENTIAL') this.sequence.more = true;
      else if (this.kind === 'FIXED') this.fixed.more = true;
      else this.count.more = true;
    }
  }

  private async save(): Promise<void> {
    if (this.busy) return;
    const result = this.kind === 'SEQUENTIAL' ? buildSequenceTask(this.sequence) :
      (this.kind === 'FIXED' ? buildFixedTask(this.fixed, this.fixedPick === null ? null : this.fixedPick.scriptureId,
        this.fixedPick === null ? null : this.fixedPick.chapterId) : buildNewTask(this.count));
    this.errors = result.errors;
    this.failure = null;
    if (result.task === null) { this.revealErrors(); return; }
    this.busy = true;
    try {
      const services = await appServices();
      await services.tasks.createTask(result.task);
      this.stack.pop('created');
    } catch (error) {
      const field = taskErrorField(error as Error, result.task.goal.subtasks.length > 0);
      const message = errorMessage(error as Error, 'TASK');
      if (field === null) this.failure = message;
      else {
        const fieldError: FieldError = { field: field, message: message };
        this.errors = [fieldError];
        this.revealErrors();
      }
    } finally { this.busy = false; }
  }

  private currentSchedule(): ScheduleSpec {
    if (this.kind === 'SEQUENTIAL') return this.sequence.schedule;
    if (this.kind === 'FIXED') return this.fixed.schedule;
    return this.count.schedule;
  }

  private setCurrentSchedule(spec: ScheduleSpec): void {
    if (this.kind === 'SEQUENTIAL') this.sequence.schedule = spec;
    else if (this.kind === 'FIXED') this.fixed.schedule = spec;
    else this.count.schedule = spec;
  }

  @Builder
  scheduleSheetContent(): void {
    ScheduleSheet({
      initial: this.currentSchedule(),
      onConfirm: (spec: ScheduleSpec): void => {
        this.setCurrentSchedule(spec);
        this.scheduleShown = false;
      },
      onCancel: (): void => { this.scheduleShown = false; },
    })
  }

  @Builder
  kindHintLine(): void {
    Text(kindHint(this.kind) ?? '').id('task-kind-hint').fontSize(FS_META).fontColor($r('app.color.muted'))
      .width('100%').margin({ bottom: SPACE_L }).transition(expandEffect())
  }

  build() {
    NavDestination() {
      Column() {
        Stack({ alignContent: Alignment.Top }) {
          Scroll(this.formScroller) {
            Column() {
              Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
              SegmentSwitch({
                options: [
                  { label: '普通日课', value: 'COUNT', id: 'task-kind-count' },
                  { label: '顺序通读', value: 'SEQUENTIAL', id: 'task-kind-sequence' },
                  { label: '固定品', value: 'FIXED', id: 'task-kind-fixed' }
                ],
                selected: this.kind, canSelect: !this.busy,
                onSelect: (value: string): void => {
                  this.getUIContext().animateTo(expandAnimation(), (): void => {
                    this.kind = value as CreateKind; this.errors = []; this.failure = null;
                  });
                }
              }).margin({ bottom: kindHint(this.kind) === null ? SPACE_L : SPACE_S })
              // 顺序通读与固定品的一行说明，分两个分支：换类型时随下方表单在同一个动画里淡出旧的、淡入新的。
              if (this.kind === 'SEQUENTIAL') {
                this.kindHintLine()
              } else if (this.kind === 'FIXED') {
                this.kindHintLine()
              }
              if (this.kind === 'COUNT') {
                Column() {
                CountTaskFields({ form: this.count, today: this.today, names: this.names, errors: this.errors,
                  customUnit: this.count.customUnit, more: this.count.more, schedule: this.count.schedule,
                  onInput: (field: TaskField, value: string): void => this.count.set(field, value),
                  onUnit: (custom: boolean, unit: string): void => { this.count.customUnit = custom; this.count.unit = unit; },
                  onMore: (): void => { this.count.more = !this.count.more; },
                  onSchedule: (): void => { this.scheduleShown = true; },
                  onAddRow: (): void => { this.count.subtasks = this.count.subtasks.concat([new FormRow(this.nextRowId++)]); },
                  onRemoveRow: (id: number): void => {
                    this.count.subtasks = this.count.subtasks.filter((row: FormRow): boolean => row.id !== id);
                  },
                  onRowInput: (id: number, field: string, value: string): void => {
                    const row = this.count.subtasks.find((item: FormRow): boolean => item.id === id);
                    if (row !== undefined) {
                      if (field === 'name') row.name = value;
                      else row.target = value;
                    }
                  }, onStartDate: (): void => this.pickStartDate() })
                }.width('100%').transition(expandEffect())
              } else if (this.kind === 'SEQUENTIAL') {
                Column() {
                SequenceTaskFields({ form: this.sequence, selection: this.sequencePick, today: this.today,
                  names: this.names, errors: this.errors, more: this.sequence.more, schedule: this.sequence.schedule,
                  onInput: (field: string, value: string): void => this.sequence.set(field, value),
                  onPick: (): void => this.pickScripture(false), onMore: (): void => { this.sequence.more = !this.sequence.more; },
                  onSchedule: (): void => { this.scheduleShown = true; },
                  onStartDate: (): void => this.pickStartDate() })
                }.width('100%').transition(expandEffect())
              } else {
                Column() {
                FixedTaskFields({ form: this.fixed, selection: this.fixedPick, today: this.today,
                  names: this.names, errors: this.errors, customUnit: this.fixed.customUnit, more: this.fixed.more,
                  schedule: this.fixed.schedule,
                  onInput: (field: TaskField, value: string): void => this.fixed.set(field, value),
                  onUnit: (custom: boolean, unit: string): void => { this.fixed.customUnit = custom; this.fixed.unit = unit; },
                  onPick: (): void => this.pickScripture(true), onMore: (): void => { this.fixed.more = !this.fixed.more; },
                  onSchedule: (): void => { this.scheduleShown = true; },
                  onStartDate: (): void => this.pickStartDate() })
                }.width('100%').transition(expandEffect())
              }
            }.alignItems(HorizontalAlign.Start).padding({ left: GUTTER, right: GUTTER, top: 4, bottom: 16 })
              .onAreaChange((): void => this.updateScrollChrome())
          }.id('task-form').width('100%').height('100%').scrollBar(BarState.Off)
            .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true }).align(Alignment.Top)
            .onDidScroll((): void => this.updateScrollChrome()).onAreaChange((): void => this.updateScrollChrome())
          PageHeader({
            title: '新建日课',
            fog: true,
            topFog: this.topFog,
            onHeaderHeight: (height: number): void => { this.headerHeight = height; },
            onBack: (): void => { this.stack.pop(); },
          })
        }.layoutWeight(1).width('100%')
        Column() {
          if (this.failure !== null) {
            Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.danger')).margin({ bottom: SPACE_M })
              .transition(appearEffect())
          }
          Button('保存').id('task-save').width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
            .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT }).borderRadius(RADIUS_PILL)
            .fontSize(FS_VALUE)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE }).fontWeight(FontWeight.Medium).fontColor($r('app.color.on_ink'))
            .backgroundColor($r('app.color.ink_fill')).enabled(!this.busy && this.today !== '')
            .onClick((): void => { this.save(); })
        }.width('100%').alignItems(HorizontalAlign.Start)
          .padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 20 + safeAreaSignal.bottom })
          .attributeModifier(this.barRaised ? SAVE_BAR_RAISED : SAVE_BAR_FLAT)
      }.width('100%').height('100%')
        .bindSheet(this.scheduleShown, this.scheduleSheetContent(), {
          height: stackedAt(textScaleSignal.fontScale) ? SheetSize.LARGE : SheetSize.FIT_CONTENT,
          dragBar: true,
          showClose: false,
          backgroundColor: $r('app.color.paper'),
          radius: LengthMetrics.vp(RADIUS_SHEET),
          maskColor: $r('app.color.scrim'),
          onDisappear: (): void => { this.scheduleShown = false; },
        })
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
  }
}
