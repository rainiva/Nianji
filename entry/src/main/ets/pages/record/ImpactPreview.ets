import { ImpactRow, ImpactView } from '../../presentation/SequencePanel';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import {
  FS_BODY, FS_NOTE, SPACE_M, SPACE_S, SPACE_XS
} from '../Theme';

/** 日记录与使用前进度共用同一份影响绘制；确认动作由各自的入口持有。 */
@ComponentV2
export struct ImpactPreview {
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param impact: ImpactView;
  @Require @Param unit: string;
  @Param dimmed: boolean = false;

  build() {
    Column({ space: SPACE_M }) {
      Text(this.impact.heading).fontSize(FS_BODY).fontColor($r('app.color.text'))
      if (this.impact.count !== null) {
        Text(this.impact.count).fontSize(FS_BODY).fontColor($r('app.color.text'))
      }
      if (!stackedAt(this.textScale.fontScale)) {
        Row({ space: SPACE_S }) {
          Text('日期').width(72).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          Text(`${this.unit}数`).width(36).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          Text(`起始${this.unit}`).layoutWeight(1).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
          Text('完成').layoutWeight(1).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }.width('100%')
      }
      ForEach(this.impact.rows, (row: ImpactRow): void => {
        if (stackedAt(this.textScale.fontScale)) {
          Column({ space: SPACE_XS }) {
            Text(row.date).fontSize(FS_BODY).fontColor($r('app.color.text'))
            if (row.edited) { Text('所改').fontSize(FS_NOTE).fontColor($r('app.color.ink')) }
            Text(`${this.unit}数 ${row.quantity}`).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(`起始${this.unit} ${row.start}`).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(`完成 ${row.books}`).fontSize(FS_BODY).fontColor($r('app.color.text'))
          }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ bottom: 10 }).border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        } else {
          Row({ space: SPACE_S }) {
            Column({ space: SPACE_XS }) {
              Text(row.date).fontSize(FS_BODY).fontColor($r('app.color.text'))
              if (row.edited) { Text('所改').fontSize(FS_NOTE).fontColor($r('app.color.ink')) }
            }.width(72).alignItems(HorizontalAlign.Start)
            Text(row.quantity).width(36).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(row.start).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.text'))
            Text(row.books).layoutWeight(1).fontSize(FS_BODY).fontColor($r('app.color.text'))
          }.width('100%').alignItems(VerticalAlign.Top)
            .padding({ bottom: 10 }).border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        }
      }, (row: ImpactRow): string => `${row.date}:${row.start}:${row.books}:${row.quantity}`)
      Text(this.impact.books).fontSize(FS_BODY).fontColor($r('app.color.text'))
      ForEach(this.impact.completions, (text: string): void => {
        Text(text).fontSize(FS_BODY).fontColor($r('app.color.text'))
      }, (text: string): string => text)
      Text(this.impact.progress).fontSize(FS_BODY).fontColor($r('app.color.text'))
      if (this.impact.needsReaffirmation) {
        Text('只有这些日子确实是按新的顺序读的，才确认。如果并非按顺序读，请返回修改。')
          .fontSize(FS_BODY).fontColor($r('app.color.text'))
      }
    }.width('100%').alignItems(HorizontalAlign.Start).opacity(this.dimmed ? 0.45 : 1)
  }
}
