import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { lunarDayOf } from '../../infrastructure/LunarCalendar';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { nextMemorials } from '../../domain/Observances';
import { memorialSections, MemorialRowModel, MemorialSection } from '../../presentation/MemorialList';
import { stackedAt } from '../../presentation/TextScale';
import { SegmentLine } from '../form/FormParts';
import { Icon, ICON_BACK } from '../Icon';
import { FS_BODY, FS_NOTE, FS_SECTION, GUTTER, MIN_TOUCH, SPACE_M, SPACE_XS } from '../Theme';

/** 佛菩萨纪念日：从今日页点日期行进入，参数是修习日。只读，规则见 domain/Observances。 */
@ComponentV2
export struct MemorialPage {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local sections: MemorialSection[] = [];

  build() {
    NavDestination() {
      Column() {
        Row({ space: SPACE_XS }) {
          Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_BACK }) }
            .width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor(Color.Transparent).accessibilityText('返回')
            .onClick((): void => { this.stack.pop('back'); })
          Text('佛菩萨纪念日').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }.width('100%').padding({ left: 0, right: 12, top: 4, bottom: 8 })
        Scroll() {
          Column() {
            ForEach(this.sections, (section: MemorialSection) => {
              Text(section.title).fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%')
                .padding({ top: SPACE_M, bottom: SPACE_XS })
              ForEach(section.rows, (row: MemorialRowModel, index: number) => {
                if (index > 0) {
                  Divider().strokeWidth(1).color($r('app.color.rule'))
                }
                Column({ space: SPACE_XS }) {
                  if (stackedAt(this.textScale.fontScale)) {
                    Text(row.name).fontSize(FS_BODY).fontColor($r('app.color.text'))
                    SegmentLine({ segments: row.detailSegments, fontSize: FS_NOTE, fontColor: $r('app.color.muted') })
                    Text(row.countdown).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                  } else {
                    Row({ space: SPACE_M }) {
                      Column({ space: SPACE_XS }) {
                        Text(row.name).fontSize(FS_BODY).fontColor($r('app.color.text'))
                        Text(row.detail).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
                      Text(row.countdown).fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(0)
                    }.width('100%').alignItems(VerticalAlign.Center)
                  }
                }
                .id(row.id).width('100%').alignItems(HorizontalAlign.Start).padding({ top: 12, bottom: 12 })
                .accessibilityGroup(true).accessibilityText(row.spoken)
              }, (row: MemorialRowModel): string => row.id)
            }, (section: MemorialSection): string => section.title)
          }.width('100%').padding({ left: GUTTER, right: GUTTER, bottom: 28 })
        }
        .id('memorial-list').width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onReady((context: NavDestinationContext): void => {
        const start = context.pathInfo.param as string;
        this.sections = memorialSections(nextMemorials(start, lunarDayOf));
      })
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
