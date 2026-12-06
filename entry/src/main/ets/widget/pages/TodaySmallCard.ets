import {
  FS_META, FS_NOTE, FS_TAB_TITLE, FS_VALUE, FS_WIDGET_MICRO, FS_WIDGET_TITLE, RADIUS_PILL, SPACE_XS
} from '../../pages/Theme';
import {
  WIDGET_UNDO_LABEL, widgetCard, widgetParams, widgetProgressPercent, widgetRecordParams, widgetSmallKey,
  widgetUndoParams, type WidgetCard, type WidgetRow
} from '../../presentation/WidgetView';
import { WidgetLotus } from '../WidgetLotus';

const storage: LocalStorage = new LocalStorage();
const TODO_BUTTON_HEIGHT: number = 32;
const PROGRESS_TRACK_HEIGHT: number = 3;

/**
 * 小卡（2×2，S3 宣纸四象限平衡精修版，产品规划“桌面卡片”）：
 * - 待办态：顶栏轻显计数与日期，中部日课名与精简目标居中悬浮，底部满宽胶囊“记 N”；一点即记并 0 秒切下一项，
 *   约 4 秒内顶栏变为“已记 名称 ｜ 撤销”。
 * - 进度态：左上双行轻标题与日期配右上 26vp 莲花垂直居中；底部左大数配右达标数，下承全宽极细竹墨／描金进度轨
 *   与单行状态；刚记完最后一项切入进度态时，顶部保留莲花反馈，底行 4 秒内轻示“已记 名称 ｜ 撤销”。
 * 撤销态经顶层非空 LocalStorageProp 接收，避免跨进程嵌套 null 覆盖失效。
 */
@Entry(storage)
@Component
struct TodaySmallCard {
  @LocalStorageProp('card') card: WidgetCard = widgetCard(null);
  @LocalStorageProp('undoTaskId') undoTaskId: string = '';
  @LocalStorageProp('undoName') undoName: string = '';

  // 刚记完上一笔后约 4 秒内的轻撤销条：与中卡同款细竖线隔开“撤销”，不改变卡片几何高度。
  @Builder
  undoStrip() {
    Row() {
      Text(`已记 ${this.undoName}`)
        .fontSize(FS_META)
        .fontColor($r('app.color.muted'))
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .layoutWeight(1)
      Row()
        .width(1)
        .height(10)
        .backgroundColor($r('app.color.rule'))
        .margin({ left: 6, right: 6 })
        .flexShrink(0)
      Text(WIDGET_UNDO_LABEL)
        .fontSize(FS_META)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.ink'))
        .padding({ left: 2, top: SPACE_XS, bottom: SPACE_XS })
        .margin({ top: -SPACE_XS, bottom: -SPACE_XS })
        .flexShrink(0)
        .onClick(() => {
          postCardAction(this, { action: 'call', abilityName: 'EntryAbility', params: widgetUndoParams(this.undoTaskId, this.card.date) });
        })
    }
    .width('100%')
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  todoHead() {
    if (this.undoTaskId !== '') {
      this.undoStrip()
    } else {
      Row() {
        Text(`今日 ${this.card.countText}`).fontSize(FS_META).fontColor($r('app.color.muted'))
        Blank()
        Text(this.card.dateText).fontSize(FS_META).fontColor($r('app.color.muted'))
      }
      .width('100%')
      .onClick(() => {
        postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(null) });
      })
    }
  }

  @Builder
  todoBody(row: WidgetRow) {
    Column() {
      this.todoHead()
      Blank()
      Column({ space: 3 }) {
        Text(row.name)
          .fontSize(FS_VALUE)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.text'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(this.card.nextNote ?? '')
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
      Text(row.recordLabel as string)
        .fontSize(FS_NOTE)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.ink'))
        .border({ width: 1, color: $r('app.color.ink_border_btn'), radius: RADIUS_PILL })
        .width('100%')
        .height(TODO_BUTTON_HEIGHT)
        .textAlign(TextAlign.Center)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .onClick(() => {
          postCardAction(this, { action: 'call', abilityName: 'EntryAbility', params: widgetRecordParams(row.taskId, this.card.date) });
        })
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  progress() {
    Column() {
      Row() {
        Column({ space: 2 }) {
          Text(this.card.title)
            .fontSize(FS_WIDGET_TITLE)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.text'))
            .maxLines(1)
          if (this.card.dateText !== '') {
            Text(this.card.dateText)
              .fontSize(FS_WIDGET_MICRO)
              .fontColor($r('app.color.muted'))
              .maxLines(1)
          }
        }
        .alignItems(HorizontalAlign.Start)
        Blank()
        if (this.card.lotus !== null) WidgetLotus({ state: this.card.lotus, markSize: 26 })
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Blank()

      if (this.card.empty) {
        Text(this.card.emptyText ?? '')
          .fontSize(FS_NOTE)
          .fontColor($r('app.color.muted'))
          .margin({ bottom: SPACE_XS })
      } else {
        Column({ space: 7 }) {
          Row() {
            Row() {
              Text(`${this.card.recorded}`)
                .fontSize(FS_TAB_TITLE)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.text'))
              Text(`/${this.card.total}`)
                .fontSize(FS_NOTE)
                .fontColor($r('app.color.muted'))
                .margin({ left: 1, bottom: 2 })
            }
            .alignItems(VerticalAlign.Bottom)
            .flexShrink(0)
            Blank()
            if (this.card.reachedSummary !== null) {
              Text(this.card.reachedSummary)
                .fontSize(FS_WIDGET_MICRO)
                .fontWeight(this.card.allReached ? FontWeight.Medium : FontWeight.Normal)
                .fontColor(this.card.allReached ? $r('app.color.gold_text') : $r('app.color.muted'))
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .margin({ left: 4, bottom: 2 })
                .flexShrink(1)
            }
          }
          .width('100%')
          .alignItems(VerticalAlign.Bottom)

          Row() {
            Row()
              .width(`${widgetProgressPercent(this.card.recorded, this.card.total)}%`)
              .height('100%')
              .borderRadius(RADIUS_PILL)
              .backgroundColor(this.card.allReached ? $r('app.color.gold_fill') : $r('app.color.ink'))
          }
          .width('100%')
          .height(PROGRESS_TRACK_HEIGHT)
          .borderRadius(RADIUS_PILL)
          .backgroundColor($r('app.color.rule'))

          if (this.undoTaskId !== '') {
            this.undoStrip()
          } else {
            Text(this.card.remainingText ?? (this.card.allReached ? '今日全部达标' : '今日已全部记录'))
              .fontSize(FS_WIDGET_MICRO)
              .fontWeight(this.card.allReached ? FontWeight.Medium : FontWeight.Normal)
              .fontColor(this.card.allReached ? $r('app.color.gold_text') : $r('app.color.muted'))
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .margin({ bottom: SPACE_XS })
      }
    }
    .width('100%')
    .height('100%')
    .alignItems(HorizontalAlign.Start)
    .accessibilityGroup(this.undoTaskId === '')
    .accessibilityText(this.card.accessibilityText)
    .onClick(() => {
      postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(null) });
    })
  }

  build() {
    Column() {
      // 键含撤销态、下一项、计数、达标摘要与剩余提示：状态变化时强制重画（2026-11-22 真机发现）。
      if (this.card.next !== null) {
        ForEach([this.card.next], (row: WidgetRow) => {
          this.todoBody(row)
        }, (row: WidgetRow): string => widgetSmallKey(this.card, this.undoTaskId, this.undoName))
      } else {
        ForEach([widgetSmallKey(this.card, this.undoTaskId, this.undoName)], () => {
          this.progress()
        }, (key: string): string => key)
      }
    }
    .width('100%')
    .height('100%')
    .padding(14)
    .backgroundColor($r('app.color.paper'))
  }
}
