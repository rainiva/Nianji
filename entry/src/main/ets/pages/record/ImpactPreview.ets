import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { ImpactRow, ImpactView } from '../../presentation/SequencePanel';
import { stackedAt } from '../../presentation/TextScale';
import type { TextPart } from '../../presentation/TodayView';
import {
  FS_BODY, FS_META, FS_NOTE, FS_SECTION, RADIUS_FIELD, RADIUS_PILL, SPACE_M, SPACE_S, SPACE_XS
} from '../Theme';

/** 日记录与使用前进度共用同一份影响绘制；确认动作由各自的入口持有。 */
@ComponentV2
export struct ImpactPreview {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param impact: ImpactView;
  @Require @Param unit: string;
  @Param dimmed: boolean = false;

  build() {
    Column({ space: SPACE_M }) {
      Column({ space: SPACE_XS }) {
        Text(this.impact.heading).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        Text(this.impact.title).fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text'))
      }.width('100%').alignItems(HorizontalAlign.Start)
      if (this.impact.count !== null && this.impact.countParts !== null) {
        Text() {
          ForEach(this.impact.countParts, (part: TextPart): void => {
            Span(part.text).fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
          }, (part: TextPart, index: number): string => `${index}-${part.text}`)
        }.fontSize(FS_BODY).fontColor($r('app.color.text')).accessibilityText(this.impact.count)
      }
      if (!stackedAt(this.textScale.fontScale)) {
        Row({ space: SPACE_S }) {
          Text('日期').width(72).fontSize(FS_META).fontColor($r('app.color.muted'))
          Text(`${this.unit}数`).width(36).fontSize(FS_META).fontColor($r('app.color.muted'))
          Text(`起始${this.unit}`).layoutWeight(1).fontSize(FS_META).fontColor($r('app.color.muted'))
          Text('完成').layoutWeight(1).fontSize(FS_META).fontColor($r('app.color.muted'))
        }.width('100%').padding({ bottom: 6 }).border({ width: { bottom: 1 }, color: $r('app.color.rule') })
      }
      ForEach(this.impact.rows, (row: ImpactRow): void => {
        if (stackedAt(this.textScale.fontScale)) {
          Column({ space: SPACE_XS }) {
            Text(row.date).fontSize(FS_BODY).fontColor($r('app.color.text'))
            if (row.edited) {
              Text('所改').fontSize(FS_META).fontColor($r('app.color.ink'))
                .padding({ left: 6, right: 6, top: 1, bottom: 1 })
                .border({ width: 1, color: $r('app.color.ink'), radius: RADIUS_PILL })
            }
            Text(`${this.unit}数 ${row.quantity}`).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(`起始${this.unit} ${row.start}`).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(`完成 ${row.books}`).fontSize(FS_BODY).fontColor($r('app.color.text'))
          }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ bottom: 10 }).border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        } else {
          Row({ space: SPACE_S }) {
            Column({ space: SPACE_XS }) {
              Text(row.date).fontSize(FS_BODY).fontColor($r('app.color.text'))
              if (row.edited) {
                Text('所改').fontSize(FS_META).fontColor($r('app.color.ink'))
                  .padding({ left: 6, right: 6, top: 1, bottom: 1 })
                  .border({ width: 1, color: $r('app.color.ink'), radius: RADIUS_PILL })
              }
            }.width(72).alignItems(HorizontalAlign.Start)
            Text(row.quantity).width(36).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(row.start).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(row.books).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.text'))
          }.width('100%').alignItems(VerticalAlign.Top)
            .padding({ bottom: 10 }).border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        }
      }, (row: ImpactRow): string => `${row.date}:${row.start}:${row.books}:${row.quantity}`)
      Column({ space: SPACE_XS }) {
        Text() {
          ForEach(this.impact.booksParts, (part: TextPart): void => {
            Span(part.text).fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
          }, (part: TextPart, index: number): string => `${index}-${part.text}`)
        }.fontSize(FS_BODY).fontColor($r('app.color.text')).accessibilityText(this.impact.books)
        ForEach(this.impact.completions, (text: string): void => {
          Text(text).fontSize(FS_BODY).fontColor($r('app.color.text'))
        }, (text: string): string => text)
        Text() {
          ForEach(this.impact.progressParts, (part: TextPart): void => {
            Span(part.text).fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
          }, (part: TextPart, index: number): string => `${index}-${part.text}`)
        }.fontSize(FS_BODY).fontColor($r('app.color.text')).accessibilityText(this.impact.progress)
      }.width('100%').alignItems(HorizontalAlign.Start)
        .padding({ left: 14, right: 14, top: 12, bottom: 12 })
        .borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.paper'))
      if (this.impact.needsReaffirmation) {
        Text('只有这些日子确实是按新的顺序读的，才确认。如果并非按顺序读，请返回修改。')
          .fontSize(FS_BODY).fontColor($r('app.color.text'))
      }
    }.width('100%').alignItems(HorizontalAlign.Start).opacity(this.dimmed ? 0.45 : 1)
  }
}
