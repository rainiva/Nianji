import { FS_BODY, FS_META, FS_NAME, FS_NOTE } from '../../pages/Theme';
import {
  WIDGET_UNDO_LABEL, widgetCard, widgetParams, widgetRecordParams, widgetRowKey, widgetUndoParams,
  type WidgetCard, type WidgetRow
} from '../../presentation/WidgetView';
import { WidgetLotus } from '../WidgetLotus';

const storage: LocalStorage = new LocalStorage();
const HEAD_HEIGHT: number = 34;
const ROW_HEIGHT: number = 44;   // 2026-11-22 用户选定两行；按真机卡片尺寸微调
const OVERFLOW_HEIGHT: number = 30;

/**
 * 中卡（2×4）：页头加按今日页顺序的前两项（产品规划“桌面卡片”）。未记录、有目标的行尾是“记 N”：点一下即经
 * call 事件请应用后台写入，约 4 秒内该行行尾为“已记 撤销”，点“撤销”同样经 call 事件删回；其余点行打开那项的
 * 记录面板，点页头打开今日页。
 */
@Entry(storage)
@Component
struct TodayMediumCard {
  @LocalStorageProp('card') card: WidgetCard = widgetCard(null);

  private undoing(row: WidgetRow): boolean {
    return this.card.undo !== null && this.card.undo.taskId === row.taskId;
  }

  private undoTaskId(): string | null {
    return this.card.undo === null ? null : this.card.undo.taskId;
  }

  @Builder
  taskLine(row: WidgetRow) {
    Row() {
      Text(row.name).fontSize(FS_NAME).fontColor($r('app.color.text')).maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
      if (this.undoing(row)) {
        this.undoControls(row)
      } else if (row.recordLabel !== null) {
        this.recordButton(row)
      } else {
        Text() {
          Span(row.valueText).fontSize(row.tone === 'MUTED' ? FS_NOTE : 15)
            .fontColor(row.tone === 'MUTED' ? $r('app.color.muted') : $r('app.color.text'))
          if (row.valueSuffix !== null) {
            Span(` ${row.valueSuffix}`).fontSize(FS_NOTE)
              .fontColor(row.tone === 'GOLD' ? $r('app.color.gold_text') : $r('app.color.muted'))
          }
        }
        .maxLines(1)
        .margin({ left: 8 })
      }
    }
    .width('100%')
    .height(ROW_HEIGHT)
    .border({ width: { top: 1 }, color: $r('app.color.rule') })
    // 有“记 N”或“撤销”按钮时不合并成一组，读屏可以单独聚焦按钮
    .accessibilityGroup(row.recordLabel === null && !this.undoing(row))
    .accessibilityText(row.accessibilityText)
    .onClick(() => {
      postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(row.taskId) });
    })
  }

  @Builder
  recordButton(row: WidgetRow) {
    Text(row.recordLabel as string)
      .fontSize(FS_NOTE)
      .fontColor($r('app.color.ink'))
      .border({ width: 1, color: $r('app.color.ink_border_btn'), radius: 999 })
      .padding({ left: 12, right: 12 })
      .height(32)
      .margin({ left: 8 })
      .onClick(() => {
        postCardAction(this, { action: 'call', abilityName: 'EntryAbility', params: widgetRecordParams(row.taskId, this.card.date) });
      })
  }

  // 刚记下的一行：“已记”小字加轻描边“撤销”，总宽收紧，不挤日课名。
  @Builder
  undoControls(row: WidgetRow) {
    Row() {
      Text('已记').fontSize(FS_META).fontColor($r('app.color.muted')).maxLines(1)
      Text(WIDGET_UNDO_LABEL)
        .fontSize(FS_NOTE)
        .fontColor($r('app.color.ink'))
        .border({ width: 1, color: $r('app.color.card_border'), radius: 999 })
        .padding({ left: 10, right: 10 })
        .height(30)
        .margin({ left: 6 })
        .onClick(() => {
          postCardAction(this, { action: 'call', abilityName: 'EntryAbility', params: widgetUndoParams(row.taskId, this.card.date) });
        })
    }
    .margin({ left: 8 })
  }

  build() {
    Column() {
      Row() {
        Text(this.card.title).fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
        if (this.card.dateText !== '') {
          Text(this.card.dateText).fontSize(FS_META).fontColor($r('app.color.muted')).margin({ left: 8 })
        }
        Blank()
        if (this.card.lotus !== null) WidgetLotus({ state: this.card.lotus, markSize: 18 })
        if (!this.card.empty) {
          Text(this.card.mediumSummary).fontSize(FS_NOTE).fontColor($r('app.color.text')).margin({ left: 6 })
        }
      }
      .width('100%')
      .height(HEAD_HEIGHT)
      .accessibilityGroup(true)
      .accessibilityText(this.card.accessibilityText)
      .onClick(() => {
        postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(null) });
      })

      if (this.card.empty) {
        Text(this.card.emptyText ?? '').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          .width('100%').layoutWeight(1)
          .onClick(() => {
            postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(null) });
          })
      } else {
        ForEach(this.card.rows, (row: WidgetRow) => {
          this.taskLine(row)
        // 键要含行的完整内容（含名称与撤销态）：否则改名、记录或撤销后同一行不重画。
        }, (row: WidgetRow): string => widgetRowKey(row, this.undoTaskId()))
        if (this.card.overflowText !== null) {
          Text(this.card.overflowText).fontSize(FS_META).fontColor($r('app.color.muted'))
            .width('100%').height(OVERFLOW_HEIGHT).textAlign(TextAlign.End)
            .border({ width: { top: 1 }, color: $r('app.color.rule') })
            .onClick(() => {
              postCardAction(this, { action: 'router', abilityName: 'EntryAbility', params: widgetParams(null) });
            })
        }
      }
    }
    .width('100%')
    .height('100%')
    .padding({ left: 16, right: 16, top: 10 })
    .alignItems(HorizontalAlign.Start)
    .backgroundColor($r('app.color.paper'))
  }
}
