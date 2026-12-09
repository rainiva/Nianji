import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { LengthMetrics } from '@kit.ArkUI';
import { EVERY_DAY_SCHEDULE, type ScheduleSpec } from '../../domain/Schedule';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { scheduleSummary } from '../../presentation/ScheduleForm';
import {
  duplicateNameHint, FieldError, largeNumberHint, startDateText, SubtaskRow, SubtaskSumState, subtaskSumState,
  targetHint, TaskField, TaskForm, UNIT_CHOICES
} from '../../presentation/TaskForm';
import { Icon, ICON_CHEVRON, ICON_CLOSE, ICON_PLUS } from '../Icon';
import { expandAnimation, expandEffect } from '../Motion';
import {
  FieldLabel, FieldNote, FormField, MoreSettingsRow, NoteTone, OutlineCompactButton, UnitChip
} from '../form/FormParts';
import {
  FIELD_HEIGHT, FS_VALUE, MIN_TOUCH, RADIUS_FIELD, SPACE_M, SPACE_S
} from '../Theme';

export interface CountFormRow extends SubtaskRow {
  id: number;
}

export interface CountFieldsForm extends TaskForm {
  subtasks: CountFormRow[];
}

/** 只摆放字段并回传输入；表单和子项身份由页面持有，切换类型不丢输入。 */
@ComponentV2
export struct CountTaskFields {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param form: CountFieldsForm;
  @Param today: string = '';
  @Param names: string[] = [];
  @Param errors: FieldError[] = [];
  @Param customUnit: boolean = false;
  @Param more: boolean = false;
  @Param fixed: boolean = false;
  @Param startNote: string | null = null;
  @Param schedule: ScheduleSpec = EVERY_DAY_SCHEDULE;
  @Param scheduleNote: string | null = null;
  @Event onInput: (field: TaskField, value: string) => void = (field: TaskField, value: string): void => {};
  @Event onUnit: (custom: boolean, unit: string) => void = (custom: boolean, unit: string): void => {};
  @Event onMore: () => void = (): void => {};
  @Event onSchedule: () => void = (): void => {};
  @Event onAddRow: () => void = (): void => {};
  @Event onRemoveRow: (id: number) => void = (id: number): void => {};
  @Event onRowInput: (id: number, field: string, value: string) => void =
    (id: number, field: string, value: string): void => {};
  @Event onStartDate: () => void = (): void => {};

  private errorFor(field: TaskField): string | null {
    const found = this.errors.find((error: FieldError): boolean => error.field === field);
    return found === undefined ? null : found.message;
  }

  private subtaskTone(state: SubtaskSumState | null): NoteTone {
    if (state === null) return 'HELP';
    if (state.tone === 'MATCH') return 'INK';
    if (state.tone === 'OVER') return 'ERROR';
    return 'INFO';
  }

  @Builder
  moreSettings(): void {
    Flex({ direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
      alignItems: ItemAlign.Start, space: { main: LengthMetrics.vp(SPACE_M) } }) {
      Column() {
        FieldLabel({ title: '长期目标', optional: true })
        FormField({ fieldId: 'task-long-goal', text: this.form.longGoal, placeholder: this.fixed ? '如 100' : '如 10000', numeric: true, suffix: this.form.unit, onInput: (value: string): void => {
          this.onInput('longGoal', value);
        } })
        FieldNote({ text: this.errorFor('longGoal') === null ? largeNumberHint(this.form.longGoal, this.form.unit) : null, tone: 'HELP' })
        FieldNote({ text: this.errorFor('longGoal'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
      .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
      Column() {
        FieldLabel({ title: '使用前累计' })
        FormField({ fieldId: 'task-baseline', text: this.form.baseline, placeholder: '0', numeric: true, suffix: this.form.unit, onInput: (value: string): void => {
          this.onInput('baseline', value);
        } })
        FieldNote({ text: this.errorFor('baseline') === null ? largeNumberHint(this.form.baseline, this.form.unit) : null, tone: 'HELP' })
        FieldNote({ text: this.errorFor('baseline'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
      .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
    }.width('100%')
    .margin({ bottom: SPACE_M })

    Column() {
      FieldLabel({ title: '开始日期' })
      Row({ space: SPACE_S }) {
        Text(this.form.activeFrom === '' ? '' : startDateText(this.form.activeFrom, this.today))
          .fontSize(FS_VALUE).fontColor($r('app.color.text'))
          .flexGrow(1).flexShrink(1)
        Icon({ path: ICON_CHEVRON, iconSize: 18, color: $r('app.color.muted') }).flexShrink(0)
      }
      .id('task-start')
      .width('100%')
      .height(FIELD_HEIGHT)
      .padding({ left: 14, right: 14 })
      .backgroundColor(Color.Transparent)
      .border({ width: 0.5, color: $r('app.color.control'), radius: RADIUS_FIELD })
      .onClick((): void => this.onStartDate())
      FieldNote({ text: '可以提前，用于补记建日课之前的日子', tone: 'HELP' })
      FieldNote({ text: this.startNote, tone: 'HELP' })
      FieldNote({ text: this.errorFor('activeFrom'), tone: 'ERROR' })
    }
    .alignItems(HorizontalAlign.Start)
    .margin({ bottom: SPACE_M })

    if (!this.fixed) {
      Column() {
        FieldLabel({ title: '子项', optional: true }) // 合计须等于每日目标的规则由加子项后的实时核对给出
        ForEach(this.form.subtasks, (row: CountFormRow, index: number): void => {
          Flex({ direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
            alignItems: ItemAlign.Start, space: { main: LengthMetrics.vp(SPACE_M) } }) {
            Column() {
              FormField({ fieldId: `subtask-name-${index}`, text: row.name, placeholder: '子项名称', numeric: false, suffix: '', onInput: (value: string): void => {
                this.onRowInput(row.id, 'name', value);
              } })
            }
            .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
            .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
            Column() {
              FormField({ fieldId: `subtask-target-${index}`, text: row.target, placeholder: '目标', numeric: true, suffix: this.form.unit, onInput: (value: string): void => {
                this.onRowInput(row.id, 'target', value);
              } })
            }
            .width(stackedAt(this.textScale.fontScale) ? '100%' : 112)
            Button({ type: ButtonType.Circle }) {
              Icon({ path: ICON_CLOSE, color: $r('app.color.muted') })
            }
            .width(MIN_TOUCH)
            .height(MIN_TOUCH)
            .backgroundColor(Color.Transparent)
            .accessibilityText('删除这项')
            .onClick((): void => { this.getUIContext().animateTo(expandAnimation(), (): void => this.onRemoveRow(row.id)); })
          }
          .width('100%')
          .margin({ bottom: SPACE_S })
          .transition(expandEffect())
        }, (row: CountFormRow): string => `${row.id}`)
        FieldNote({
          text: subtaskSumState(this.form.dailyTarget, this.form.subtasks)?.text ?? null,
          tone: this.subtaskTone(subtaskSumState(this.form.dailyTarget, this.form.subtasks)),
        })
        FieldNote({ text: this.errorFor('subtasks'), tone: 'ERROR' })
        OutlineCompactButton({ label: '添加子项', icon: ICON_PLUS, buttonId: 'subtask-add',
          onTap: (): void => { this.getUIContext().animateTo(expandAnimation(), (): void => this.onAddRow()); } })
          .margin({ top: SPACE_S })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })
    }
  }

  build() {
    Column() {
      Column() {
        FieldLabel({ title: '名称' })
        FormField({ fieldId: 'task-name', text: this.form.name, placeholder: this.fixed ? '选品后自动填入，可修改' : '如：念佛', numeric: false, suffix: '', onInput: (value: string): void => {
          this.onInput('name', value);
        } })
        FieldNote({ text: this.errorFor('name'), tone: 'ERROR' })
        FieldNote({ text: duplicateNameHint(this.form.name, this.names), tone: 'INFO' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Column() {
        FieldLabel({ title: '单位' })
        Flex({ wrap: FlexWrap.Wrap, space: { main: LengthMetrics.vp(SPACE_S), cross: LengthMetrics.vp(8) } }) {
          ForEach(UNIT_CHOICES, (choice: string, index: number): void => {
            UnitChip({ label: choice, chipId: `task-unit-${index}`, selected: !this.customUnit && this.form.unit === choice, onSelect: (): void => {
              this.getUIContext().animateTo(expandAnimation(), (): void => this.onUnit(false, choice));
            } })
          }, (choice: string): string => choice)
          UnitChip({ label: '自填', chipId: 'task-unit-custom', selected: this.customUnit, onSelect: (): void => {
            this.getUIContext().animateTo(expandAnimation(), (): void => this.onUnit(true, ''));
          } })
        }
        if (this.customUnit) {
          FormField({ fieldId: 'task-unit', text: this.form.unit, placeholder: '填写单位', numeric: false, suffix: '', onInput: (value: string): void => {
            this.onInput('unit', value);
          } }).transition(expandEffect()).margin({ top: SPACE_S })
        }
        FieldNote({ text: this.errorFor('unit'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Column() {
        FieldLabel({ title: '每日目标', optional: true })
        FormField({ fieldId: 'task-target', text: this.form.dailyTarget, placeholder: '不填则不设目标', numeric: true, suffix: this.form.unit, onInput: (value: string): void => {
          this.onInput('dailyTarget', value);
        } })
        FieldNote({ text: targetHint(this.form.dailyTarget, this.form.unit, this.form.subtasks), tone: 'INK' })
        FieldNote({ text: this.errorFor('dailyTarget'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Column() {
        FieldLabel({ title: '重复周期' })
        Row({ space: SPACE_S }) {
          Text(scheduleSummary(this.schedule))
            .fontSize(FS_VALUE).fontColor($r('app.color.text'))
            .flexGrow(1).flexShrink(1)
          Icon({ path: ICON_CHEVRON, iconSize: 18, color: $r('app.color.muted') }).flexShrink(0)
        }
        .id('task-schedule')
        .width('100%')
        .constraintSize({ minHeight: FIELD_HEIGHT })
        .padding({ left: 14, right: 14, top: 10, bottom: 10 })
        .backgroundColor(Color.Transparent)
        .border({ width: 0.5, color: $r('app.color.control'), radius: RADIUS_FIELD })
        .onClick((): void => this.onSchedule())
        FieldNote({ text: this.scheduleNote, tone: 'INFO' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      MoreSettingsRow({ expanded: this.more, note: this.fixed ? '长期目标、使用前累计、开始日期' : '长期目标、使用前累计、开始日期、子项', onToggle: (): void => this.onMore() })

      if (this.more) {
        Column() { this.moreSettings() }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}
