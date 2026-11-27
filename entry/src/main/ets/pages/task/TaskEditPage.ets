import { safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import type { ChapterRecord } from '../../application/ScriptureRepository';
import type { ScriptureView } from '../../application/ScriptureService';
import type { SequencePreview } from '../../application/SequenceService';
import type { GoalStart, TaskView } from '../../application/TaskService';
import { RuleViolation } from '../../domain/DailyRecord';
import type { Baseline } from '../../domain/Sequential';
import { defaultArchiveDate } from '../../domain/TaskRules';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage, retryable } from '../../presentation/Errors';
import { localDate } from '../../presentation/Format';
import { baselineImpactView, impactActions, ImpactActions, ImpactView } from '../../presentation/SequencePanel';
import {
  afterBaselineSaved, archiveNote, archivedSummary, baselineChanged, buildTaskEdit, deleteNote, EditConfirmAction, editConfirmNote, EditDraft, EditInitial,
  EditResult, editActions, editInitial, isArchivedEdit, startDateNote, unarchiveNote
} from '../../presentation/TaskEditForm';
import {
  FieldError, parseSequenceForm, SequenceForm, SubtaskRow, TaskField, TaskForm, taskErrorField, UNIT_CHOICES
} from '../../presentation/TaskForm';
import { ConfirmActions, FieldNote, FormField, LinkRow, LoadFailure, SAVE_BAR_FLAT, SAVE_BAR_RAISED, SegmentSwitch } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { ImpactPreview, ImpactTitle } from '../record/ImpactPreview';
import type { ScripturePickResult } from '../scripture/ScripturePickPage';
import {
  FS_BODY, FS_NOTE, FS_VALUE, GUTTER, RADIUS_PILL, SPACE_M, SPACE_S, SPACE_XS, WIDE_BUTTON_HEIGHT
} from '../Theme';
import { CountFieldsForm, CountFormRow, CountTaskFields } from './CountTaskFields';
import { FixedTaskFields } from './FixedTaskFields';
import { SequenceTaskFields } from './SequenceTaskFields';
import { appearEffect, expandAnimation, expandEffect } from '../Motion';

export interface TaskEditParam {
  taskId: string;
  expandMore: boolean;
}

@ObservedV2
class EditRow implements CountFormRow {
  readonly id: number;
  readonly key: string | null;
  @Trace name: string;
  @Trace target: string;
  constructor(id: number, row: SubtaskRow) {
    this.id = id; this.key = row.key; this.name = row.name; this.target = row.target;
  }
}

/** 页面只持有可观察输入；原始行键随行保存，删除中间行不会重新分配键。 */
@ObservedV2
class EditCount implements CountFieldsForm {
  @Trace name: string = '';
  @Trace unit: string = '';
  @Trace dailyTarget: string = '';
  @Trace longGoal: string = '';
  @Trace baseline: string = '';
  @Trace activeFrom: string = '';
  @Trace subtasks: EditRow[] = [];
  constructor(form: TaskForm | null = null) {
    if (form === null) return;
    this.name = form.name; this.unit = form.unit; this.dailyTarget = form.dailyTarget;
    this.longGoal = form.longGoal; this.baseline = form.baseline; this.activeFrom = form.activeFrom;
    this.subtasks = form.subtasks.map((row: SubtaskRow, index: number): EditRow => new EditRow(index, row));
  }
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
class EditSequence implements SequenceForm {
  @Trace name: string = '';
  @Trace scriptureId: string | null = null;
  @Trace chapterCount: number = 0;
  @Trace segmentUnit: string = '';
  @Trace dailyTarget: string = '';
  @Trace longGoal: string = '';
  @Trace baselineBooks: string = '';
  @Trace baselineProgress: string = '';
  @Trace activeFrom: string = '';
  constructor(form: SequenceForm | null = null) {
    if (form === null) return;
    this.name = form.name; this.scriptureId = form.scriptureId; this.chapterCount = form.chapterCount;
    this.segmentUnit = form.segmentUnit; this.dailyTarget = form.dailyTarget; this.longGoal = form.longGoal;
    this.baselineBooks = form.baselineBooks; this.baselineProgress = form.baselineProgress; this.activeFrom = form.activeFrom;
  }
  set(field: string, value: string): void {
    if (field === 'name') this.name = value;
    else if (field === 'dailyTarget') this.dailyTarget = value;
    else if (field === 'longGoal') this.longGoal = value;
    else if (field === 'baselineBooks') this.baselineBooks = value;
    else if (field === 'baselineProgress') this.baselineProgress = value;
    else if (field === 'activeFrom') this.activeFrom = value;
  }
}

type EditAction = 'NONE' | 'ARCHIVE' | 'UNARCHIVE' | 'DELETE';
type EditRetry = 'LOAD' | 'SAVE' | 'PREVIEW' | 'CONFIRM' | 'ACTION';

/** 编辑详情与顺序基线分别绑定已有规范入口，基线确认不会重载或覆盖其他草稿。 */
@ComponentV2
export struct TaskEditPage {
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local view: TaskView | null = null;
  @Local initial: EditInitial | null = null;
  @Local count: EditCount = new EditCount();
  @Local sequence: EditSequence = new EditSequence();
  @Local selection: ScripturePickResult | null = null;
  @Local today: string = '';
  @Local more: boolean = false;
  @Local customUnit: boolean = false;
  @Local goalStart: GoalStart = 'TOMORROW';
  @Local unitConfirmed: boolean = false;
  @Local unitLine: string | null = null;
  @Local errors: FieldError[] = [];
  @Local busy: boolean = false;
  // 表单内容是否还压在保存栏下：决定保存栏是否浮起投影。
  @Local barRaised: boolean = false;
  private formScroller: Scroller = new Scroller();

  private raiseBar(): void {
    this.barRaised = !this.formScroller.isAtEnd();
  }
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  @Local action: EditAction = 'NONE';
  @Local confirmLine: string | null = null;
  @Local impact: ImpactView | null = null;
  private taskId: string = '';
  private archiveDate: string = '';
  private nextRow: number = 0;
  private preview: SequencePreview | null = null;
  private retryAction: EditRetry = 'LOAD';
  private titles: string[] = [];

  aboutToAppear(): void {
    const param = this.stack.getParamByIndex(this.stack.size() - 1) as TaskEditParam;
    this.taskId = param.taskId;
    this.more = param.expandMore;
    this.load();
  }

  private async load(): Promise<void> {
    this.busy = true;
    this.failure = null;
    try {
      const services = await appServices();
      const view = await services.tasks.getTask(this.taskId);
      const scripture: ScriptureView | null = view.task.definition.scriptureId === null ? null
        : await services.scriptures.getScripture(view.task.definition.scriptureId);
      this.today = await services.settings.today();
      this.initial = editInitial(view, scripture);
      this.count = new EditCount(this.initial.count);
      this.sequence = new EditSequence(this.initial.sequence);
      this.nextRow = this.count.subtasks.length;
      this.customUnit = !UNIT_CHOICES.includes(this.count.unit);
      if (scripture !== null) {
        const record = scripture.scripture;
        const chapter = record.chapters.find((item: ChapterRecord): boolean => item.id === view.task.definition.fixedChapterId);
        this.selection = {
          scriptureId: record.id, title: record.title, segmentUnit: record.segmentUnit, chapterCount: record.chapters.length,
          chapterId: chapter === undefined ? null : chapter.id, chapterOrdinal: chapter === undefined ? null : chapter.ordinal,
          chapterTitle: chapter === undefined ? null : chapter.title,
        };
        this.titles = record.chapters.map((item: ChapterRecord): string => item.title);
      }
      this.view = view;
      this.canRetry = false;
    } catch (error) { this.failed(error as Error, 'LOAD'); }
    finally { this.busy = false; }
  }

  private draft(): EditDraft {
    const initial = this.initial as EditInitial;
    const draft: EditDraft = {
      initial: initial, count: initial.kind === 'COUNT' ? this.count : null,
      sequence: initial.kind === 'SEQUENTIAL' ? this.sequence : null,
      goalStart: this.goalStart, unitConfirmed: this.unitConfirmed,
    };
    return draft;
  }

  private result(): EditResult { return buildTaskEdit(this.draft(), this.today); }

  private dateNote(): string | null {
    if (this.initial === null || this.view === null) return null;
    return startDateNote(this.initial.kind === 'SEQUENTIAL' ? this.sequence.activeFrom : this.count.activeFrom, this.view.task.activeFrom);
  }

  private failed(error: Error, action: EditRetry): void {
    this.failure = errorMessage(error, 'TASK_EDIT');
    this.canRetry = retryable(error, 'TASK_EDIT');
    this.retryAction = action;
  }

  private revealErrors(): void {
    if (this.errors.some((item: FieldError): boolean => item.field === 'subtasks' || item.field === 'longGoal'
      || item.field === 'baseline' || item.field === 'activeFrom')) this.more = true;
  }

  private async save(): Promise<void> {
    if (this.busy || this.initial === null) return;
    // 第二次点击只确认当前单位；单位输入再变时撤销这份确认。
    if (this.unitLine !== null) this.unitConfirmed = true;
    const result = this.result();
    this.errors = result.errors;
    this.unitLine = result.unitConfirmLine;
    this.failure = null;
    this.canRetry = false;
    if (result.edit === null) { this.revealErrors(); return; }
    this.busy = true;
    try {
      const services = await appServices();
      await services.tasks.editTask(this.taskId, result.edit);
      this.stack.pop('edited');
    } catch (error) {
      const field = taskErrorField(error as Error, this.count.subtasks.length > 0);
      if (field === null) this.failed(error as Error, 'SAVE');
      else {
        this.errors = [{ field: field, message: errorMessage(error as Error, 'TASK_EDIT') }];
        this.revealErrors();
      }
    } finally { this.busy = false; }
  }

  private pickStartDate(): void {
    this.dismissAction();
    const value = this.initial?.kind === 'SEQUENTIAL' ? this.sequence.activeFrom : this.count.activeFrom;
    const parts = value.split('-').map((part: string): number => Number(part));
    const today = this.today.split('-').map((part: string): number => Number(part));
    this.getUIContext().showDatePickerDialog({
      start: new Date(2000, 0, 1), end: new Date(today[0], today[1] - 1, today[2]),
      selected: new Date(parts[0], parts[1] - 1, parts[2]),
      onDateAccept: (date: Date): void => {
        const selected = localDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
        if (this.initial?.kind === 'SEQUENTIAL') this.sequence.activeFrom = selected;
        else this.count.activeFrom = selected;
      },
    });
  }

  private async previewBaseline(): Promise<void> {
    if (this.busy || this.initial?.sequence === null || this.initial === null) return;
    this.dismissAction();
    // 仅把这块输入交给共用解析器；其他尚未保存的字段不影响基线确认。
    const form = new EditSequence(this.initial.sequence);
    form.baselineBooks = this.sequence.baselineBooks;
    form.baselineProgress = this.sequence.baselineProgress;
    const parsed = parseSequenceForm(form);
    this.errors = parsed.errors;
    this.failure = null;
    if (parsed.task === null) return;
    const baseline: Baseline = {
      completedBooks: parsed.task.definition.baselineBooks, progressChapters: parsed.task.definition.baselineProgress,
    };
    this.busy = true;
    try {
      const services = await appServices();
      const preview = await services.sequences.previewBaseline(this.taskId, baseline);
      this.preview = preview;
      const impact = baselineImpactView(preview, this.titles, this.sequence.segmentUnit);
      this.getUIContext().animateTo(expandAnimation(), (): void => { this.impact = impact; });
      this.canRetry = false;
    } catch (error) { this.failed(error as Error, 'PREVIEW'); }
    finally { this.busy = false; }
  }

  private async confirmBaseline(): Promise<void> {
    if (this.busy || this.preview === null) return;
    const preview = this.preview;
    this.busy = true;
    this.failure = null;
    let stale: boolean = false;
    try {
      const services = await appServices();
      await services.sequences.confirmEdit(preview, preview.impact.requiresReaffirmation);
      const saved = afterBaselineSaved(this.draft(), preview.edit.baseline as Baseline);
      this.initial = saved.initial;
      // 不替换整份表单，保留名称、目标、日期等尚未保存的输入。
      this.sequence.baselineBooks = (saved.sequence as SequenceForm).baselineBooks;
      this.sequence.baselineProgress = (saved.sequence as SequenceForm).baselineProgress;
      this.errors = this.errors.filter((item: FieldError): boolean => item.field !== 'baseline');
      this.preview = null;
      this.getUIContext().animateTo(expandAnimation(), (): void => { this.impact = null; });
      this.canRetry = false;
    } catch (error) {
      stale = error instanceof RuleViolation && error.code === 'STALE_PREVIEW';
      this.failed(error as Error, 'CONFIRM');
    } finally { this.busy = false; }
    if (stale) await this.previewBaseline();
  }

  private prepareAction(action: EditAction): void {
    this.getUIContext().animateTo(expandAnimation(), (): void => this.showAction(action));
  }

  private showAction(action: EditAction): void {
    if (this.view === null || action === 'NONE') return;
    this.action = action;
    this.failure = null;
    this.canRetry = false;
    if (action === 'ARCHIVE') {
      this.archiveDate = defaultArchiveDate(this.view.lastRecordDate, this.today, this.view.task.activeFrom);
    }
    this.confirmLine = editConfirmNote(action as EditConfirmAction, this.view, this.archiveDate, this.today);
  }

  /** 确认行只对应刚才那一下点击：转去做别的操作就按“取消”的样子收回（滚动不算）。 */
  private dismissAction(): void {
    if (this.confirmLine === null) return;
    this.getUIContext().animateTo(expandAnimation(), (): void => { this.action = 'NONE'; this.confirmLine = null; });
  }

  private async confirmAction(): Promise<void> {
    if (this.busy || this.action === 'NONE') return;
    this.busy = true;
    try {
      const services = await appServices();
      if (this.action === 'ARCHIVE') await services.tasks.archiveTask(this.taskId, this.archiveDate);
      else if (this.action === 'UNARCHIVE') await services.tasks.unarchiveTask(this.taskId);
      else await services.tasks.deleteTask(this.taskId);
      this.stack.pop('edited');
    } catch (error) { this.failed(error as Error, 'ACTION'); }
    finally { this.busy = false; }
  }

  private retry(): void {
    if (this.retryAction === 'LOAD') this.load();
    else if (this.retryAction === 'SAVE') this.save();
    else if (this.retryAction === 'PREVIEW') this.previewBaseline();
    else if (this.retryAction === 'CONFIRM') this.confirmBaseline();
    else this.confirmAction();
  }

  private countInput(field: TaskField, value: string): void {
    this.dismissAction();
    this.count.set(field, value);
    if (field === 'unit') { this.unitConfirmed = false; this.unitLine = null; }
  }

  private unit(custom: boolean, value: string): void {
    this.customUnit = custom;
    this.countInput('unit', value);
  }

  private archived(): boolean {
    return this.view !== null && isArchivedEdit(this.view as TaskView, this.today);
  }

  /** 归档已生效：只能改名称，其余只读概要（产品规划·新建与编辑）。 */
  @Builder
  archivedFields(): void {
    Column() {
      Text('名称').fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: SPACE_XS })
      FormField({ fieldId: 'task-name',
        text: this.initial?.kind === 'SEQUENTIAL' ? this.sequence.name : this.count.name,
        placeholder: '日课名称', numeric: false, suffix: '', onInput: (value: string): void => {
          this.dismissAction();
          if (this.initial?.kind === 'SEQUENTIAL') this.sequence.set('name', value);
          else this.count.set('name', value);
        } })
      FieldNote({ text: this.errors.find((error: FieldError): boolean => error.field === 'name')?.message ?? null, tone: 'ERROR' })
      Text(archivedSummary(this.view as TaskView)).id('task-archived-summary')
        .fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: SPACE_XS, bottom: SPACE_M })
    }.width('100%').alignItems(HorizontalAlign.Start)
  }

  @Builder
  fields(): void {
    if (this.archived()) {
      this.archivedFields()
    } else if (this.initial?.kind === 'SEQUENTIAL') {
      SequenceTaskFields({ form: this.sequence, selection: this.selection, today: this.today, errors: this.errors,
        more: this.more, editMode: true, baselineDirty: baselineChanged(this.draft()), startNote: this.dateNote(),
        onInput: (field: string, value: string): void => { this.dismissAction(); this.sequence.set(field, value); },
        onMore: (): void => { this.dismissAction(); this.more = !this.more; }, onStartDate: (): void => this.pickStartDate(),
        onBaselinePreview: (): void => { this.previewBaseline(); } })
    } else if (this.view?.task.definition.fixedChapterId !== null) {
      FixedTaskFields({ form: this.count, selection: this.selection, today: this.today, errors: this.errors,
        customUnit: this.customUnit, more: this.more, editMode: true, startNote: this.dateNote(),
        onInput: (field: TaskField, value: string): void => this.countInput(field, value),
        onUnit: (custom: boolean, value: string): void => this.unit(custom, value),
        onMore: (): void => { this.dismissAction(); this.more = !this.more; }, onStartDate: (): void => this.pickStartDate() })
    } else {
      CountTaskFields({ form: this.count, today: this.today, errors: this.errors, customUnit: this.customUnit,
        more: this.more, startNote: this.dateNote(),
        onInput: (field: TaskField, value: string): void => this.countInput(field, value),
        onUnit: (custom: boolean, value: string): void => this.unit(custom, value),
        onMore: (): void => { this.dismissAction(); this.more = !this.more; }, onStartDate: (): void => this.pickStartDate(),
        onAddRow: (): void => {
          this.dismissAction();
          this.count.subtasks = this.count.subtasks.concat([new EditRow(this.nextRow++, { key: null, name: '', target: '' })]);
        },
        onRemoveRow: (id: number): void => { this.dismissAction(); this.count.subtasks = this.count.subtasks.filter((row: EditRow): boolean => row.id !== id); },
        onRowInput: (id: number, field: string, value: string): void => {
          this.dismissAction();
          const row = this.count.subtasks.find((item: EditRow): boolean => item.id === id);
          if (row !== undefined) {
            if (field === 'name') row.name = value;
            else row.target = value;
          }
        } })
    }
  }

  @Builder
  actionRows(): void {
    if (this.view !== null) {
      // The form owns no outer rules; separators belong only between these rows.
      Divider().strokeWidth(1).color($r('app.color.rule'))
      if (editActions(this.view as TaskView, this.today).archive) {
        LinkRow({ rowId: 'task-edit-archive', title: '归档这项日课',
          note: this.action === 'ARCHIVE' && this.confirmLine !== null ? this.confirmLine : archiveNote(this.view as TaskView, this.today),
          onOpen: (): void => this.prepareAction('ARCHIVE') })
        if (this.action === 'ARCHIVE') {
          Column() {
            ConfirmActions({ confirmLabel: '确认', confirmId: 'task-edit-confirm', danger: false, hold: false,
              onCancel: (): void => this.dismissAction(),
              onConfirm: (): void => { this.confirmAction(); } })
          }.width('100%').alignItems(HorizontalAlign.Start).padding({ bottom: SPACE_M }).transition(expandEffect())
        }
      } else {
        LinkRow({ rowId: 'task-edit-unarchive', title: '取消归档',
          note: this.action === 'UNARCHIVE' && this.confirmLine !== null ? this.confirmLine : unarchiveNote(this.view as TaskView, this.today),
          onOpen: (): void => this.prepareAction('UNARCHIVE') })
        if (this.action === 'UNARCHIVE') {
          Column() {
            ConfirmActions({ confirmLabel: '确认', confirmId: 'task-edit-confirm', danger: false, hold: false,
              onCancel: (): void => this.dismissAction(),
              onConfirm: (): void => { this.confirmAction(); } })
          }.width('100%').alignItems(HorizontalAlign.Start).padding({ bottom: SPACE_M }).transition(expandEffect())
        }
      }
      if (editActions(this.view as TaskView, this.today).delete) {
        Divider().strokeWidth(1).color($r('app.color.rule'))
        LinkRow({ rowId: 'task-edit-delete', title: '删除这项日课', danger: true,
          note: this.action === 'DELETE' && this.confirmLine !== null ? this.confirmLine : deleteNote((this.view as TaskView).recordCount),
          onOpen: (): void => this.prepareAction('DELETE') })
        if (this.action === 'DELETE') {
          Column() {
            ConfirmActions({ confirmLabel: '确认', confirmId: 'task-edit-confirm', danger: true, hold: true,
              onCancel: (): void => this.dismissAction(),
              onConfirm: (): void => { this.confirmAction(); } })
          }.width('100%').alignItems(HorizontalAlign.Start).padding({ bottom: SPACE_M }).transition(expandEffect())
        }
      }
    }
  }

  /** 保存按钮上方有生效日、单位或失败提示时，与按钮之间留一组间距。 */
  private saveHasNotes(): boolean {
    const notes = this.view !== null && this.initial !== null && (this.result().showGoalStart || this.unitLine !== null);
    return notes || this.failure !== null;
  }

  @Builder
  footer(): void {
    if (this.view !== null && this.initial !== null) {
      if (this.result().showGoalStart) {
        Column() {
        SegmentSwitch({
          options: [
            { label: '从明天起', value: 'TOMORROW', id: 'task-goal-start-tomorrow' },
            { label: '从今天起', value: 'TODAY', id: 'task-goal-start-today' },
          ],
          selected: this.goalStart,
          onSelect: (value: string): void => { this.dismissAction(); this.goalStart = value as GoalStart; },
        })
        FieldNote({ text: '以前的日子不变', tone: 'HELP' })
        }.width('100%').alignItems(HorizontalAlign.Start).transition(appearEffect())
      }
      FieldNote({ text: this.unitLine, tone: 'HELP' })
    }
    if (this.failure !== null && this.canRetry) {
      LoadFailure({ message: this.failure, onRetry: (): void => this.retry() })
    } else {
      FieldNote({ text: this.failure, tone: 'ERROR' })
    }
    Button(this.unitLine === null ? '保存' : '仍然保存').id('task-save').width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
      .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
      .fontSize(FS_VALUE)
      .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE }).fontWeight(FontWeight.Medium).borderRadius(RADIUS_PILL)
      .fontColor($r('app.color.on_ink')).backgroundColor($r('app.color.ink_fill'))
      .margin({ top: this.saveHasNotes() ? SPACE_M : 0 })
      .enabled(this.view !== null && !this.busy).onClick((): void => { this.save(); })
  }

  private currentImpactActions(): ImpactActions {
    return impactActions(this.impact?.needsReaffirmation ?? false);
  }

  build() {
    NavDestination() {
      Column() {
        PageHeader({
          title: this.archived() ? '已归档的日课' : '编辑日课',
          onBack: (): void => { this.stack.pop('back'); },
        })
        if (this.impact === null) {
          Scroll(this.formScroller) {
            Column() {
              if (this.initial !== null) {
                Column() {
                  this.fields()
                  this.actionRows()
                }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
              }
            }.width('100%').alignItems(HorizontalAlign.Start).padding({ left: GUTTER, right: GUTTER, bottom: 16 })
              .enabled(!this.busy).onAreaChange((): void => this.raiseBar())
          }.id('task-form').layoutWeight(1).scrollBar(BarState.Off).align(Alignment.Top)
            .onDidScroll((): void => this.raiseBar()).onAreaChange((): void => this.raiseBar())
          Column() { this.footer() }.width('100%').alignItems(HorizontalAlign.Start).enabled(!this.busy)
            .padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 20 + safeAreaSignal.bottom })
            .attributeModifier(this.barRaised ? SAVE_BAR_RAISED : SAVE_BAR_FLAT)
        } else {
          Column() {
            ImpactTitle({ title: this.impact.title }).margin({ bottom: SPACE_M })
            Scroll() {
              ImpactPreview({ impact: this.impact, summaryBg: $r('app.color.surface') })
            }.id('task-impact-scroll').width('100%').layoutWeight(1).scrollBar(BarState.Off).align(Alignment.Top)
            if (this.failure !== null && this.canRetry) {
              LoadFailure({ message: this.failure, onRetry: (): void => this.retry() }).margin({ top: SPACE_M })
            } else {
              FieldNote({ text: this.failure, tone: 'ERROR' })
            }
            Flex({ direction: FlexDirection.Row,
              alignItems: ItemAlign.Center }) {
              Button(this.currentImpactActions().confirm.label)
                .id('impact-confirm')
                .accessibilityText(this.currentImpactActions().confirm.accessibility)
                .layoutWeight(1)
                .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
                .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
                .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
                .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
                .fontSize(FS_BODY)
                .fontColor(this.currentImpactActions().confirm.tone === 'SOLID' ? $r('app.color.on_ink') : $r('app.color.ink'))
                .margin({ right: SPACE_S })
                .backgroundColor(this.currentImpactActions().confirm.tone === 'SOLID' ? $r('app.color.ink_fill') : Color.Transparent)
                .borderRadius(RADIUS_PILL)
                .border({ width: this.currentImpactActions().confirm.tone === 'OUTLINE' ? 1 : 0,
                  color: $r('app.color.ink'), radius: RADIUS_PILL })
                .enabled(!this.busy)
                .onClick((): void => { this.confirmBaseline(); })
              Button(this.currentImpactActions().back.label)
                .id('impact-back')
                .accessibilityText(this.currentImpactActions().back.accessibility)
                .layoutWeight(1)
                .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
                .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
                .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
                .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
                .fontSize(FS_BODY)
                .fontColor(this.currentImpactActions().back.tone === 'SOLID' ? $r('app.color.on_ink') : $r('app.color.ink'))
                .backgroundColor(this.currentImpactActions().back.tone === 'SOLID' ? $r('app.color.ink_fill') : Color.Transparent)
                .borderRadius(RADIUS_PILL)
                .border({ width: this.currentImpactActions().back.tone === 'OUTLINE' ? 1 : 0,
                  color: $r('app.color.ink'), radius: RADIUS_PILL })
                .enabled(!this.busy)
                .onClick((): void => {
                  this.preview = null; this.failure = null; this.canRetry = false;
                  this.getUIContext().animateTo(expandAnimation(), (): void => { this.impact = null; });
                })
            }.width('100%').margin({ top: SPACE_M })
          }.width('100%').layoutWeight(1).alignItems(HorizontalAlign.Start)
            .padding({ left: GUTTER, right: GUTTER, bottom: 20 + safeAreaSignal.bottom }).transition(expandEffect())
        }
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      // 基线确认会即时写入；未点保存就返回时也须触发调用方 onPop 重读。
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
