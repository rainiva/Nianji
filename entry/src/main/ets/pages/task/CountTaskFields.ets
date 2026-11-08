import { LengthMetrics } from '@kit.ArkUI';
import {
  duplicateNameHint, FieldError, startDateText, SubtaskRow, subtaskSumHint, targetHint, TaskField, TaskForm, UNIT_CHOICES
} from '../../presentation/TaskForm';
import { Icon, ICON_CLOSE, ICON_COLLAPSE, ICON_EXPAND } from '../Icon';
import { FieldNote, FormField, UnitChip } from '../form/FormParts';
import {
  BUTTON_HEIGHT, FIELD_HEIGHT, FS_BODY, FS_NOTE, FS_VALUE, MIN_TOUCH, RADIUS_FIELD, TOUCH_REGION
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
    Text(text).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: 6 })
  }

  @Builder
  moreSettings(): void {
    if (!this.fixed) {
      Column() {
        this.label('子任务（各子项目标之和须等于每日目标）')
        ForEach(this.form.subtasks, (row: CountFormRow, index: number): void => {
          Row({ space: 8 }) {
            Column() {
              FormField({ fieldId: `subtask-name-${index}`, text: row.name, placeholder: '子项名称', numeric: false, suffix: '', onInput: (value: string): void => {
                this.onRowInput(row.id, 'name', value);
              } })
            }
            .layoutWeight(1)
            Column() {
              FormField({ fieldId: `subtask-target-${index}`, text: row.target, placeholder: '目标', numeric: true, suffix: '', onInput: (value: string): void => {
                this.onRowInput(row.id, 'target', value);
              } })
            }
            .width(96)
            Button({ type: ButtonType.Circle }) {
              Icon({ path: ICON_CLOSE, color: $r('app.color.muted') })
            }
            .width(MIN_TOUCH)
            .height(MIN_TOUCH)
            .backgroundColor(Color.Transparent)
            .accessibilityText('删除这项')
            .onClick((): void => this.onRemoveRow(row.id))
          }
          .width('100%')
          .margin({ bottom: 8 })
        }, (row: CountFormRow): string => `${row.id}`)
        FieldNote({ text: subtaskSumHint(this.form.dailyTarget, this.form.subtasks), tone: 'HELP' })
        FieldNote({ text: this.errorFor('subtasks'), tone: 'ERROR' })
        Button('＋ 添加子项')
          .id('subtask-add')
          .height(BUTTON_HEIGHT)
          .padding({ left: 0, right: 8 })
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.ink'))
          .backgroundColor(Color.Transparent)
          .responseRegion(TOUCH_REGION)
          .onClick((): void => this.onAddRow())
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: 16 })
    }

    Row({ space: 12 }) {
      Column() {
        this.label('长期目标（选填）')
        FormField({ fieldId: 'task-long-goal', text: this.form.longGoal, placeholder: '如 10,000', numeric: true, suffix: this.form.unit, onInput: (value: string): void => {
          this.onInput('longGoal', value);
        } })
        FieldNote({ text: this.errorFor('longGoal'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Column() {
        this.label('使用前累计')
        FormField({ fieldId: 'task-baseline', text: this.form.baseline, placeholder: '0', numeric: true, suffix: this.form.unit, onInput: (value: string): void => {
          this.onInput('baseline', value);
        } })
        FieldNote({ text: this.errorFor('baseline'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .alignItems(VerticalAlign.Top)
    .margin({ bottom: 16 })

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
      .backgroundColor($r('app.color.surface'))
      .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_FIELD })
      .onClick((): void => this.onStartDate())
      FieldNote({ text: '可以提前，用于补记建日课之前的日子', tone: 'HELP' })
      FieldNote({ text: this.startNote, tone: 'HELP' })
      FieldNote({ text: this.errorFor('activeFrom'), tone: 'ERROR' })
    }
    .alignItems(HorizontalAlign.Start)
    .margin({ bottom: 16 })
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
      .margin({ bottom: 16 })

      Column() {
        this.label('单位')
        Flex({ wrap: FlexWrap.Wrap, space: { main: LengthMetrics.vp(8), cross: LengthMetrics.vp(8) } }) {
          ForEach(UNIT_CHOICES, (choice: string, index: number): void => {
            UnitChip({ label: choice, chipId: `task-unit-${index}`, selected: !this.customUnit && this.form.unit === choice, onSelect: (): void => {
              this.onUnit(false, choice);
            } })
          }, (choice: string): string => choice)
          UnitChip({ label: '自填', chipId: 'task-unit-custom', selected: this.customUnit, onSelect: (): void => {
            this.onUnit(true, '');
          } })
        }
        .margin({ bottom: 8 })
        if (this.customUnit) {
          FormField({ fieldId: 'task-unit', text: this.form.unit, placeholder: '填写单位', numeric: false, suffix: '', onInput: (value: string): void => {
            this.onInput('unit', value);
          } })
        }
        FieldNote({ text: this.errorFor('unit'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: 16 })

      Column() {
        this.label('每日目标（选填）')
        FormField({ fieldId: 'task-target', text: this.form.dailyTarget, placeholder: '不填则不设目标', numeric: true, suffix: this.form.unit, onInput: (value: string): void => {
          this.onInput('dailyTarget', value);
        } })
        FieldNote({ text: targetHint(this.form.dailyTarget, this.form.unit, this.form.subtasks), tone: 'INK' })
        FieldNote({ text: this.errorFor('dailyTarget'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: 16 })

      Row() {
        Column({ space: 2 }) {
          Text('更多设置').fontSize(FS_BODY).fontColor($r('app.color.text'))
          Text(this.fixed ? '长期目标、使用前累计、开始日期' : '长期目标、子任务、使用前累计、开始日期')
            .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
        Icon({ path: this.more ? ICON_COLLAPSE : ICON_EXPAND, iconSize: 18, color: $r('app.color.text') })
      }
      .id('task-more')
      .width('100%')
      .constraintSize({ minHeight: 56 })
      .margin({ top: 4, bottom: 14 })
      .border({ width: { top: 1, bottom: 1 }, color: $r('app.color.rule') })
      .accessibilityGroup(true)
      .accessibilityText(this.more ? '更多设置，已展开' : '更多设置，已收起')
      .onClick((): void => this.onMore())

      if (this.more) {
        this.moreSettings()
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}
