import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { ImpactRow, ImpactTotal, ImpactView } from '../../presentation/SequencePanel';
import { stackedAt } from '../../presentation/TextScale';
import { FS_BODY, FS_NOTE, FS_SECTION, FS_VALUE, RADIUS_CARD, SPACE_M, SPACE_S, SPACE_XS } from '../Theme';

/** 影响预览结论标题与副注，留在滚动区外由调用页固定在顶部。 */
@ComponentV2
export struct ImpactTitle {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param title: string;
  @Param subtitle: string = '';

  build() {
    Column({ space: SPACE_XS }) {
      Text(this.title)
        .fontFamily(this.fonts.title)
        .fontSize(FS_SECTION)
        .fontColor($r('app.color.text'))
        .width('100%')
      if (this.subtitle !== '') {
        Text(this.subtitle)
          .fontSize(FS_NOTE)
          .fontColor($r('app.color.muted'))
          .width('100%')
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}

@ComponentV2
struct ImpactChangeValue {
  @Require @Param from: string;
  @Require @Param to: string;

  build() {
    Text() {
      Span(this.from).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      Span(' → ').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      Span(this.to).fontSize(FS_VALUE).fontColor($r('app.color.ink')).fontWeight(FontWeight.Medium)
    }
  }
}

/** 日记录与使用前进度共用的半屏影响中段：润玉卡内仅列变化项，卡外单行轻注“下次续读”。 */
@ComponentV2
export struct ImpactPreview {
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param impact: ImpactView;
  @Param dimmed: boolean = false;
  @Param summaryBg: ResourceColor = $r('app.color.surface');

  build() {
    Column() {
      if (this.impact.rows.length > 0 || this.impact.totals.length > 0) {
        Column() {
          ForEach(this.impact.rows, (row: ImpactRow, index: number): void => {
            if (stackedAt(this.textScale.fontScale)) {
              Column({ space: SPACE_XS }) {
                Text(row.date).fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.label'))
                ImpactChangeValue({ from: row.from, to: row.to })
              }
              .width('100%').alignItems(HorizontalAlign.Start)
              .padding({ top: 12, bottom: 12 })
              .border({ width: { top: index === 0 ? 0 : 1 }, color: $r('app.color.rule') })
              .accessibilityGroup(true).accessibilityText(row.accessibility)
            } else {
              Row({ space: SPACE_S }) {
                Text(row.date).fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.label')).flexShrink(0)
                ImpactChangeValue({ from: row.from, to: row.to })
              }
              .width('100%').justifyContent(FlexAlign.SpaceBetween).alignItems(VerticalAlign.Center)
              .padding({ top: 12, bottom: 12 })
              .border({ width: { top: index === 0 ? 0 : 1 }, color: $r('app.color.rule') })
              .accessibilityGroup(true).accessibilityText(row.accessibility)
            }
          }, (row: ImpactRow): string => `${row.date}:${row.from}:${row.to}`)

          ForEach(this.impact.totals, (item: ImpactTotal, index: number): void => {
            if (stackedAt(this.textScale.fontScale)) {
              Column({ space: SPACE_XS }) {
                Text(item.label).fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.label'))
                if (item.from !== null) {
                  ImpactChangeValue({ from: item.from, to: item.to })
                } else {
                  Text(item.to).fontSize(FS_VALUE).fontColor($r('app.color.ink')).fontWeight(FontWeight.Medium)
                }
              }
              .width('100%').alignItems(HorizontalAlign.Start)
              .padding({ top: 12, bottom: 12 })
              .border({ width: { top: this.impact.rows.length > 0 || index > 0 ? 1 : 0 }, color: $r('app.color.rule') })
              .accessibilityGroup(true).accessibilityText(item.accessibility)
            } else {
              Row({ space: SPACE_S }) {
                Text(item.label).fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.label')).flexShrink(0)
                if (item.from !== null) {
                  ImpactChangeValue({ from: item.from, to: item.to })
                } else {
                  Text(item.to).fontSize(FS_VALUE).fontColor($r('app.color.ink')).fontWeight(FontWeight.Medium)
                }
              }
              .width('100%').justifyContent(FlexAlign.SpaceBetween).alignItems(VerticalAlign.Center)
              .padding({ top: 12, bottom: 12 })
              .border({ width: { top: this.impact.rows.length > 0 || index > 0 ? 1 : 0 }, color: $r('app.color.rule') })
              .accessibilityGroup(true).accessibilityText(item.accessibility)
            }
          }, (item: ImpactTotal): string => `${item.label}:${item.from ?? ''}:${item.to}`)
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .padding({ left: 16, right: 16, top: 2, bottom: 2 })
        .borderRadius(RADIUS_CARD)
        .backgroundColor(this.summaryBg)
        .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
      }

      if (this.impact.nextText !== '') {
        if (stackedAt(this.textScale.fontScale)) {
          Column({ space: SPACE_XS }) {
            Text('下次续读').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
            Text(this.impact.nextText).fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.label'))
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
          .margin({ top: SPACE_M })
          .accessibilityGroup(true)
          .accessibilityText(`下次续读 ${this.impact.nextText}`)
        } else {
          Row({ space: SPACE_S }) {
            Text('下次续读').fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(0)
            Text(this.impact.nextText).fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.label'))
              .layoutWeight(1).textAlign(TextAlign.End)
          }
          .width('100%')
          .alignItems(VerticalAlign.Center)
          .margin({ top: SPACE_M })
          .accessibilityGroup(true)
          .accessibilityText(`下次续读 ${this.impact.nextText}`)
        }
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .opacity(this.dimmed ? 0.45 : 1)
  }
}
