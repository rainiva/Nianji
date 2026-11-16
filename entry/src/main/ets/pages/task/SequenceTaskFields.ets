import { LengthMetrics } from '@kit.ArkUI';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import {
  duplicateNameHint, FieldError, SequenceForm, startDateText, targetHint, TaskField
} from '../../presentation/TaskForm';
import { FieldNote, FormField, OutlineWideButton } from '../form/FormParts';
import { appearEffect, expandAnimation, ExpandChevron, expandEffect } from '../Motion';
import type { ScripturePickResult } from '../scripture/ScripturePickPage';
import {
  FIELD_HEIGHT, FS_NAME, FS_NOTE, FS_VALUE, MIN_TOUCH, RADIUS_FIELD, SPACE_M, SPACE_S, SPACE_XS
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
  @Event onBaselinePreview: () => void = (): void => {};
  @Event onInput: (field: string, value: string) => void = (field: string, value: string): void => {};
  @Event onPick: () => void = (): void => {};
  @Event onMore: () => void = (): void => {};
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
    Column() {
      this.label('长期目标（选填）')
      FormField({ fieldId: 'task-long-goal', text: this.form.longGoal, placeholder: '不填则不设目标', numeric: true, suffix: '部', onInput: (value: string): void => {
        this.onInput('longGoal', value);
      } })
      FieldNote({ text: this.errorFor('longGoal'), tone: 'ERROR' })
    }
    .alignItems(HorizontalAlign.Start)
    .margin({ bottom: SPACE_M })

    Column() {
      this.label('使用前进度')
      Flex({ direction: stackedAt(this.textScale.fontScale) ? FlexDirection.Column : FlexDirection.Row,
        alignItems: ItemAlign.Start, space: { main: LengthMetrics.vp(SPACE_S) } }) {
        Column() {
          this.label('已完成')
          FormField({ fieldId: 'task-baseline-books', text: this.form.baselineBooks, placeholder: '0', numeric: true, suffix: '部', onInput: (value: string): void => {
            this.onInput('baselineBooks', value);
          } })
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
        .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
        Column() {
          this.label('这一轮读到第')
          FormField({ fieldId: 'task-baseline-progress', text: this.form.baselineProgress, placeholder: '0', numeric: true, suffix: this.form.segmentUnit, onInput: (value: string): void => {
            this.onInput('baselineProgress', value);
          } })
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
        .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
      }.width('100%')
      FieldNote({ text: `这一轮已读几${this.form.segmentUnit}，0 表示从第1${this.form.segmentUnit}开始`, tone: 'HELP' })
      FieldNote({ text: this.errorFor('baseline'), tone: 'ERROR' })
      if (this.editMode && this.baselineDirty) {
        OutlineWideButton({ label: '预览影响', buttonId: 'task-baseline-preview',
          onTap: (): void => this.onBaselinePreview() }).transition(appearEffect())
      }
    }
    .alignItems(HorizontalAlign.Start)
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
        this.label('经典')
        Row() {
          Text(this.selection === null ? '选择经典' : `${this.selection.title} · ${this.form.chapterCount} ${this.form.segmentUnit}`)
            .fontSize(FS_VALUE)
            .fontColor(this.selection === null ? $r('app.color.muted') : $r('app.color.text'))
            .layoutWeight(stackedAt(this.textScale.fontScale) ? 0 : 1)
            .width(stackedAt(this.textScale.fontScale) ? '100%' : undefined)
        }
        .id('task-scripture')
        .width('100%')
        .constraintSize({ minHeight: FIELD_HEIGHT })
        .padding({ left: 14, right: 14, top: 12, bottom: 12 })
        .backgroundColor(Color.Transparent)
        .border({ width: this.editMode ? 0 : 0.5, color: $r('app.color.control'), radius: RADIUS_FIELD })
        .onClick((): void => { if (!this.editMode) this.onPick(); })
        FieldNote({ text: this.errorFor('scripture'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Column() {
        this.label('名称')
        FormField({ fieldId: 'task-name', text: this.form.name, placeholder: '日课名称', numeric: false, suffix: '', onInput: (value: string): void => {
          this.onInput('name', value);
        } })
        FieldNote({ text: this.errorFor('name'), tone: 'ERROR' })
        FieldNote({ text: duplicateNameHint(this.form.name, this.names), tone: 'HELP' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Column() {
        this.label('每日目标（选填）')
        FormField({ fieldId: 'task-target', text: this.form.dailyTarget, placeholder: '不填则不设目标', numeric: true, suffix: this.form.segmentUnit, onInput: (value: string): void => {
          this.onInput('dailyTarget', value);
        } })
        FieldNote({ text: targetHint(this.form.dailyTarget, this.form.segmentUnit, []), tone: 'INK' })
        FieldNote({ text: this.errorFor('dailyTarget'), tone: 'ERROR' })
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: SPACE_M })

      Row() {
        Column({ space: SPACE_XS }) {
          Text('更多设置').fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
          // 只在收起时预告里面有什么；展开后各项就在下面，不再重复
          if (!this.more) {
            Text('长期目标、使用前进度、开始日期').fontSize(FS_NOTE).fontColor($r('app.color.muted')).transition(expandEffect())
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
