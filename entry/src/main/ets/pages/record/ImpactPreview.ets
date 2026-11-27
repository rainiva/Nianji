import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { ImpactRow, ImpactTotal, ImpactView } from '../../presentation/SequencePanel';
import { stackedAt } from '../../presentation/TextScale';
import { FS_BODY, FS_SECTION, RADIUS_FIELD, SPACE_M, SPACE_S, SPACE_XS } from '../Theme';

/** 影响预览结论标题，留在滚动区外由调用页固定在顶部。 */
@ComponentV2
export struct ImpactTitle {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param title: string;

  build() {
    Text(this.title)
      .fontFamily(this.fonts.title)
      .fontSize(FS_SECTION)
      .fontColor($r('app.color.text'))
      .width('100%')
  }
}

@ComponentV2
struct ImpactChangeValue {
  @Require @Param from: string;
  @Require @Param to: string;

  build() {
    Text() {
      Span(this.from).fontColor($r('app.color.muted'))
      Span(' → ').fontColor($r('app.color.muted'))
      Span(this.to).fontColor($r('app.color.ink')).fontWeight(FontWeight.Medium)
    }.fontSize(FS_BODY)
  }
}

/** 日记录与使用前进度共用的影响中段（变化行与汇总块）；标题与按钮由调用页固定在滚动区外。 */
@ComponentV2
export struct ImpactPreview {
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param impact: ImpactView;
  @Param dimmed: boolean = false;
  @Param summaryBg: ResourceColor = $r('app.color.paper');

  build() {
    Column() {
      ForEach(this.impact.rows, (row: ImpactRow): void => {
        if (stackedAt(this.textScale.fontScale)) {
          Column({ space: SPACE_XS }) {
            Text(row.date).fontSize(FS_BODY).fontColor($r('app.color.muted'))
            ImpactChangeValue({ from: row.from, to: row.to })
          }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ top: 10, bottom: 10 })
            .border({ width: { top: 1 }, color: $r('app.color.rule') })
            .accessibilityGroup(true).accessibilityText(row.accessibility)
        } else {
          Row({ space: SPACE_S }) {
            Text(row.date).fontSize(FS_BODY).fontColor($r('app.color.muted')).flexShrink(0)
            ImpactChangeValue({ from: row.from, to: row.to })
          }.width('100%').justifyContent(FlexAlign.SpaceBetween).alignItems(VerticalAlign.Center)
            .padding({ top: 10, bottom: 10 })
            .border({ width: { top: 1 }, color: $r('app.color.rule') })
            .accessibilityGroup(true).accessibilityText(row.accessibility)
        }
      }, (row: ImpactRow): string => `${row.date}:${row.from}:${row.to}`)

      if (this.impact.totals.length > 0) {
        Column({ space: SPACE_S }) {
          ForEach(this.impact.totals, (item: ImpactTotal): void => {
            if (stackedAt(this.textScale.fontScale)) {
              Column({ space: SPACE_XS }) {
                Text(item.label).fontSize(FS_BODY).fontColor($r('app.color.muted'))
                if (item.from !== null) {
                  ImpactChangeValue({ from: item.from, to: item.to })
                } else {
                  Text(item.to).fontSize(FS_BODY).fontColor($r('app.color.ink')).fontWeight(FontWeight.Medium)
                }
              }.width('100%').alignItems(HorizontalAlign.Start)
                .accessibilityGroup(true).accessibilityText(item.accessibility)
            } else {
              Row({ space: SPACE_S }) {
                Text(item.label).fontSize(FS_BODY).fontColor($r('app.color.muted')).flexShrink(0)
                if (item.from !== null) {
                  ImpactChangeValue({ from: item.from, to: item.to })
                } else {
                  Text(item.to).fontSize(FS_BODY).fontColor($r('app.color.ink')).fontWeight(FontWeight.Medium)
                }
              }.width('100%').justifyContent(FlexAlign.SpaceBetween).alignItems(VerticalAlign.Center)
                .accessibilityGroup(true).accessibilityText(item.accessibility)
            }
          }, (item: ImpactTotal): string => `${item.label}:${item.from ?? ''}:${item.to}`)
        }.width('100%').alignItems(HorizontalAlign.Start)
          .margin({ top: this.impact.rows.length > 0 ? SPACE_M : 0 })
          .padding({ left: 14, right: 14, top: 12, bottom: 12 })
          .borderRadius(RADIUS_FIELD).backgroundColor(this.summaryBg)
      }
    }.width('100%').alignItems(HorizontalAlign.Start).opacity(this.dimmed ? 0.45 : 1)
  }
}
