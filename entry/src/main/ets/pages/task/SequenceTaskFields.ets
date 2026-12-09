import { LengthMetrics } from '@kit.ArkUI';
import { EVERY_DAY_SCHEDULE, type ScheduleSpec } from '../../domain/Schedule';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { scheduleSummary } from '../../presentation/ScheduleForm';
import {
  duplicateNameHint, FieldError, largeNumberHint, SequenceForm, startDateText, targetHint, TaskField
} from '../../presentation/TaskForm';
import { Icon, ICON_CHEVRON } from '../Icon';
import { FieldLabel, FieldNote, FormField, MoreSettingsRow } from '../form/FormParts';
import { expandEffect } from '../Motion';
import type { ScripturePickResult } from '../scripture/ScripturePickPage';
import {
  FIELD_HEIGHT, FS_NOTE, FS_VALUE, RADIUS_FIELD, SPACE_M, SPACE_S, SPACE_XS
} from '../Theme';

/** 顺序表单只展示输入；经典选择、自动名称与进度状态都由新建页持有。 */
@ComponentV2
export struct SequenceTaskFields {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param form: SequenceForm;
  @Param selection: ScripturePickResult | null = null;
  @Param today: string = '';
  @Param names: string[] = [];
  @Param errors: FieldError[] = [];
  @Param more: boolean = false;
  @Param editMode: boolean = false;
  @Param baselineDirty: boolean = false;
  @Param startNote: string | null = null;
  @Param schedule: ScheduleSpec = EVERY_DAY_SCHEDULE;
  @Param scheduleNote: string | null = null;
  @Event onInput: (field: string, value: string) => void = (field: string, value: string): void => {};
  @Event onPick: () => void = (): void => {};
  @Event onMore: () => void = (): void => {};
  @Event onSchedule: () => void = (): void => {};
  @Event onStartDate: () => void = (): void => {};

  private errorFor(field: TaskField): string | null {
    const found = this.errors.find((error: FieldError): boolean => error.field === field);
    return found === undefined ? null : found.message;
  }

  @Builder
  moreSettings(): void {
    Column() {
      FieldLabel({ title: '长期目标', optional: true })
      FormField({ fieldId: 'task-long-goal', text: this.form.longGoal, placeholder: '如 3', numeric: true, suffix: '部', onInput: (value: string): void => {
        this.onInput('longGoal', value);
      } })
      FieldNote({ text: this.errorFor('longGoal') === null ? largeNumberHint(this.form.longGoal, '部') : null, tone: 'HELP' })
      FieldNote({ text: this.errorFor('longGoal'), tone: 'ERROR' })
    }
    .alignItems(HorizontalAlign.Start)
    .margin({ bottom: SPACE_M })

    Column() {
      FieldLabel({ title: '使用前进度', bottomGap: SPACE_S })
      Flex({ direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
        alignItems: ItemAlign.Start, space: { main: LengthMetrics.vp(SPACE_M) } }) {
        Column() {
          Text('已完成').fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: SPACE_XS })
          FormField({ fieldId: 'task-baseline-books', text: this.form.baselineBooks, placeholder: '0', numeric: true, suffix: '部', onInput: (value: string): void => {
            this.onInput('baselineBooks', value);
          } })
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
        .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
        Column() {
          Text('这一轮已读').fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: SPACE_XS })
          FormField({ fieldId: 'task-baseline-progress', text: this.form.baselineProgress, placeholder: '0', numeric: true, suffix: this.form.segmentUnit, onInput: (value: string): void => {
            this.onInput('baselineProgress', value);
          } })
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
        .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
      }.width('100%')
      FieldNote({ text: `这一轮还没开始填 0（从第1${this.form.segmentUnit}起）`, tone: 'HELP' })
      FieldNote({ text: this.errorFor('baseline'), tone: 'ERROR' })
      if (this.editMode && this.baselineDirty && this.errorFor('baseline') === null) {
        FieldNote({ text: '点底部“保存”时将核对对已有记录的影响', tone: 'INFO' })
      }
    }
    .alignItems(HorizontalAlign.Start)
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
  }

  build() {
    Column() {
      Column() {
        FieldLabel({ title: '经典' })
        Row({ space: SPACE_S }) {
          Text(this.selection === null ? '选择经典' : `${this.selection.title} · ${this.form.chapterCount} ${this.form.segmentUnit}`)
            .fontSize(FS_VALUE)
            .fontColor(this.selection === null ? $r('app.color.placeholder') : $r('app.color.text'))
            .flexGrow(1).flexShrink(1)
          if (!this.editMode) {
            Icon({ path: ICON_CHEVRON, iconSize: 18, color: $r('app.color.muted') }).flexShrink(0)
          }
        }
        .id('task-scripture')
        .width('100%')
        .constraintSize({ minHeight: FIELD_HEIGHT })
        .padding({ left: this.editMode ? 0 : 14, right: this.editMode ? 0 : 14, top: 12, bottom: 12 })
        .backgroundColor(Color.Transparent)
        .border({ width: this.editMode ? 0 : 0.5, color: $r('app.color.control'), radius: RADIUS_FIELD })
        .onClick((): void => { if (!this.editMode) this.onPick(); })
        FieldNote({ text: this.errorFor('scripture'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Column() {
        FieldLabel({ title: '名称' })
        FormField({ fieldId: 'task-name', text: this.form.name, placeholder: '选经典后自动填入，可修改', numeric: false, suffix: '', onInput: (value: string): void => {
          this.onInput('name', value);
        } })
        FieldNote({ text: this.errorFor('name'), tone: 'ERROR' })
        FieldNote({ text: duplicateNameHint(this.form.name, this.names), tone: 'INFO' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Column() {
        FieldLabel({ title: '每日目标', optional: true })
        FormField({ fieldId: 'task-target', text: this.form.dailyTarget, placeholder: '不填则不设目标', numeric: true, suffix: this.form.segmentUnit, onInput: (value: string): void => {
          this.onInput('dailyTarget', value);
        } })
        FieldNote({ text: targetHint(this.form.dailyTarget, this.form.segmentUnit, []), tone: 'INK' })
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

      MoreSettingsRow({ expanded: this.more, note: '长期目标、使用前进度、开始日期', onToggle: (): void => this.onMore() })

      if (this.more) {
        Column() { this.moreSettings() }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}
