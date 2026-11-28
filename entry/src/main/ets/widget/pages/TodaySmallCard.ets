import { FS_META, FS_NAME, FS_NOTE } from '../../pages/Theme';
import {
  WIDGET_UNDO_LABEL, widgetCard, widgetParams, widgetRecordParams, widgetSmallKey, widgetUndoParams,
  type WidgetCard, type WidgetRow, type WidgetUndo
} from '../../presentation/WidgetView';
import { WidgetLotus } from '../WidgetLotus';

const storage: LocalStorage = new LocalStorage();

/**
 * 小卡（2×2）：下一项（产品规划“桌面卡片”）。有能按目标记录的日课时显示它与“记 N”按钮，一点即记；约 4 秒内
 * 停在刚记下的那一项（“已记 N”与“撤销”），之后换到下一项或进度。点名称打开那项的记录面板。没有能直接记的时
 * 显示进度，点开今日页。内容由卡片扩展或应用推送。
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

    Text(row.recordLabel as string)
      .fontSize(FS_NOTE)
      .fontColor($r('app.color.ink'))
      .border({ width: 1, color: $r('app.color.ink_border_btn'), radius: 999 })
      .width('100%')
      .height(36)
      .textAlign(TextAlign.Center)
      .maxLines(1)
      .onClick(() => {
        postCardAction(this, { action: 'call', abilityName: 'EntryAbility', params: widgetRecordParams(row.taskId, this.card.date) });
      })
  }

  // 刚记下的一项：名称（点开记录面板可改数）、“已记 N”，底部降噪的“撤销”。
  @Builder
  undoTask(undo: WidgetUndo) {
    Column() {
      Text(undo.name).fontSize(FS_NAME).fontColor($r('app.color.text')).maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
      Text(`已记 ${undo.amountText}`).fontSize(FS_META).fontColor($r('app.color.ink')).maxLines(1)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .onClick(() => {
      postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(undo.taskId) });
    })

    Text(WIDGET_UNDO_LABEL)
      .fontSize(FS_NOTE)
      .fontColor($r('app.color.ink'))
      .border({ width: 1, color: $r('app.color.card_border'), radius: 999 })
      .width('100%')
      .height(36)
      .textAlign(TextAlign.Center)
      .maxLines(1)
      .onClick(() => {
        postCardAction(this, { action: 'call', abilityName: 'EntryAbility', params: widgetUndoParams(undo.taskId, this.card.date) });
      })
  }

  @Builder
  head() {
    Row() {
      Text(`今日 ${this.card.countText}`).fontSize(FS_META).fontColor($r('app.color.muted'))
      Blank()
      Text(this.card.dateText).fontSize(FS_META).fontColor($r('app.color.muted'))
    }
    .width('100%')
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
      // 键含撤销态、下一项与计数：同一项记录、进入或退出撤销后要重画（2026-11-22 真机发现，见中卡）。
      if (this.card.undo !== null) {
        ForEach([this.card.undo], (undo: WidgetUndo) => {
          Column({ space: 8 }) {
            this.head()
            Blank()
            this.undoTask(undo)
          }
          .width('100%')
          .height('100%')
        }, (undo: WidgetUndo): string => widgetSmallKey(this.card))
      } else if (this.card.next !== null) {
        ForEach([this.card.next], (row: WidgetRow) => {
          Column({ space: 8 }) {
            this.head()
            Blank()
            this.nextTask(row)
          }
          .width('100%')
          .height('100%')
        }, (row: WidgetRow): string => widgetSmallKey(this.card))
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
