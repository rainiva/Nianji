import { EVERY_DAY_SCHEDULE, type ScheduleSpec } from '../../domain/Schedule';
import { FieldError, TaskField } from '../../presentation/TaskForm';
import { chapterLabel } from '../../presentation/Format';
import { FieldLabel, FieldNote } from '../form/FormParts';
import { Icon, ICON_CHEVRON } from '../Icon';
import type { ScripturePickResult } from '../scripture/ScripturePickPage';
import {
  FIELD_HEIGHT, FS_VALUE, RADIUS_FIELD, SPACE_M, SPACE_S
} from '../Theme';
import { CountTaskFields, CountFieldsForm } from './CountTaskFields';

/** 固定品只增加经与品的选择，其余输入沿用普通日课字段；不开放子任务。 */
@ComponentV2
export struct FixedTaskFields {
  @Require @Param form: CountFieldsForm;
  @Param selection: ScripturePickResult | null = null;
  @Param today: string = '';
  @Param names: string[] = [];
  @Param errors: FieldError[] = [];
  @Param customUnit: boolean = false;
  @Param more: boolean = false;
  @Param editMode: boolean = false;
  @Param startNote: string | null = null;
  @Param schedule: ScheduleSpec = EVERY_DAY_SCHEDULE;
  @Param scheduleNote: string | null = null;
  @Event onInput: (field: TaskField, value: string) => void = (field: TaskField, value: string): void => {};
  @Event onUnit: (custom: boolean, unit: string) => void = (custom: boolean, unit: string): void => {};
  @Event onPick: () => void = (): void => {};
  @Event onMore: () => void = (): void => {};
  @Event onSchedule: () => void = (): void => {};
  @Event onStartDate: () => void = (): void => {};

  private scriptureError(): string | null {
    const found = this.errors.find((error: FieldError): boolean => error.field === 'scripture');
    return found === undefined ? null : found.message;
  }

  build() {
    Column() {
      Column() {
        FieldLabel({ title: '经与品' })
        Row({ space: SPACE_S }) {
          Text(this.selection === null ? '选择经典与品' :
            `${this.selection.title} · ${chapterLabel(this.selection.chapterOrdinal, this.selection.chapterTitle, this.selection.segmentUnit)}`)
            .fontSize(FS_VALUE).fontColor(this.selection === null ? $r('app.color.placeholder') : $r('app.color.text'))
            .flexGrow(1).flexShrink(1)
          if (!this.editMode) {
            Icon({ path: ICON_CHEVRON, iconSize: 18, color: $r('app.color.muted') }).flexShrink(0)
          }
        }
        .id('task-scripture').width('100%').constraintSize({ minHeight: FIELD_HEIGHT })
        .padding({ left: this.editMode ? 0 : 14, right: this.editMode ? 0 : 14, top: 10, bottom: 10 })
        .backgroundColor(Color.Transparent)
        .border({ width: this.editMode ? 0 : 0.5, color: $r('app.color.control'), radius: RADIUS_FIELD })
        .onClick((): void => { if (!this.editMode) this.onPick(); })
        FieldNote({ text: this.scriptureError(), tone: 'ERROR' })
      }.alignItems(HorizontalAlign.Start).width('100%').margin({ bottom: SPACE_M })
      CountTaskFields({ form: this.form, today: this.today, names: this.names, errors: this.errors,
        customUnit: this.customUnit, more: this.more, fixed: true, startNote: this.startNote,
        schedule: this.schedule, scheduleNote: this.scheduleNote,
        onInput: (field: TaskField, value: string): void => this.onInput(field, value),
        onUnit: (custom: boolean, unit: string): void => this.onUnit(custom, unit),
        onMore: (): void => this.onMore(), onSchedule: (): void => this.onSchedule(),
        onStartDate: (): void => this.onStartDate() })
    }.alignItems(HorizontalAlign.Start).width('100%')
  }
}
