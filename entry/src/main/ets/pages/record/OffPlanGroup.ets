/**
 * 今日页与历史页共用的「已暂停 / 不在计划内」默认折叠区。
 * 展开后显示各项原因，支持点整行临时补记；今日页对暂停项额外提供行尾一键「恢复」。
 */
import type { DayTask } from '../../application/DayQueryService';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { amount } from '../../presentation/Format';
import { offPlanReasonNote } from '../../presentation/ScheduleForm';
import { stackedAt } from '../../presentation/TextScale';
import { offPlanGroupTitle } from '../../presentation/TodayView';
import { expandAnimation, ExpandChevron, expandEffect } from '../Motion';
import { pressFeedback } from '../PressFeedback';
import {
  FS_BODY, FS_META, FS_NAME, FS_NOTE, MIN_TOUCH, RADIUS_PILL, SPACE_M, SPACE_S, SPACE_XS, TODAY_BUTTON_HEIGHT
} from '../Theme';

@ComponentV2
export struct OffPlanGroup {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param tasks: DayTask[];
  @Param allowResume: boolean = false;
  @Param busy: boolean = false;
  @Param groupId: string = 'off-plan-toggle';
  @Event onOpenTask: (taskId: string) => void = (taskId: string): void => {};
  @Event onResumeTask: (taskId: string) => void = (taskId: string): void => {};
  @Local expanded: boolean = false;

  private actionText(task: DayTask): string {
    if (task.actual !== null) return amount(task.actual, task.unit);
    return this.allowResume ? '补记' : '补记';
  }

  build() {
    if (this.tasks.length > 0) {
      Column() {
        Row() {
          Text(offPlanGroupTitle(this.tasks))
            .fontSize(FS_NOTE)
            .fontColor($r('app.color.muted'))
            .layoutWeight(1)
          Row({ space: SPACE_XS }) {
            Text(this.expanded ? '收起' : '展开')
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.muted'))
            ExpandChevron({ expanded: this.expanded, color: $r('app.color.muted') })
          }.alignItems(VerticalAlign.Center)
        }
        .id(this.groupId)
        .width('100%')
        .constraintSize({ minHeight: MIN_TOUCH })
        .alignItems(VerticalAlign.Center)
        .border({ width: { bottom: 0.5 }, color: $r('app.color.rule') })
        .accessibilityGroup(true)
        .accessibilityText(`${offPlanGroupTitle(this.tasks)}，${this.expanded ? '已展开' : '已收起'}`)
        .onClick((): void => {
          this.getUIContext().animateTo(expandAnimation(), (): void => {
            this.expanded = !this.expanded;
          });
        })

        if (this.expanded) {
          Column() {
            ForEach(this.tasks, (task: DayTask, index: number): void => {
              Column() {
                if (index > 0) {
                  Row().width('100%').height(0.5).backgroundColor($r('app.color.rule')).animation(null)
                }
                Row({ space: SPACE_S }) {
                  Column({ space: SPACE_XS }) {
                    Text(task.name)
                      .fontFamily(this.fonts.name)
                      .fontSize(FS_NAME)
                      .fontColor($r('app.color.text'))
                      .maxLines(stackedAt(this.textScale.fontScale) ? 3 : 2)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })
                    Text(offPlanReasonNote(task))
                      .fontSize(FS_META)
                      .fontColor($r('app.color.muted'))
                  }
                  .layoutWeight(1)
                  .alignItems(HorizontalAlign.Start)

                  if (this.allowResume && task.offPlanReason === 'PAUSED') {
                    Button('恢复')
                      .id(`off-plan-resume-${task.taskId}`)
                      .type(ButtonType.Capsule)
                      .height(stackedAt(this.textScale.fontScale) ? undefined : TODAY_BUTTON_HEIGHT)
                      .constraintSize({ minHeight: stackedAt(this.textScale.fontScale) ? MIN_TOUCH : TODAY_BUTTON_HEIGHT })
                      .padding({ left: 14, right: 14 })
                      .fontSize(FS_NOTE)
                      .fontWeight(FontWeight.Medium)
                      .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_NOTE })
                      .fontColor($r('app.color.ink'))
                      .backgroundColor(Color.Transparent)
                      .border({ width: 1, color: $r('app.color.ink_border_btn'), radius: RADIUS_PILL })
                      .enabled(!this.busy)
                      .onClick((): void => this.onResumeTask(task.taskId))
                  } else {
                    Text(this.actionText(task))
                      .fontSize(FS_NOTE)
                      .fontWeight(task.actual !== null ? FontWeight.Medium : FontWeight.Normal)
                      .fontColor(task.actual !== null ? $r('app.color.text') : $r('app.color.ink'))
                      .flexShrink(0)
                  }
                }
                .id(`off-plan-row-${task.taskId}`)
                .width('calc(100% + 20vp)')
                .margin({ left: -10, right: -10 })
                .constraintSize({ minHeight: MIN_TOUCH })
                .padding({ left: 10, right: 10, top: 12, bottom: 12 })
                .alignItems(VerticalAlign.Center)
                .attributeModifier(pressFeedback)
                .onClick((): void => { if (!this.busy) this.onOpenTask(task.taskId); })
              }.width('100%')
            }, (task: DayTask): string => `${task.taskId}|${task.actual}|${task.offPlanReason}|${task.pause?.resumeDate ?? ''}`)
          }
          .width('100%')
          .transition(expandEffect())
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .margin({ top: SPACE_S, bottom: SPACE_M })
    }
  }
}
