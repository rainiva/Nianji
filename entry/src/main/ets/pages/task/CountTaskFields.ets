import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { LengthMetrics } from '@kit.ArkUI';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import {
  duplicateNameHint, FieldError, startDateText, SubtaskRow, subtaskSumHint, targetHint, TaskField, TaskForm, UNIT_CHOICES
} from '../../presentation/TaskForm';
import { Icon, ICON_CLOSE, ICON_PLUS } from '../Icon';
import { expandAnimation, expandEffect, ExpandChevron } from '../Motion';
import { FieldNote, FormField, OutlineWideButton, UnitChip } from '../form/FormParts';
import {
  FIELD_HEIGHT, FS_NAME, FS_NOTE, FS_VALUE, MIN_TOUCH, RADIUS_FIELD, SPACE_M, SPACE_S, SPACE_XS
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
  @Event onInput: (field: TaskField, value: string) => void = (field: TaskField, value: string): void => {};
  @Event onUnit: (custom: boolean, unit: string) => void = (custom: boolean, unit: string): void => {};
  @Event onMore: () => void = (): void => {};
  @Event onAddRow: () => void = (): void => {};
  @Event onRemoveRow: (id: number) => void = (id: number): void => {};
  @Event onRowInput: (id: number, field: string, value: string) => void =
    (id: number, field: string, value: string): void => {};
  @Event onStartDate: () => void = (): void => {};

  private errorFor(field: TaskField): string | null {
    const found = this.errors.find((error: FieldError): boolean => error.field === field);
    return found === undefined ? null : found.message;
  }

  @Builder
  label(text: string): void {
    Text(text).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: SPACE_XS })
  }

  @Builder
  moreSettings(): void {
    if (!this.fixed) {
      Column() {
        this.label('子任务（选填）') // 合计须等于每日目标的规则由加子项后的实时核对给出
        ForEach(this.form.subtasks, (row: CountFormRow, index: number): void => {
          Flex({ direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
            alignItems: ItemAlign.Start, space: { main: LengthMetrics.vp(SPACE_S) } }) {
            Column() {
              FormField({ fieldId: `subtask-name-${index}`, text: row.name, placeholder: '子项名称', numeric: false, suffix: '', onInput: (value: string): void => {
                this.onRowInput(row.id, 'name', value);
              } })
            }
            .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
            .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
            Column() {
              FormField({ fieldId: `subtask-target-${index}`, text: row.target, placeholder: '目标', numeric: true, suffix: '', onInput: (value: string): void => {
                this.onRowInput(row.id, 'target', value);
              } })
            }
            .width(stackedAt(this.textScale.fontScale) ? '100%' : 96)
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
        FieldNote({ text: subtaskSumHint(this.form.dailyTarget, this.form.subtasks), tone: 'HELP' })
        FieldNote({ text: this.errorFor('subtasks'), tone: 'ERROR' })
        OutlineWideButton({ label: '添加子项', icon: ICON_PLUS, buttonId: 'subtask-add',
          onTap: (): void => { this.getUIContext().animateTo(expandAnimation(), (): void => this.onAddRow()); } })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })
    }

    Flex({ direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
      alignItems: ItemAlign.Start, space: { main: LengthMetrics.vp(SPACE_S) } }) {
      Column() {
        this.label('长期目标（选填）')
        FormField({ fieldId: 'task-long-goal', text: this.form.longGoal, placeholder: '如 10,000', numeric: true, suffix: this.form.unit, onInput: (value: string): void => {
          this.onInput('longGoal', value);
        } })
        FieldNote({ text: this.errorFor('longGoal'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
      .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
      Column() {
        this.label('使用前累计')
        FormField({ fieldId: 'task-baseline', text: this.form.baseline, placeholder: '0', numeric: true, suffix: this.form.unit, onInput: (value: string): void => {
          this.onInput('baseline', value);
        } })
        FieldNote({ text: this.errorFor('baseline'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
      .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
    }.width('100%')
    .margin({ bottom: SPACE_M })

    Column() {
      this.label('开始日期')
      Row() {
        Text(this.form.activeFrom === '' ? '' : startDateText(this.form.activeFrom, this.today))
          .fontSize(FS_VALUE).fontColor($r('app.color.text'))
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
        this.label('名称')
        FormField({ fieldId: 'task-name', text: this.form.name, placeholder: '如：念佛', numeric: false, suffix: '', onInput: (value: string): void => {
          this.onInput('name', value);
        } })
        FieldNote({ text: this.errorFor('name'), tone: 'ERROR' })
        FieldNote({ text: duplicateNameHint(this.form.name, this.names), tone: 'HELP' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Column() {
        this.label('单位')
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
        .margin({ bottom: SPACE_S })
        if (this.customUnit) {
          FormField({ fieldId: 'task-unit', text: this.form.unit, placeholder: '填写单位', numeric: false, suffix: '', onInput: (value: string): void => {
            this.onInput('unit', value);
          } }).transition(expandEffect())
        }
        FieldNote({ text: this.errorFor('unit'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Column() {
        this.label('每日目标（选填）')
        FormField({ fieldId: 'task-target', text: this.form.dailyTarget, placeholder: '不填则不设目标', numeric: true, suffix: this.form.unit, onInput: (value: string): void => {
          this.onInput('dailyTarget', value);
        } })
        FieldNote({ text: targetHint(this.form.dailyTarget, this.form.unit, this.form.subtasks), tone: 'INK' })
        FieldNote({ text: this.errorFor('dailyTarget'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Row() {
        Column({ space: SPACE_XS }) {
          Text('更多设置').fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
          // 只在收起时预告里面有什么；展开后各项就在下面，不再重复
          if (!this.more) {
            Text(this.fixed ? '长期目标、使用前累计、开始日期' : '长期目标、子任务、使用前累计、开始日期')
              .fontSize(FS_NOTE).fontColor($r('app.color.muted')).transition(expandEffect())
          }
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
        .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
        ExpandChevron({ expanded: this.more })
      }
      .id('task-more')
      .width('100%')
      .constraintSize({ minHeight: MIN_TOUCH })
      .padding({ top: 8, bottom: 8 })
      .accessibilityGroup(true)
      .accessibilityText(this.more ? '更多设置，已展开' : '更多设置，已收起')
      .onClick((): void => { this.getUIContext().animateTo(expandAnimation(), (): void => this.onMore()); })

      if (this.more) {
        Column() { this.moreSettings() }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}
