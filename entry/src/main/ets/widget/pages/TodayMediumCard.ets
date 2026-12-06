import {
  FS_BODY, FS_META, FS_NOTE, FS_SECTION, FS_TAB_TITLE, FS_WIDGET_MICRO, RADIUS_PILL, SPACE_S, SPACE_XS
} from '../../pages/Theme';
import {
  WIDGET_UNDO_LABEL, widgetCard, widgetMediumKey, widgetParams, widgetProgressPercent, widgetRecordParams,
  widgetUndoParams, type WidgetCard, type WidgetRow
} from '../../presentation/WidgetView';
import { WidgetLotus } from '../WidgetLotus';

const storage: LocalStorage = new LocalStorage();
const HEAD_HEIGHT: number = 22;
const SLOT_BUTTON_HEIGHT: number = 30;
const COLUMN_GUTTER: number = 13;

/**
 * 中卡（2×4，变体 B 纯宣纸悬空双栏，产品规划“桌面卡片”）：
 * 宣纸通底零嵌套 + 顶部精简眉栏（下方靠留白自然断开，不画横线）+ 下方左右双栏以居中 74% 高极淡发丝竖线相隔。
 * 智能递补最多 2 项待办（可一键记的未记项优先，记完一项 0 秒自动递补下一项）；约 4 秒内在顶栏右侧轻示
 * “已记 名称 ｜ 撤销”，不阻塞连续记录。仅剩 1 项待办时右栏自然展示今日进度，全部记完/达标时展示舒展圆满态。
 */
@Entry(storage)
@Component
struct TodayMediumCard {
  @LocalStorageProp('card') card: WidgetCard = widgetCard(null);
  @LocalStorageProp('undoTaskId') undoTaskId: string = '';
  @LocalStorageProp('undoName') undoName: string = '';

  @Builder
  head() {
    Row() {
      Text(this.card.title)
        .fontSize(FS_BODY)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.text'))
        .flexShrink(0)
      if (this.undoTaskId !== '') {
        Blank()
        Row() {
          Text(`已记 ${this.undoName}`)
            .fontSize(FS_META)
            .fontColor($r('app.color.muted'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .flexShrink(1)
          Row()
            .width(1)
            .height(10)
            .backgroundColor($r('app.color.rule'))
            .margin({ left: SPACE_S, right: SPACE_S })
            .flexShrink(0)
          Text(WIDGET_UNDO_LABEL)
            .fontSize(FS_NOTE)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.ink'))
            .padding({ left: SPACE_XS, top: SPACE_XS, bottom: SPACE_XS })
            .margin({ top: -SPACE_XS, bottom: -SPACE_XS })
            .flexShrink(0)
            .onClick(() => {
              postCardAction(this, { action: 'call', abilityName: 'EntryAbility', params: widgetUndoParams(this.undoTaskId, this.card.date) });
            })
        }
        .alignItems(VerticalAlign.Center)
        .margin({ left: SPACE_S })
        .flexShrink(1)
      } else {
        if (this.card.dateText !== '') {
          Text(this.card.dateText)
            .fontSize(FS_META)
            .fontColor($r('app.color.muted'))
            .margin({ left: 6 })
            .flexShrink(0)
        }
        Blank()
        if (this.card.lotus !== null) WidgetLotus({ state: this.card.lotus, markSize: 16 })
        if (!this.card.empty) {
          Text(this.card.mediumStatus)
            .fontSize(FS_META)
            .fontColor(this.card.allReached ? $r('app.color.gold_text') : $r('app.color.text'))
            .maxLines(1)
            .margin({ left: 5 })
            .flexShrink(0)
        }
      }
    }
    .width('100%')
    .height(HEAD_HEIGHT)
    .alignItems(VerticalAlign.Center)
    .accessibilityGroup(this.undoTaskId === '')
    .accessibilityText(this.card.accessibilityText)
    .onClick(() => {
      postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(null) });
    })
  }

  @Builder
  slotColumn(row: WidgetRow, leftSide: boolean) {
    Column() {
      Column({ space: 2 }) {
        Text(row.name)
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(row.subtitle)
          .fontSize(FS_META)
          .fontColor($r('app.color.muted'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .onClick(() => {
        postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(row.taskId) });
      })

      Blank()

      Text(row.actionLabel)
        .fontSize(FS_NOTE)
        .fontWeight(FontWeight.Medium)
        .fontColor(row.recordLabel !== null ? $r('app.color.ink') : $r('app.color.text'))
        .border({
          width: 1,
          color: row.recordLabel !== null ? $r('app.color.ink_border_btn') : $r('app.color.card_border'),
          radius: RADIUS_PILL,
        })
        .width('100%')
        .height(SLOT_BUTTON_HEIGHT)
        .textAlign(TextAlign.Center)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .onClick(() => {
          if (row.recordLabel !== null) {
            postCardAction(this, { action: 'call', abilityName: 'EntryAbility', params: widgetRecordParams(row.taskId, this.card.date) });
          } else {
            postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(row.taskId) });
          }
        })
    }
    .layoutWeight(1)
    .height('100%')
    .padding(leftSide ? { right: COLUMN_GUTTER } : { left: COLUMN_GUTTER })
    .accessibilityText(row.accessibilityText)
  }

  // 仅剩 1 项待办时右栏补位：与左栏共印于宣纸，展示今日计数、莲花与同源极细进度轨。
  @Builder
  progressSlot() {
    Column() {
      Row() {
        Text('今日进度').fontSize(FS_META).fontColor($r('app.color.muted'))
        Blank()
        if (this.card.lotus !== null) WidgetLotus({ state: this.card.lotus, markSize: 22 })
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Blank()

      Column({ space: 5 }) {
        Row() {
          Text(`${this.card.recorded}`).fontSize(FS_SECTION).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
          Text(`/${this.card.total}`).fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ left: 1, bottom: 1 })
        }
        .alignItems(VerticalAlign.Bottom)

        Row() {
          Row()
            .width(`${widgetProgressPercent(this.card.recorded, this.card.total)}%`)
            .height('100%')
            .borderRadius(RADIUS_PILL)
            .backgroundColor(this.card.allReached ? $r('app.color.gold_fill') : $r('app.color.ink'))
        }
        .width('100%')
        .height(2.5)
        .borderRadius(RADIUS_PILL)
        .backgroundColor($r('app.color.rule'))

        Text(this.card.smallSummary)
          .fontSize(FS_WIDGET_MICRO)
          .fontColor(this.card.allReached ? $r('app.color.gold_text') : $r('app.color.muted'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
    }
    .layoutWeight(1)
    .height('100%')
    .padding({ left: COLUMN_GUTTER })
    .alignItems(HorizontalAlign.Start)
    .accessibilityGroup(true)
    .accessibilityText(this.card.accessibilityText)
    .onClick(() => {
      postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(null) });
    })
  }

  // 全部记完/达标时的纯宣纸舒展圆满态。
  @Builder
  settledBanner() {
    Row() {
      if (this.card.lotus !== null) WidgetLotus({ state: this.card.lotus, markSize: 34 })
      Column({ space: 2 }) {
        Text(this.card.allReached ? '今日全部达标' : '今日已全部记录')
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.card.allReached ? $r('app.color.gold_text') : $r('app.color.text'))
        Text(this.card.smallSummary)
          .fontSize(FS_META)
          .fontColor($r('app.color.muted'))
      }
      .alignItems(HorizontalAlign.Start)
      .margin({ left: 12 })
      Blank()
      Row() {
        Text(`${this.card.recorded}`).fontSize(FS_TAB_TITLE).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
        Text(`/${this.card.total}`).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }
      .alignItems(VerticalAlign.Bottom)
    }
    .width('100%')
    .layoutWeight(1)
    .padding({ left: 4, right: 4 })
    .alignItems(VerticalAlign.Center)
    .accessibilityGroup(true)
    .accessibilityText(this.card.accessibilityText)
    .onClick(() => {
      postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(null) });
    })
  }

  build() {
    Column() {
      ForEach([widgetMediumKey(this.card, this.undoTaskId, this.undoName)], () => {
        Column({ space: 10 }) {
          this.head()
          if (this.card.empty) {
            Row() {
              Text(this.card.emptyText ?? '')
                .fontSize(FS_NOTE)
                .fontColor($r('app.color.muted'))
            }
            .width('100%')
            .layoutWeight(1)
            .justifyContent(FlexAlign.Center)
            .alignItems(VerticalAlign.Center)
            .onClick(() => {
              postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(null) });
            })
          } else if (this.card.rows.length === 0) {
            this.settledBanner()
          } else {
            Row() {
              this.slotColumn(this.card.rows[0], true)
              Row()
                .width(1)
                .height('74%')
                .borderRadius(RADIUS_PILL)
                .backgroundColor($r('app.color.hairline'))
                .flexShrink(0)
              if (this.card.rows.length >= 2) {
                this.slotColumn(this.card.rows[1], false)
              } else {
                this.progressSlot()
              }
            }
            .width('100%')
            .layoutWeight(1)
            .alignItems(VerticalAlign.Center)
          }
        }
        .width('100%')
        .height('100%')
      }, (key: string): string => key)
    }
    .width('100%')
    .height('100%')
    .padding({ left: 15, right: 15, top: 12, bottom: 13 })
    .backgroundColor($r('app.color.paper'))
  }
}
