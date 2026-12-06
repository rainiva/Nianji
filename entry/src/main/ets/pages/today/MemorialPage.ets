import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { lunarDayOf } from '../../infrastructure/LunarCalendar';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { nextMemorials } from '../../domain/Observances';
import {
  memorialPageModel, MemorialPageModel, MemorialRowModel, MemorialSection, TEN_FAST_DAYS_NOTE
} from '../../presentation/MemorialList';
import { stackedAt } from '../../presentation/TextScale';
import { SegmentLine } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import {
  FS_BODY, FS_DAY_TITLE, FS_META, FS_NOTE, FS_VALUE, RADIUS_CARD, SPACE_L, SPACE_M, SPACE_S, SPACE_XS,
  TAB_GUTTER
} from '../Theme';

const EMPTY_MODEL: MemorialPageModel = {
  featuredLabel: null,
  featured: null,
  sections: [],
  fastDaysNote: TEN_FAST_DAYS_NOTE,
};

@ComponentV2
struct MemorialRow {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param row: MemorialRowModel;
  @Param featured: boolean = false;
  @Param showTopDivider: boolean = false;

  private accentColor(): ResourceColor {
    if (this.row.isToday) return $r('app.color.gold_text');
    return this.featured ? $r('app.color.ink') : $r('app.color.muted');
  }

  @Builder
  countdownView(): void {
    if (this.featured) {
      if (this.row.isToday) {
        Text(this.row.countdown)
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.gold_text'))
          .flexShrink(0)
      } else {
        Text() {
          Span('还有 ').fontSize(FS_META).fontColor($r('app.color.muted'))
          Span(`${this.row.daysAway}`).fontSize(FS_DAY_TITLE).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
          Span(' 天').fontSize(FS_META).fontColor($r('app.color.muted'))
        }
        .flexShrink(0)
      }
    } else {
      Text(this.row.countdown)
        .fontSize(FS_NOTE)
        .fontWeight(this.row.isToday ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.accentColor())
        .flexShrink(0)
    }
  }

  build() {
    Column() {
      if (this.showTopDivider) {
        Row() {
          Row().width('100%').height(1).backgroundColor($r('app.color.rule')).animation(null)
        }.width('100%').padding({ left: SPACE_S, right: SPACE_S })
      }
      Column({ space: SPACE_XS }) {
        if (stackedAt(this.textScale.fontScale)) {
          Text(this.row.name)
            .fontFamily(this.fonts.name)
            .fontSize(FS_VALUE)
            .fontColor($r('app.color.text'))
          SegmentLine({ segments: this.row.detailSegments, fontSize: FS_NOTE, fontColor: $r('app.color.muted') })
          this.countdownView()
        } else {
          Row({ space: SPACE_M }) {
            Column({ space: SPACE_XS }) {
              Text(this.row.name)
                .fontFamily(this.fonts.name)
                .fontSize(FS_VALUE)
                .fontColor($r('app.color.text'))
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              Text(this.row.detail)
                .fontSize(FS_NOTE)
                .fontColor($r('app.color.muted'))
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
            }.alignItems(HorizontalAlign.Start).layoutWeight(1)
            this.countdownView()
          }.width('100%').alignItems(VerticalAlign.Center)
        }
      }
      .id(this.row.id)
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .padding({ left: 14, right: 14, top: 12, bottom: 12 })
      .accessibilityGroup(true)
      .accessibilityText(this.row.spoken)
    }.width('100%')
  }
}

/** 佛菩萨纪念日（方案 A）：宣纸通底 + 顶部 EdgeFog 渐进柔雾 + “最近／今日”独立润玉轻卡 + 年份润玉大卡 + 底部十斋日注脚。 */
@ComponentV2
export struct MemorialPage {
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local model: MemorialPageModel = EMPTY_MODEL;
  @Local headerHeight: number = 60 + safeAreaSignal.top;
  @Local topFog: boolean = false;
  private scroller: Scroller = new Scroller();

  private updateFog(): void {
    const offset = this.scroller.currentOffset();
    if (offset === undefined) return;
    const next = offset.yOffset > 2;
    if (next !== this.topFog) this.topFog = next;
  }

  build() {
    NavDestination() {
      Stack({ alignContent: Alignment.Top }) {
        Scroll(this.scroller) {
          Column() {
            Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
            Column({ space: SPACE_L }) {
              if (this.model.featured !== null && this.model.featuredLabel !== null) {
                Column({ space: SPACE_S }) {
                  Text(this.model.featuredLabel)
                    .fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%')
                  Column() {
                    MemorialRow({ row: this.model.featured, featured: true, showTopDivider: false })
                  }
                  .width('100%')
                  .backgroundColor($r('app.color.surface'))
                  .borderRadius(RADIUS_CARD)
                  .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
                  .clip(true)
                }.width('100%').alignItems(HorizontalAlign.Start)
              }

              ForEach(this.model.sections, (section: MemorialSection) => {
                Column({ space: SPACE_S }) {
                  Text(section.title)
                    .fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%')
                  Column() {
                    ForEach(section.rows, (row: MemorialRowModel, index: number) => {
                      MemorialRow({ row: row, featured: false, showTopDivider: index > 0 })
                    }, (row: MemorialRowModel): string => row.id)
                  }
                  .width('100%')
                  .backgroundColor($r('app.color.surface'))
                  .borderRadius(RADIUS_CARD)
                  .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
                  .clip(true)
                }.width('100%').alignItems(HorizontalAlign.Start)
              }, (section: MemorialSection): string => section.title)

              Text(this.model.fastDaysNote)
                .fontSize(FS_META)
                .lineHeight(FS_META * 1.6)
                .fontColor($r('app.color.muted'))
                .width('100%')
            }
            .width('100%')
            .alignItems(HorizontalAlign.Start)
            .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: SPACE_XS, bottom: this.safeArea.bottom + 28 })
          }.width('100%').alignItems(HorizontalAlign.Start)
        }
        .id('memorial-list')
        .width('100%')
        .height('100%')
        .align(Alignment.Top)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
        .onDidScroll((): void => this.updateFog())

        PageHeader({
          title: '佛菩萨纪念日',
          fog: true,
          topFog: this.topFog,
          onHeaderHeight: (height: number): void => { this.headerHeight = height; },
          onBack: (): void => { this.stack.pop('back'); },
        })
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onReady((context: NavDestinationContext): void => {
        const start = context.pathInfo.param as string;
        this.headerHeight = 60 + this.safeArea.top;
        this.model = memorialPageModel(nextMemorials(start, lunarDayOf));
      })
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
