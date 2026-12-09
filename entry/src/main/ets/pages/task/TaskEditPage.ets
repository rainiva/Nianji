import { LengthMetrics } from '@kit.ArkUI';
import { safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import type { ChapterRecord } from '../../application/ScriptureRepository';
import type { ScriptureView } from '../../application/ScriptureService';
import type { SequencePreview } from '../../application/SequenceService';
import type { GoalStart, TaskEdit, TaskView } from '../../application/TaskService';
import { RuleViolation } from '../../domain/DailyRecord';
import type { LocalDate } from '../../domain/LocalDate';
import { EVERY_DAY_SCHEDULE, type ScheduleSpec } from '../../domain/Schedule';
import type { Baseline } from '../../domain/Sequential';
import { defaultArchiveDate } from '../../domain/TaskRules';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage, retryable } from '../../presentation/Errors';
import { localDate } from '../../presentation/Format';
import { pauseActionRow } from '../../presentation/ScheduleForm';
import { baselineImpactView, impactActions, ImpactActions, ImpactView, showsBookChange } from '../../presentation/SequencePanel';
import {
  afterBaselineSaved, archiveNote, archivedSummary, baselineChanged, buildTaskEdit, deleteNote, deleteRequiresHold,
  EditConfirmAction, editConfirmButton, editConfirmNote, editConfirmTitle, EditDraft, EditInitial, EditResult,
  editActions, editInitial, isArchivedEdit, pendingScheduleNote, startDateNote, unarchiveNote
} from '../../presentation/TaskEditForm';
import {
  FieldError, SequenceForm, SubtaskRow, TaskField, TaskForm, taskErrorField, UNIT_CHOICES
} from '../../presentation/TaskForm';
import { ActionRow, ConfirmSheetBody } from '../form/ConfirmSheet';
import { FieldLabel, FieldNote, FormField, LoadFailure, SAVE_BAR_FLAT, SAVE_BAR_RAISED, SegmentSwitch } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { ImpactPreview, ImpactTitle } from '../record/ImpactPreview';
import type { ScripturePickResult } from '../scripture/ScripturePickPage';
import {
  FS_BODY, FS_META, FS_NOTE, FS_VALUE, GUTTER, RADIUS_PILL, RADIUS_SHEET, SPACE_L, SPACE_M, SPACE_S, SPACE_XS,
  WIDE_BUTTON_HEIGHT
} from '../Theme';
import { CountFieldsForm, CountFormRow, CountTaskFields } from './CountTaskFields';
import { FixedTaskFields } from './FixedTaskFields';
import { PauseSheet } from './PauseSheet';
import { ScheduleSheet } from './ScheduleSheet';
import { SequenceTaskFields } from './SequenceTaskFields';
import { appearEffect, expandEffect } from '../Motion';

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
  @Trace schedule: ScheduleSpec = EVERY_DAY_SCHEDULE;
  @Trace subtasks: EditRow[] = [];
  constructor(form: TaskForm | null = null) {
    if (form === null) return;
    this.name = form.name; this.unit = form.unit; this.dailyTarget = form.dailyTarget;
    this.longGoal = form.longGoal; this.baseline = form.baseline; this.activeFrom = form.activeFrom;
    this.schedule = form.schedule ?? EVERY_DAY_SCHEDULE;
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
  @Trace schedule: ScheduleSpec = EVERY_DAY_SCHEDULE;
  constructor(form: SequenceForm | null = null) {
    if (form === null) return;
    this.name = form.name; this.scriptureId = form.scriptureId; this.chapterCount = form.chapterCount;
    this.segmentUnit = form.segmentUnit; this.dailyTarget = form.dailyTarget; this.longGoal = form.longGoal;
    this.baselineBooks = form.baselineBooks; this.baselineProgress = form.baselineProgress; this.activeFrom = form.activeFrom;
    this.schedule = form.schedule ?? EVERY_DAY_SCHEDULE;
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

type EditSheetKind = 'NONE' | 'ARCHIVE' | 'UNARCHIVE' | 'DELETE' | 'IMPACT' | 'SCHEDULE' | 'PAUSE';
type EditRetry = 'LOAD' | 'SAVE' | 'CONFIRM' | 'ACTION';

/**
 * 编辑日课页：
 * - 单一底部“保存”入口：普通改动走 TaskService.editTask；顺序通读改了使用前进度时先预览，
 *   无历史连锁影响则直接保存，有影响则弹出半屏影响预览 Sheet，返回修改保留全部表单草稿；
 * - 表单末尾无箭头行动行弹出底部轻确认 Sheet（0 记录单点删，有记录按住删）。
 */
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
  @Local barRaised: boolean = false;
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

  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  @Local sheetKind: EditSheetKind = 'NONE';
  @Local sheetShown: boolean = false;
  @Local sheetOptionsValue: SheetOptions = {};
  @Local confirmLine: string = '';
  @Local impact: ImpactView | null = null;
  private sheetSession: number = 0;
  private taskId: string = '';
  private archiveDate: string = '';
  private nextRow: number = 0;
  private preview: SequencePreview | null = null;
  private pendingEdit: TaskEdit | null = null;
  private retryAction: EditRetry = 'LOAD';
  private titles: string[] = [];

  aboutToAppear(): void {
    this.headerHeight = 60 + safeAreaSignal.top;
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

  private presentSheet(kind: EditSheetKind): void {
    const session = ++this.sheetSession;
    this.sheetKind = kind;
    this.sheetOptionsValue = this.sheetOptions(session, kind === 'IMPACT' || kind === 'SCHEDULE' || kind === 'PAUSE');
    this.sheetShown = true;
  }

  private closeSheet(): void {
    this.sheetShown = false;
  }

  private finishSheetDisappear(session: number): void {
    if (session !== this.sheetSession) return;
    this.sheetShown = false;
    this.sheetKind = 'NONE';
    this.preview = null;
    this.pendingEdit = null;
    this.impact = null;
    this.failure = null;
    this.canRetry = false;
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
      if (result.baseline !== null) {
        const preview = await services.sequences.previewBaseline(this.taskId, result.baseline);
        if (preview.impact.requiresReaffirmation || showsBookChange(preview)) {
          this.preview = preview;
          this.pendingEdit = result.edit;
          this.impact = baselineImpactView(preview, this.titles, this.sequence.segmentUnit);
          this.presentSheet('IMPACT');
          return;
        }
        // 零历史连锁影响：直接依次提交详情与基线，不弹预览打断。
        await services.tasks.editTask(this.taskId, result.edit);
        await services.sequences.confirmEdit(preview, false);
        this.stack.pop('edited');
        return;
      }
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

  private async confirmImpactSave(): Promise<void> {
    if (this.busy || this.preview === null) return;
    const preview = this.preview;
    this.busy = true;
    this.failure = null;
    this.canRetry = false;
    let stale: boolean = false;
    try {
      const services = await appServices();
      if (this.pendingEdit !== null) {
        await services.tasks.editTask(this.taskId, this.pendingEdit);
        this.pendingEdit = null;
      }
      await services.sequences.confirmEdit(preview, preview.impact.requiresReaffirmation);
      const saved = afterBaselineSaved(this.draft(), preview.edit.baseline as Baseline);
      this.initial = saved.initial;
      this.closeSheet();
      this.stack.pop('edited');
    } catch (error) {
      const field = taskErrorField(error as Error, this.count.subtasks.length > 0);
      if (field !== null) {
        this.closeSheet();
        this.errors = [{ field: field, message: errorMessage(error as Error, 'TASK_EDIT') }];
        this.revealErrors();
      } else {
        stale = error instanceof RuleViolation && error.code === 'STALE_PREVIEW';
        this.failed(error as Error, 'CONFIRM');
      }
    } finally { this.busy = false; }
    if (stale && preview.edit.baseline !== null) {
      await this.refreshImpactPreview(preview.edit.baseline);
    }
  }

  private async refreshImpactPreview(baseline: Baseline): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const services = await appServices();
      const refreshed = await services.sequences.previewBaseline(this.taskId, baseline);
      this.preview = refreshed;
      this.impact = baselineImpactView(refreshed, this.titles, this.sequence.segmentUnit);
    } catch (error) {
      this.failed(error as Error, 'CONFIRM');
    } finally { this.busy = false; }
  }

  private pickStartDate(): void {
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

  private openScheduleSheet(): void {
    if (this.busy) return;
    this.failure = null;
    this.presentSheet('SCHEDULE');
  }

  private async handlePauseRow(): Promise<void> {
    if (this.view === null || this.busy) return;
    const row = pauseActionRow(this.view.activePause, this.today);
    if (row.mode === 'RESUME_MANUAL') {
      this.busy = true;
      this.failure = null;
      try {
        const services = await appServices();
        await services.tasks.resumeTask(this.taskId);
        await this.load();
      } catch (error) {
        this.failed(error as Error, 'ACTION');
      } finally { this.busy = false; }
      return;
    }
    this.failure = null;
    this.presentSheet('PAUSE');
  }

  private async savePause(startDate: LocalDate, resumeDate: LocalDate | null): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.failure = null;
    try {
      const services = await appServices();
      await services.tasks.pauseTask(this.taskId, startDate, resumeDate);
      this.closeSheet();
      await this.load();
    } catch (error) {
      this.failed(error as Error, 'ACTION');
    } finally { this.busy = false; }
  }

  private async clearPause(): Promise<void> {
    if (this.busy || this.view === null || this.view.activePause === null) return;
    this.busy = true;
    this.failure = null;
    try {
      const services = await appServices();
      if (this.view.activePause.startDate > this.today) await services.tasks.cancelPause(this.taskId);
      else await services.tasks.resumeTask(this.taskId);
      this.closeSheet();
      await this.load();
    } catch (error) {
      this.failed(error as Error, 'ACTION');
    } finally { this.busy = false; }
  }

  private currentSchedule(): ScheduleSpec {
    return this.initial?.kind === 'SEQUENTIAL' ? this.sequence.schedule : this.count.schedule;
  }

  private setSchedule(spec: ScheduleSpec): void {
    if (this.initial?.kind === 'SEQUENTIAL') this.sequence.schedule = spec;
    else this.count.schedule = spec;
  }

  private scheduleHint(): string | null {
    return this.view === null ? null : pendingScheduleNote(this.view, this.today);
  }

  private openActionSheet(action: EditConfirmAction): void {
    if (this.view === null || this.busy) return;
    this.failure = null;
    this.canRetry = false;
    if (action === 'ARCHIVE') {
      this.archiveDate = defaultArchiveDate(this.view.lastRecordDate, this.today, this.view.task.activeFrom);
    }
    this.confirmLine = editConfirmNote(action, this.view, this.archiveDate, this.today);
    this.presentSheet(action);
  }

  private async confirmAction(): Promise<void> {
    if (this.busy || this.sheetKind === 'NONE' || this.sheetKind === 'IMPACT') return;
    this.busy = true;
    this.failure = null;
    try {
      const services = await appServices();
      if (this.sheetKind === 'ARCHIVE') await services.tasks.archiveTask(this.taskId, this.archiveDate);
      else if (this.sheetKind === 'UNARCHIVE') await services.tasks.unarchiveTask(this.taskId);
      else await services.tasks.deleteTask(this.taskId);
      this.closeSheet();
      this.stack.pop('edited');
    } catch (error) { this.failed(error as Error, 'ACTION'); }
    finally { this.busy = false; }
  }

  private retry(): void {
    if (this.retryAction === 'LOAD') this.load();
    else if (this.retryAction === 'SAVE') this.save();
    else if (this.retryAction === 'CONFIRM') this.confirmImpactSave();
    else this.confirmAction();
  }

  private countInput(field: TaskField, value: string): void {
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

  private taskName(): string {
    return this.view === null ? '' : this.view.task.definition.name;
  }

  private currentImpactActions(): ImpactActions {
    return impactActions(this.impact?.needsReaffirmation ?? false);
  }

  /** 归档已生效：只能改名称，其余只读概要（产品规划·新建与编辑）。 */
  @Builder
  archivedFields(): void {
    Column() {
      FieldLabel({ title: '名称' })
      FormField({ fieldId: 'task-name',
        text: this.initial?.kind === 'SEQUENTIAL' ? this.sequence.name : this.count.name,
        placeholder: '日课名称', numeric: false, suffix: '', onInput: (value: string): void => {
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
        schedule: this.sequence.schedule, scheduleNote: this.scheduleHint(),
        onInput: (field: string, value: string): void => { this.sequence.set(field, value); },
        onMore: (): void => { this.more = !this.more; }, onSchedule: (): void => this.openScheduleSheet(),
        onStartDate: (): void => this.pickStartDate() })
    } else if (this.view?.task.definition.fixedChapterId !== null) {
      FixedTaskFields({ form: this.count, selection: this.selection, today: this.today, errors: this.errors,
        customUnit: this.customUnit, more: this.more, editMode: true, startNote: this.dateNote(),
        schedule: this.count.schedule, scheduleNote: this.scheduleHint(),
        onInput: (field: TaskField, value: string): void => this.countInput(field, value),
        onUnit: (custom: boolean, value: string): void => this.unit(custom, value),
        onMore: (): void => { this.more = !this.more; }, onSchedule: (): void => this.openScheduleSheet(),
        onStartDate: (): void => this.pickStartDate() })
    } else {
      CountTaskFields({ form: this.count, today: this.today, errors: this.errors, customUnit: this.customUnit,
        more: this.more, startNote: this.dateNote(),
        schedule: this.count.schedule, scheduleNote: this.scheduleHint(),
        onInput: (field: TaskField, value: string): void => this.countInput(field, value),
        onUnit: (custom: boolean, value: string): void => this.unit(custom, value),
        onMore: (): void => { this.more = !this.more; }, onSchedule: (): void => this.openScheduleSheet(),
        onStartDate: (): void => this.pickStartDate(),
        onAddRow: (): void => {
          this.count.subtasks = this.count.subtasks.concat([new EditRow(this.nextRow++, { key: null, name: '', target: '' })]);
        },
        onRemoveRow: (id: number): void => { this.count.subtasks = this.count.subtasks.filter((row: EditRow): boolean => row.id !== id); },
        onRowInput: (id: number, field: string, value: string): void => {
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
      Column() {
        Row().width('100%').height(1).backgroundColor($r('app.color.rule')).margin({ bottom: SPACE_S })
        if (!this.archived()) {
          ActionRow({
            rowId: 'task-edit-pause',
            title: pauseActionRow((this.view as TaskView).activePause, this.today).title,
            note: pauseActionRow((this.view as TaskView).activePause, this.today).note,
            onOpen: (): void => { this.handlePauseRow(); },
          })
          Row().width('100%').height(1).backgroundColor($r('app.color.rule'))
        }
        if (editActions(this.view as TaskView, this.today).archive) {
          ActionRow({
            rowId: 'task-edit-archive',
            title: '归档日课',
            note: archiveNote(this.view as TaskView, this.today),
            onOpen: (): void => this.openActionSheet('ARCHIVE'),
          })
        } else {
          ActionRow({
            rowId: 'task-edit-unarchive',
            title: '取消归档',
            note: unarchiveNote(this.view as TaskView, this.today),
            onOpen: (): void => this.openActionSheet('UNARCHIVE'),
          })
        }
        if (editActions(this.view as TaskView, this.today).delete) {
          Row().width('100%').height(1).backgroundColor($r('app.color.rule'))
          ActionRow({
            rowId: 'task-edit-delete',
            title: '删除日课',
            note: deleteNote((this.view as TaskView).recordCount),
            danger: true,
            onOpen: (): void => this.openActionSheet('DELETE'),
          })
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .margin({ top: SPACE_L })
    }
  }

  /** 保存按钮上方有生效日、单位或失败提示时，与按钮之间留一组间距。 */
  private saveHasNotes(): boolean {
    const notes = this.view !== null && this.initial !== null && (this.result().showGoalStart || this.unitLine !== null);
    return notes || (!this.sheetShown && this.failure !== null);
  }

  @Builder
  goalStartRow(): void {
    if (stackedAt(textScaleSignal.fontScale)) {
      Column({ space: SPACE_S }) {
        Column({ space: SPACE_XS }) {
          Text(this.result().effectiveStartTitle).fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
          Text('不影响历史记录').fontSize(FS_META).fontColor($r('app.color.muted'))
        }.width('100%').alignItems(HorizontalAlign.Start)
        SegmentSwitch({
          options: [
            { label: '明天起', value: 'TOMORROW', id: 'task-goal-start-tomorrow' },
            { label: '今天起', value: 'TODAY', id: 'task-goal-start-today' },
          ],
          selected: this.goalStart,
          compact: true,
          onSelect: (value: string): void => { this.goalStart = value as GoalStart; },
        })
      }.width('100%').alignItems(HorizontalAlign.Start).transition(appearEffect())
    } else {
      Row({ space: SPACE_M }) {
        Column({ space: SPACE_XS }) {
          Text(this.result().effectiveStartTitle).fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
          Text('不影响历史记录').fontSize(FS_META).fontColor($r('app.color.muted'))
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        Column() {
          SegmentSwitch({
            options: [
              { label: '明天起', value: 'TOMORROW', id: 'task-goal-start-tomorrow' },
              { label: '今天起', value: 'TODAY', id: 'task-goal-start-today' },
            ],
            selected: this.goalStart,
            compact: true,
            onSelect: (value: string): void => { this.goalStart = value as GoalStart; },
          })
        }.width(148).flexShrink(0)
      }.width('100%').alignItems(VerticalAlign.Center).transition(appearEffect())
    }
  }

  @Builder
  footer(): void {
    if (this.view !== null && this.initial !== null) {
      if (this.result().showGoalStart) {
        this.goalStartRow()
      }
      FieldNote({ text: this.unitLine, tone: 'INFO' })
    }
    if (!this.sheetShown && this.failure !== null && this.canRetry) {
      LoadFailure({ message: this.failure, onRetry: (): void => this.retry() })
    } else if (!this.sheetShown) {
      FieldNote({ text: this.failure, tone: 'ERROR' })
    }
    Button(this.unitLine === null ? '保存' : '仍然保存').id('task-save').width('100%')
      .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
      .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
      .fontSize(FS_VALUE)
      .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE }).fontWeight(FontWeight.Medium).borderRadius(RADIUS_PILL)
      .fontColor($r('app.color.on_ink')).backgroundColor($r('app.color.ink_fill'))
      .margin({ top: this.saveHasNotes() ? SPACE_M : 0 })
      .enabled(this.view !== null && !this.busy).onClick((): void => { this.save(); })
  }

  @Builder
  impactSheetContent(): void {
    if (this.impact !== null) {
      Column() {
        Text(this.taskName())
          .fontFamily(this.fonts.name)
          .fontSize(FS_NOTE)
          .fontColor($r('app.color.muted'))
          .margin({ bottom: SPACE_XS })
        ImpactTitle({ title: this.impact.title, subtitle: this.impact.subtitle }).margin({ bottom: SPACE_M })
        Scroll() {
          ImpactPreview({ impact: this.impact, summaryBg: $r('app.color.surface') })
        }
        .id('task-impact-scroll')
        .width('100%')
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
        .align(Alignment.Top)
        .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 1 : 0)
        .constraintSize(stackedAt(textScaleSignal.fontScale) ? {} : { maxHeight: 320 })
        if (this.failure !== null && this.canRetry) {
          LoadFailure({ message: this.failure, onRetry: (): void => this.retry() }).margin({ top: SPACE_M })
        } else {
          FieldNote({ text: this.failure, tone: 'ERROR' })
        }
        Row({ space: SPACE_S }) {
          Button(this.currentImpactActions().confirm.label)
            .id('impact-confirm')
            .accessibilityText(this.currentImpactActions().confirm.accessibility)
            .type(ButtonType.Capsule)
            .layoutWeight(1)
            .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
            .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
            .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
            .fontSize(FS_BODY)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.currentImpactActions().confirm.tone === 'SOLID' ? $r('app.color.on_ink') : $r('app.color.ink'))
            .backgroundColor(this.currentImpactActions().confirm.tone === 'SOLID' ? $r('app.color.ink_fill') : Color.Transparent)
            .border({ width: this.currentImpactActions().confirm.tone === 'OUTLINE' ? 1 : 0,
              color: $r('app.color.ink'), radius: RADIUS_PILL })
            .enabled(!this.busy)
            .onClick((): void => { this.confirmImpactSave(); })
          Button(this.currentImpactActions().back.label)
            .id('impact-back')
            .accessibilityText(this.currentImpactActions().back.accessibility)
            .type(ButtonType.Capsule)
            .layoutWeight(1)
            .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
            .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
            .padding(stackedAt(textScaleSignal.fontScale) ? 12 : undefined)
            .fontSize(FS_BODY)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text'))
            .backgroundColor($r('app.color.soft_btn'))
            .enabled(!this.busy)
            .onClick((): void => { this.closeSheet(); })
        }.width('100%').margin({ top: SPACE_L })
      }
      .width('100%')
      .height(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
      .alignItems(HorizontalAlign.Start)
      .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: 20 + safeAreaSignal.bottom })
    }
  }

  @Builder
  editSheet(): void {
    if (this.sheetKind === 'IMPACT') {
      this.impactSheetContent()
    } else if (this.sheetKind === 'SCHEDULE') {
      ScheduleSheet({
        initial: this.currentSchedule(),
        onConfirm: (spec: ScheduleSpec): void => {
          this.setSchedule(spec);
          this.closeSheet();
        },
        onCancel: (): void => this.closeSheet(),
      })
    } else if (this.sheetKind === 'PAUSE' && this.view !== null) {
      PauseSheet({
        today: this.today,
        existing: this.view.activePause,
        hasTodayRecord: this.view.lastRecordDate === this.today,
        busy: this.busy,
        failure: this.failure,
        onSave: (startDate: LocalDate, resumeDate: LocalDate | null): void => { this.savePause(startDate, resumeDate); },
        onClearPause: (): void => { this.clearPause(); },
        onCancel: (): void => this.closeSheet(),
      })
    } else if (this.sheetKind !== 'NONE' && this.view !== null) {
      ConfirmSheetBody({
        title: editConfirmTitle(this.sheetKind as EditConfirmAction, this.taskName()),
        note: this.confirmLine,
        confirmLabel: editConfirmButton(this.sheetKind as EditConfirmAction),
        confirmId: 'task-edit-confirm',
        cancelId: 'task-edit-cancel',
        danger: this.sheetKind === 'DELETE',
        hold: this.sheetKind === 'DELETE' && deleteRequiresHold((this.view as TaskView).recordCount),
        canAct: !this.busy,
        failure: this.failure,
        onCancel: (): void => this.closeSheet(),
        onConfirm: (): void => { this.confirmAction(); },
      })
    }
  }

  private sheetOptions(session: number, isImpact: boolean): SheetOptions {
    const options: SheetOptions = {
      height: isImpact && stackedAt(textScaleSignal.fontScale) ? SheetSize.LARGE : SheetSize.FIT_CONTENT,
      dragBar: true,
      showClose: false,
      backgroundColor: isImpact ? $r('app.color.paper') : $r('app.color.surface'),
      radius: LengthMetrics.vp(RADIUS_SHEET),
      maskColor: $r('app.color.scrim'),
      onDisappear: (): void => { this.finishSheetDisappear(session); },
    };
    return options;
  }

  build() {
    NavDestination() {
      Column() {
        Stack({ alignContent: Alignment.Top }) {
          Scroll(this.formScroller) {
            Column() {
              Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
              if (this.initial !== null) {
                Column() {
                  this.fields()
                  this.actionRows()
                }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
              }
            }.width('100%').alignItems(HorizontalAlign.Start).padding({ left: GUTTER, right: GUTTER, bottom: 16 })
              .enabled(!this.busy).onAreaChange((): void => this.updateScrollChrome())
          }.id('task-form').width('100%').height('100%').scrollBar(BarState.Off)
            .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true }).align(Alignment.Top)
            .onDidScroll((): void => this.updateScrollChrome()).onAreaChange((): void => this.updateScrollChrome())

          PageHeader({
            title: this.archived() ? '已归档的日课' : '编辑日课',
            fog: true,
            topFog: this.topFog,
            onHeaderHeight: (height: number): void => { this.headerHeight = height; },
            onBack: (): void => { this.stack.pop('back'); },
          })
        }.layoutWeight(1).width('100%')

        Column() { this.footer() }.width('100%').alignItems(HorizontalAlign.Start).enabled(!this.busy)
          .padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 20 + safeAreaSignal.bottom })
          .attributeModifier(this.barRaised ? SAVE_BAR_RAISED : SAVE_BAR_FLAT)
      }
      .width('100%').height('100%')
      .bindSheet(this.sheetShown, this.editSheet(), this.sheetOptionsValue)
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onBackPressed((): boolean => {
        if (this.sheetShown) { this.closeSheet(); return true; }
        this.stack.pop('back');
        return true;
      })
  }
}
