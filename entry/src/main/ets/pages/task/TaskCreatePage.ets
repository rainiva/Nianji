import { LengthMetrics } from '@kit.ArkUI';
import type { TaskRecord } from '../../application/TaskRepository';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { localDate } from '../../presentation/Format';
import {
  buildNewTask, duplicateNameHint, FieldError, startDateText, SubtaskRow, subtaskSumHint, targetHint, TaskField, TaskForm,
  taskErrorField, UNIT_CHOICES
} from '../../presentation/TaskForm';
import { Icon, ICON_BACK, ICON_CLOSE, ICON_COLLAPSE, ICON_EXPAND } from '../Icon';
import {
  BUTTON_HEIGHT, FIELD_HEIGHT, FONT_KAI, FS_BODY, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH, RADIUS_FIELD,
  RADIUS_PILL, TOUCH_REGION, WIDE_BUTTON_HEIGHT
} from '../Theme';

type NoteTone = 'HELP' | 'INK' | 'ERROR';

/** 字段下方的一行小字；text 为 null 时不显示。用子组件而不是带参数的 @Builder：按值传给 @Builder 的参数变了不会刷新界面（2026-11-06 设备实测）。 */
@ComponentV2
struct FieldNote {
  @Param text: string | null = null;
  @Param tone: NoteTone = 'HELP';

  build() {
    Column() {
      if (this.text !== null) {
        Text(this.text)
          .fontSize(FS_NOTE)
          .fontColor(this.tone === 'ERROR' ? $r('app.color.danger') : (this.tone === 'INK' ? $r('app.color.ink') : $r('app.color.muted')))
          .margin({ top: 6 })
      }
    }
    .alignItems(HorizontalAlign.Start)
  }
}

@ComponentV2
struct UnitChip {
  @Require @Param label: string;
  @Require @Param chipId: string;
  @Param selected: boolean = false;
  @Event onSelect: () => void = (): void => {};

  build() {
    Button(this.label)
      .id(this.chipId)
      .type(ButtonType.Capsule)
      .height(BUTTON_HEIGHT)
      .padding({ left: 14, right: 14 })
      .fontSize(FS_BODY)
      .fontWeight(this.selected ? FontWeight.Medium : FontWeight.Normal)
      .fontColor(this.selected ? $r('app.color.ink') : $r('app.color.text'))
      .backgroundColor(this.selected ? $r('app.color.ink_soft') : $r('app.color.surface'))
      .border({ width: 1, color: this.selected ? $r('app.color.ink') : $r('app.color.control'), radius: RADIUS_PILL })
      .responseRegion(TOUCH_REGION)
      .accessibilityText(this.selected ? `${this.label}，已选中` : this.label)
      .onClick((): void => this.onSelect())
  }
}

// 输入框外观：面板底色、控件灰边框、12 圆角；suffix 为框内右侧的单位。
@ComponentV2
struct FormField {
  @Require @Param fieldId: string;
  @Param text: string = '';
  @Param placeholder: string = '';
  @Param numeric: boolean = false;
  @Param suffix: string = '';
  @Event onInput: (value: string) => void = (value: string): void => {};

  build() {
    Row() {
      TextInput({ text: this.text, placeholder: this.placeholder })
        .id(this.fieldId)
        .type(this.numeric ? InputType.Number : InputType.Normal)
        .fontSize(FS_VALUE)
        .backgroundColor(Color.Transparent)
        .padding(0)
        .layoutWeight(1)
        .height('100%')
        .onChange((value: string): void => this.onInput(value))
      if (this.suffix !== '') {
        Text(this.suffix).fontSize(FS_BODY).fontColor($r('app.color.muted')).margin({ left: 8 })
      }
    }
    .height(FIELD_HEIGHT)
    .padding({ left: 14, right: 14 })
    .backgroundColor($r('app.color.surface'))
    .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_FIELD })
  }
}

/** 页面上的一行子项；id 只用作列表的 key，删除中间一行时其余行的输入不串位。 */
@ObservedV2
class FormRow implements SubtaskRow {
  readonly id: number;
  @Trace name: string = '';
  @Trace target: string = '';

  constructor(id: number) {
    this.id = id;
  }
}

/**
 * 新建普通日课（整页，保存为底部通栏）。名称、单位、每日目标在上；长期目标、子任务、使用前累计与开始日期收在“更多设置”。
 * 每日目标下方实时显示圈数，子项逐行核对合计；字段错误就地提示。
 */
@ComponentV2
export struct TaskCreatePage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local today: string = '';
  @Local names: string[] = [];
  @Local name: string = '';
  @Local unit: string = '';
  @Local customUnit: boolean = false;
  @Local dailyTarget: string = '';
  @Local longGoal: string = '';
  @Local baseline: string = '';
  @Local activeFrom: string = '';
  @Local rows: FormRow[] = [];
  @Local more: boolean = false;
  @Local errors: FieldError[] = [];
  @Local failure: string | null = null;
  @Local busy: boolean = false;
  private nextRowId: number = 0;

  aboutToAppear(): void {
    this.load();
  }

  private async load(): Promise<void> {
    try {
      const services = await appServices();
      this.today = await services.settings.today();
      this.activeFrom = this.today;
      this.names = (await services.tasks.listTasks()).map((task: TaskRecord): string => task.definition.name);
    } catch (error) {
      this.failure = errorMessage(error as Error, 'LOAD');
    }
  }

  private form(): TaskForm {
    const form: TaskForm = {
      name: this.name, unit: this.unit, dailyTarget: this.dailyTarget, longGoal: this.longGoal, baseline: this.baseline,
      activeFrom: this.activeFrom, subtasks: this.rows,
    };
    return form;
  }

  private errorFor(field: TaskField): string | null {
    const found = this.errors.find((error: FieldError): boolean => error.field === field);
    return found === undefined ? null : found.message;
  }

  private addRow(): void {
    this.rows = this.rows.concat([new FormRow(this.nextRowId++)]);
  }

  private removeRow(row: FormRow): void {
    this.rows = this.rows.filter((other: FormRow): boolean => other.id !== row.id);
  }

  private pickStartDate(): void {
    const parts = this.activeFrom.split('-').map((part: string): number => Number(part));
    const todayParts = this.today.split('-').map((part: string): number => Number(part));
    this.getUIContext().showDatePickerDialog({
      start: new Date(2000, 0, 1),
      end: new Date(todayParts[0], todayParts[1] - 1, todayParts[2]),
      selected: new Date(parts[0], parts[1] - 1, parts[2]),
      onDateAccept: (value: Date): void => {
        this.activeFrom = localDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
      },
    });
  }

  private async save(): Promise<void> {
    if (this.busy) return;
    const result = buildNewTask(this.form());
    this.errors = result.errors;
    this.failure = null;
    if (result.task === null) {
      if (result.errors.some((error: FieldError): boolean => error.field !== 'dailyTarget')) this.more = true;
      return;
    }
    this.busy = true;
    try {
      const services = await appServices();
      await services.tasks.createTask(result.task);
      this.stack.pop('created');
    } catch (error) {
      const field = taskErrorField(error as Error, result.task.goal.subtasks.length > 0);
      const message = errorMessage(error as Error, 'TASK');
      if (field === null) {
        this.failure = message;
      } else {
        const fieldError: FieldError = { field: field, message: message };
        this.errors = [fieldError];
        if (field !== 'name' && field !== 'unit' && field !== 'dailyTarget') this.more = true;
      }
    } finally {
      this.busy = false;
    }
  }

  @Builder
  label(text: string): void {
    Text(text).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: 6 })
  }

  @Builder
  moreSettings(): void {
    Column() {
      this.label('子任务（各子项目标之和须等于每日目标）')
      ForEach(this.rows, (row: FormRow, index: number): void => {
        Row({ space: 8 }) {
          Column() {
            FormField({ fieldId: `subtask-name-${index}`, text: row.name, placeholder: '子项名称', numeric: false, suffix: '', onInput: (value: string): void => {
              row.name = value;
            } })
          }
          .layoutWeight(1)
          Column() {
            FormField({ fieldId: `subtask-target-${index}`, text: row.target, placeholder: '目标', numeric: true, suffix: '', onInput: (value: string): void => {
              row.target = value;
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
          .onClick((): void => this.removeRow(row))
        }
        .width('100%')
        .margin({ bottom: 8 })
      }, (row: FormRow): string => `${row.id}`)
      FieldNote({ text: subtaskSumHint(this.dailyTarget, this.rows), tone: 'HELP' })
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
        .onClick((): void => this.addRow())
    }
    .alignItems(HorizontalAlign.Start)
    .margin({ bottom: 16 })

    Row({ space: 12 }) {
      Column() {
        this.label('长期目标（选填）')
        FormField({ fieldId: 'task-long-goal', text: this.longGoal, placeholder: '如 10,000', numeric: true, suffix: this.unit, onInput: (value: string): void => {
          this.longGoal = value;
        } })
        FieldNote({ text: this.errorFor('longGoal'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Column() {
        this.label('使用前累计')
        FormField({ fieldId: 'task-baseline', text: this.baseline, placeholder: '0', numeric: true, suffix: this.unit, onInput: (value: string): void => {
          this.baseline = value;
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
        Text(this.activeFrom === '' ? '' : startDateText(this.activeFrom, this.today))
          .fontSize(FS_VALUE).fontColor($r('app.color.text'))
      }
      .id('task-start')
      .width('100%')
      .height(FIELD_HEIGHT)
      .padding({ left: 14, right: 14 })
      .backgroundColor($r('app.color.surface'))
      .border({ width: 1, color: $r('app.color.control'), radius: RADIUS_FIELD })
      .onClick((): void => this.pickStartDate())
      FieldNote({ text: '可以提前，用于补记建日课之前的日子', tone: 'HELP' })
      FieldNote({ text: this.errorFor('activeFrom'), tone: 'ERROR' })
    }
    .alignItems(HorizontalAlign.Start)
    .margin({ bottom: 16 })
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: 4 }) {
          Button({ type: ButtonType.Circle }) {
            Icon({ path: ICON_BACK, color: $r('app.color.ink') })
          }
          .width(MIN_TOUCH)
          .height(MIN_TOUCH)
          .backgroundColor(Color.Transparent)
          .accessibilityText('返回')
          .onClick((): void => {
            this.stack.pop();
          })
          Text('新建日课').fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }
        .width('100%')
        .padding({ left: 12, right: 12, top: 4, bottom: 8 })

        Scroll() {
          Column() {
            Column() {
              this.label('名称')
              FormField({ fieldId: 'task-name', text: this.name, placeholder: '如：念佛', numeric: false, suffix: '', onInput: (value: string): void => {
                this.name = value;
              } })
              FieldNote({ text: this.errorFor('name'), tone: 'ERROR' })
              FieldNote({ text: duplicateNameHint(this.name, this.names), tone: 'HELP' })
            }
            .alignItems(HorizontalAlign.Start)
            .margin({ bottom: 16 })

            Column() {
              this.label('单位')
              Flex({ wrap: FlexWrap.Wrap, space: { main: LengthMetrics.vp(8), cross: LengthMetrics.vp(8) } }) {
                ForEach(UNIT_CHOICES, (choice: string, index: number): void => {
                  UnitChip({ label: choice, chipId: `task-unit-${index}`, selected: !this.customUnit && this.unit === choice, onSelect: (): void => {
                    this.customUnit = false;
                    this.unit = choice;
                  } })
                }, (choice: string): string => choice)
                UnitChip({ label: '自填', chipId: 'task-unit-custom', selected: this.customUnit, onSelect: (): void => {
                  this.customUnit = true;
                  this.unit = '';
                } })
              }
              .margin({ bottom: 8 })
              if (this.customUnit) {
                FormField({ fieldId: 'task-unit', text: this.unit, placeholder: '填写单位', numeric: false, suffix: '', onInput: (value: string): void => {
                  this.unit = value;
                } })
              }
              FieldNote({ text: this.errorFor('unit'), tone: 'ERROR' })
            }
            .alignItems(HorizontalAlign.Start)
            .margin({ bottom: 16 })

            Column() {
              this.label('每日目标（选填）')
              FormField({ fieldId: 'task-target', text: this.dailyTarget, placeholder: '不填则不设目标', numeric: true, suffix: this.unit, onInput: (value: string): void => {
                this.dailyTarget = value;
              } })
              FieldNote({ text: targetHint(this.dailyTarget, this.unit, this.rows), tone: 'INK' })
              FieldNote({ text: this.errorFor('dailyTarget'), tone: 'ERROR' })
            }
            .alignItems(HorizontalAlign.Start)
            .margin({ bottom: 16 })

            Row() {
              Column({ space: 2 }) {
                Text('更多设置').fontSize(FS_BODY).fontColor($r('app.color.text'))
                Text('长期目标、子任务、使用前累计、开始日期').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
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
            .onClick((): void => {
              this.more = !this.more;
            })

            if (this.more) {
              this.moreSettings()
            }
          }
          .alignItems(HorizontalAlign.Start)
          .padding({ left: GUTTER, right: GUTTER, top: 4, bottom: 16 })
        }
        .id('task-form')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
        .align(Alignment.Top)

        Column() {
          if (this.failure !== null) {
            Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.danger')).margin({ bottom: 8 })
          }
          Button('保存')
            .id('task-save')
            .width('100%')
            .height(WIDE_BUTTON_HEIGHT)
            .borderRadius(RADIUS_PILL)
            .fontSize(FS_VALUE)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.on_ink'))
            .backgroundColor($r('app.color.ink'))
            .enabled(!this.busy && this.today !== '')
            .onClick((): void => {
              this.save();
            })
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 28 })
        .backgroundColor($r('app.color.paper'))
        .border({ width: { top: 1 }, color: $r('app.color.rule') })
      }
      .width('100%')
      .height('100%')
    }
    .hideTitleBar(true)
    .backgroundColor($r('app.color.paper'))
  }
}
