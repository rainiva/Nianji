import { FS_META, FS_NAME, FS_NOTE } from '../../pages/Theme';
import {
  WIDGET_CONFIRM_LABEL, widgetCard, widgetConfirmParams, widgetParams, widgetRecordParams, type WidgetCard, type WidgetRow
} from '../../presentation/WidgetView';
import { WidgetLotus } from '../WidgetLotus';

const storage: LocalStorage = new LocalStorage();

/**
 * 小卡（2×2）：下一项（产品规划“桌面卡片”）。有能按目标记录的日课时显示它与“记 N”按钮，点两下确认，规则同中卡；
 * 点名称打开那项的记录面板。没有能直接记的时显示进度，点开今日页。内容由卡片扩展或应用推送。
 */
@Entry(storage)
@Component
struct TodaySmallCard {
  @LocalStorageProp('card') card: WidgetCard = widgetCard(null);

  @Builder
  nextTask(row: WidgetRow) {
    Column() {
      Text(row.name).fontSize(FS_NAME).fontColor($r('app.color.text')).maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
      Text(this.card.nextNote ?? '').fontSize(FS_META).fontColor($r('app.color.muted')).maxLines(1)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .onClick(() => {
      postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(row.taskId) });
    })

    Text(this.card.confirmTaskId === row.taskId ? WIDGET_CONFIRM_LABEL : row.recordLabel as string)
      .fontSize(FS_NOTE)
      .fontColor(this.card.confirmTaskId === row.taskId ? $r('app.color.on_ink') : $r('app.color.ink'))
      .backgroundColor(this.card.confirmTaskId === row.taskId ? $r('app.color.ink_fill') : Color.Transparent)
      .border({ width: 1, color: $r('app.color.ink'), radius: 999 })
      .width('100%')
      .height(36)
      .textAlign(TextAlign.Center)
      .maxLines(1)
      .onClick(() => {
        if (this.card.confirmTaskId === row.taskId) {
          postCardAction(this, { action: 'call', abilityName: 'EntryAbility', params: widgetRecordParams(row.taskId, this.card.date) });
        } else {
          postCardAction(this, { action: 'message', params: widgetConfirmParams(row.taskId) });
        }
      })
  }

  @Builder
  progress() {
    Column() {
      Row() {
        Text(this.card.title).fontSize(FS_NAME).fontColor($r('app.color.text'))
        Blank()
        if (this.card.lotus !== null) WidgetLotus({ state: this.card.lotus, markSize: 30 })
      }
      .width('100%')
      .alignItems(VerticalAlign.Top)

      Blank()

      if (this.card.empty) {
        Text(this.card.emptyText ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      } else {
        Row() {
          Text(`${this.card.recorded}`).fontSize(28).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
          Text(`/${this.card.total}`).fontSize(15).fontColor($r('app.color.muted'))
        }
        .alignItems(VerticalAlign.Bottom)
        Text(this.card.remainingText ?? this.card.smallSummary).fontSize(FS_NOTE)
          .fontColor(this.card.allReached ? $r('app.color.gold_text') : $r('app.color.muted'))
      }
      if (this.card.dateText !== '') Text(this.card.dateText).fontSize(FS_META).fontColor($r('app.color.muted'))
    }
    .width('100%')
    .height('100%')
    .alignItems(HorizontalAlign.Start)
    .accessibilityGroup(true)
    .accessibilityText(this.card.accessibilityText)
    .onClick(() => {
      postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(null) });
    })
  }

  build() {
    Column() {
      if (this.card.next !== null) {
        // 键含行内容与确认状态：同一项记录或进入确认后要重画（2026-11-22 真机发现，见中卡）。
        ForEach([this.card.next], (row: WidgetRow) => {
          Column({ space: 8 }) {
            Row() {
              Text(`今日 ${this.card.countText}`).fontSize(FS_META).fontColor($r('app.color.muted'))
              Blank()
              Text(this.card.dateText).fontSize(FS_META).fontColor($r('app.color.muted'))
            }
            .width('100%')
            Blank()
            this.nextTask(row)
          }
          .width('100%')
          .height('100%')
        }, (row: WidgetRow): string => `${row.taskId}|${row.recordLabel}|${this.card.confirmTaskId === row.taskId}`)
      } else {
        this.progress()
      }
    }
    .width('100%')
    .height('100%')
    .padding(14)
    .backgroundColor($r('app.color.paper'))
  }
}
