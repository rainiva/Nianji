/**
 * 「回顾与报数」页面（ADR-034）：月度 / 年度 / 自定义三段同构现算，宣纸通底双指标 + 唯一润玉「各项日课」大卡
 * + 宣纸自由选品 + 当期回向与备注折叠区 + 底部空心胶囊唤起半屏「报数纸笺」。
 */
import type { LocalDate } from '../../domain/LocalDate';
import type { RangeFreeItem, RangeMilestone, RangeNoteItem, RangeReviewView, RangeTaskItem } from '../../domain/RangeStats';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { motionReduced } from '../../infrastructure/Feedback';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { errorMessage } from '../../presentation/Errors';
import { grouped, localDate, monthDay } from '../../presentation/Format';
import { LatestRead } from '../../presentation/LatestRead';
import {
  canStepNextMonth, canStepNextYear, CUSTOM_PRESETS, CustomPreset, CustomPresetOption,
  customPresetRange, DateRange, matchingCustomPreset, milestoneSummaryText, periodHeading,
  periodRange, rangeTaskRowText, reportDatePrefix, ReviewTab, shiftReviewMonth, shiftReviewYear,
  yearMonthOf
} from '../../presentation/ReviewView';
import { stackedAt } from '../../presentation/TextScale';
import { Icon, ICON_CHEVRON, ICON_CHEVRON_LEFT } from '../Icon';
import { ChoiceFrame, LoadFailure, OutlineWideButton, SegmentOption, SegmentSwitch } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { appearEffect, expandAnimation, ExpandChevron, expandEffect } from '../Motion';
import { CardPressFeedback, circlePressFeedback, pressFeedback } from '../PressFeedback';
import { LotusMark } from '../today/LotusMark';
import { ReportSheet } from './ReportSheet';
import {
  EXPAND_MS, FS_BODY, FS_DAY_TITLE, FS_META, FS_NAME, FS_NOTE, FS_TITLE, FS_VALUE, GUTTER, MIN_TOUCH,
  NOTICE_MS, RADIUS_CARD, RADIUS_FIELD, RADIUS_PILL, RADIUS_SHEET, SPACE_L, SPACE_M, SPACE_S, SPACE_XS
} from '../Theme';

const REVIEW_TABS: SegmentOption[] = [
  { label: '月度', value: 'MONTH', id: 'review-tab-month' },
  { label: '年度', value: 'YEAR', id: 'review-tab-year' },
  { label: '自定义', value: 'CUSTOM', id: 'review-tab-custom' },
];

const CUSTOM_PRESET_ROWS: CustomPresetOption[][] = [
  CUSTOM_PRESETS.slice(0, 2),
  CUSTOM_PRESETS.slice(2, 4),
];

const DATE_FIELD_FEEDBACK: CardPressFeedback = new CardPressFeedback($r('app.color.surface'), RADIUS_FIELD);

/** 自定义区间轻胶囊：常规字号 1×4 均分单排（32vp 轻高度 + 外扩 48vp 触控区），大字号自动 2×2 对称。 */
@ComponentV2
struct ReviewPresetChip {
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param option: CustomPresetOption;
  @Param selected: boolean = false;
  @Event onSelect: () => void = (): void => {};

  build() {
    Button(this.option.label)
      .id(`review-preset-${this.option.preset}`)
      .type(ButtonType.Capsule)
      .layoutWeight(1)
      .height(stackedAt(this.textScale.fontScale) ? undefined : 32)
      .constraintSize({ minHeight: stackedAt(this.textScale.fontScale) ? MIN_TOUCH : 32 })
      .padding({ left: SPACE_S, right: SPACE_S, top: stackedAt(this.textScale.fontScale) ? SPACE_XS : 0,
        bottom: stackedAt(this.textScale.fontScale) ? SPACE_XS : 0 })
      .fontSize(FS_NOTE)
      .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_NOTE })
      .fontWeight(this.selected ? FontWeight.Medium : FontWeight.Normal)
      .fontColor(this.selected ? $r('app.color.ink') : $r('app.color.text'))
      .attributeModifier(new ChoiceFrame(this.selected, RADIUS_PILL))
      .responseRegion(stackedAt(this.textScale.fontScale)
        ? { x: 0, y: 0, width: '100%', height: '100%' } : { x: 0, y: -8, width: '100%', height: MIN_TOUCH })
      .accessibilityText(this.selected ? `${this.option.label}，已选中` : this.option.label)
      .onClick((): void => this.onSelect())
  }
}

@ComponentV2
struct ReviewTaskRow {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param item: RangeTaskItem;
  @Param showRule: boolean = false;

  build() {
    Column() {
      if (this.showRule) {
        Row()
          .width('calc(100% - 32vp)')
          .height(0.5)
          .backgroundColor($r('app.color.rule'))
      }
      if (stackedAt(this.textScale.fontScale)) {
        Column({ space: SPACE_XS }) {
          Text(this.item.name)
            .id(`review-task-name-${this.item.taskId}`)
            .fontFamily(this.fonts.name)
            .fontSize(FS_NAME)
            .fontColor(this.item.archived ? $r('app.color.muted') : $r('app.color.text'))
            .maxLines(3)
            .width('100%')
          Text(rangeTaskRowText(this.item).value)
            .id(`review-task-value-${this.item.taskId}`)
            .fontSize(FS_VALUE)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.item.archived ? $r('app.color.muted') : $r('app.color.text'))
            .width('100%')
          Text(rangeTaskRowText(this.item).note)
            .fontSize(FS_NOTE)
            .fontColor($r('app.color.muted'))
            .width('100%')
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
        .padding({ left: SPACE_M, right: SPACE_M, top: 14, bottom: 14 })
      } else {
        Row({ space: SPACE_S }) {
          Column({ space: SPACE_XS }) {
            Text(this.item.name)
              .id(`review-task-name-${this.item.taskId}`)
              .fontFamily(this.fonts.name)
              .fontSize(FS_NAME)
              .fontColor(this.item.archived ? $r('app.color.muted') : $r('app.color.text'))
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .width('100%')
            Text(rangeTaskRowText(this.item).note)
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.muted'))
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .width('100%')
          }
          .layoutWeight(1)
          .alignItems(HorizontalAlign.Start)
          Text(rangeTaskRowText(this.item).value)
            .id(`review-task-value-${this.item.taskId}`)
            .fontSize(FS_VALUE)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.item.archived ? $r('app.color.muted') : $r('app.color.text'))
            .maxLines(1)
            .flexShrink(0)
        }
        .width('100%')
        .constraintSize({ minHeight: MIN_TOUCH })
        .padding({ left: SPACE_M, right: SPACE_M, top: 14, bottom: 14 })
        .alignItems(VerticalAlign.Center)
      }
    }
    .id(`review-task-${this.item.taskId}`)
    .width('100%')
    .alignItems(HorizontalAlign.Center)
    .accessibilityGroup(true)
    .accessibilityText(`${this.item.name}，${rangeTaskRowText(this.item).value}，${rangeTaskRowText(this.item).note}`)
  }
}

@ComponentV2
struct ReviewNoteRow {
  @Require @Param note: RangeNoteItem;
  @Param showTopGap: boolean = false;

  build() {
    Column({ space: SPACE_XS }) {
      Text(monthDay(this.note.date))
        .fontSize(FS_META)
        .fontColor($r('app.color.muted'))
        .width('100%')
      Row({ space: SPACE_S }) {
        Column()
          .width(2)
          .constraintSize({ minHeight: FS_BODY })
          .backgroundColor($r('app.color.rule'))
          .alignSelf(ItemAlign.Stretch)
          .flexShrink(0)
        Text(this.note.content)
          .fontSize(FS_BODY)
          .fontColor($r('app.color.text'))
          .lineHeight(FS_BODY * 1.55)
          .layoutWeight(1)
      }
      .width('100%')
      .alignItems(VerticalAlign.Top)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .margin({ top: this.showTopGap ? SPACE_M : 0 })
    .accessibilityGroup(true)
    .accessibilityText(`${monthDay(this.note.date)}，${this.note.content}`)
  }
}

@ComponentV2
export struct ReviewPage {
  @Local fonts: FontSignal = fontSignal;
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Local signals: AppSignals = appSignals;
  @Param stack: NavPathStack = new NavPathStack();

  @Local headerHeight: number = 60 + safeAreaSignal.top;
  @Local topFog: boolean = false;
  @Local today: LocalDate = '';
  @Local tab: ReviewTab = 'MONTH';
  @Local year: number = 2026;
  @Local month: number = 1;
  @Local customFrom: LocalDate = '';
  @Local customTo: LocalDate = '';

  @Local view: RangeReviewView | null = null;
  @Local failure: string | null = null;
  @Local notesExpanded: boolean = false;
  @Local reportOpen: boolean = false;
  @Local copyToast: string = '';

  private scroller: Scroller = new Scroller();
  private reader: LatestRead<RangeReviewView> = new LatestRead<RangeReviewView>();
  private toastTimer: number | null = null;
  private pendingScrollNotes: boolean = false;
  private scrollViewportTop: number = 0;
  private scrollViewportBottom: number = 0;

  aboutToDisappear(): void {
    this.clearToastTimer();
  }

  @Monitor('signals.foregrounds', 'signals.dataVersion')
  onDataChanged(): void {
    if (this.today !== '') this.reload();
  }

  private clearToastTimer(): void {
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }

  private showCopiedToast(): void {
    this.clearToastTimer();
    this.copyToast = '已复制报数文字';
    this.toastTimer = setTimeout((): void => {
      this.toastTimer = null;
      this.copyToast = '';
    }, NOTICE_MS);
  }

  private updateFog(): void {
    const offset = this.scroller.currentOffset();
    if (offset === undefined) return;
    const next = offset.yOffset > 2;
    if (next !== this.topFog) this.topFog = next;
  }

  private activeRange(): DateRange {
    if (this.tab === 'CUSTOM') {
      return { from: this.customFrom, to: this.customTo };
    }
    return periodRange(this.tab, this.year, this.month, this.today);
  }

  private async loadInitial(): Promise<void> {
    this.failure = null;
    try {
      const services = await appServices();
      const now = await services.settings.today();
      if (this.today === '') {
        const ym = yearMonthOf(now);
        this.today = now;
        this.year = ym.year;
        this.month = ym.month;
        const preset = customPresetRange('7D', now);
        this.customFrom = preset.from;
        this.customTo = preset.to;
      } else {
        this.today = now;
      }
      await this.reload();
    } catch (error) {
      this.failure = errorMessage(error as Error, 'LOAD');
    }
  }

  private async reload(): Promise<void> {
    if (this.today === '') {
      await this.loadInitial();
      return;
    }
    this.failure = null;
    const range = this.activeRange();
    try {
      const result = await this.reader.read(async (current: () => boolean): Promise<RangeReviewView | null> => {
        const services = await appServices();
        return current() ? services.reviews.rangeReview(range.from, range.to) : null;
      });
      if (result !== null) this.view = result;
    } catch (error) {
      this.failure = errorMessage(error as Error, 'LOAD');
    }
  }

  private switchTab(value: string): void {
    const next = value as ReviewTab;
    if (next === this.tab) return;
    this.tab = next;
    this.notesExpanded = false;
    this.pendingScrollNotes = false;
    this.reload();
  }

  private stepPeriod(delta: number): void {
    if (this.today === '') return;
    if (this.tab === 'MONTH') {
      const next = shiftReviewMonth(this.year, this.month, delta, this.today);
      if (next.year === this.year && next.month === this.month) return;
      this.year = next.year;
      this.month = next.month;
    } else if (this.tab === 'YEAR') {
      const nextYear = shiftReviewYear(this.year, delta, this.today);
      if (nextYear === this.year) return;
      this.year = nextYear;
    }
    this.notesExpanded = false;
    this.pendingScrollNotes = false;
    this.reload();
  }

  private selectPreset(preset: CustomPreset): void {
    if (this.today === '') return;
    const range = customPresetRange(preset, this.today);
    this.customFrom = range.from;
    this.customTo = range.to;
    this.notesExpanded = false;
    this.pendingScrollNotes = false;
    this.reload();
  }

  private toDate(iso: LocalDate): Date {
    const parts = iso.split('-').map((p: string): number => Number(p));
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  private pickCustomDate(which: 'FROM' | 'TO'): void {
    if (this.today === '') return;
    const current = which === 'FROM' ? this.customFrom : this.customTo;
    this.getUIContext().showDatePickerDialog({
      start: new Date(2000, 0, 1),
      end: this.toDate(this.today),
      selected: this.toDate(current),
      onDateAccept: (value: Date): void => {
        let picked = localDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
        if (picked > this.today) picked = this.today;
        if (which === 'FROM') {
          this.customFrom = picked;
          if (this.customTo < picked) this.customTo = picked;
        } else {
          this.customTo = picked;
          if (this.customFrom > picked) this.customFrom = picked;
        }
        this.notesExpanded = false;
        this.pendingScrollNotes = false;
        this.reload();
      },
    });
  }

  /** 展开底部回向与备注后，将展开内容顺滑推入视野（最多露出约 220vp 防长列表滚过头，且不把标题推出顶栏）。 */
  private revealExpandedNotes(area: Area): void {
    const listHeight = Number(area.height);
    if (!this.pendingScrollNotes || listHeight <= 0 || this.scrollViewportBottom <= 0) return;
    this.pendingScrollNotes = false;
    const listTop = Number(area.globalPosition.y);
    const desiredVisible = Math.min(listHeight, 220);
    const needed = (listTop + desiredVisible + SPACE_M) - this.scrollViewportBottom;
    if (needed <= 4) return;
    const maxSafePush = Math.max(0, (listTop - MIN_TOUCH) - (this.scrollViewportTop + this.headerHeight + SPACE_M));
    const push = Math.min(needed, maxSafePush);
    if (push <= 4) return;
    const offset = this.scroller.currentOffset();
    const currentY = offset === undefined ? 0 : offset.yOffset;
    this.scroller.scrollTo({
      xOffset: 0,
      yOffset: currentY + push,
      animation: motionReduced() ? false : { duration: EXPAND_MS, curve: Curve.EaseOut },
    });
  }

  @Computed
  get canStepNext(): boolean {
    if (this.today === '') return false;
    if (this.tab === 'MONTH') return canStepNextMonth(this.year, this.month, this.today);
    if (this.tab === 'YEAR') return canStepNextYear(this.year, this.today);
    return false;
  }

  @Computed
  get hasReportItems(): boolean {
    return this.view !== null && (this.view.tasks.length > 0 || this.view.freeScriptures.length > 0);
  }

  @Computed
  get milestoneLine(): string {
    if (this.view === null || this.view.milestones.length === 0) return '';
    const names = this.view.milestones.map((item: RangeMilestone): string => item.name);
    return milestoneSummaryText(this.tab, names);
  }

  @Builder
  periodSelector(): void {
    if (this.tab === 'CUSTOM') {
      Column({ space: SPACE_M }) {
        if (stackedAt(this.textScale.fontScale)) {
          Column({ space: SPACE_S }) {
            ForEach(CUSTOM_PRESET_ROWS, (row: CustomPresetOption[], rowIndex: number): void => {
              Row({ space: SPACE_S }) {
                ForEach(row, (option: CustomPresetOption): void => {
                  ReviewPresetChip({
                    option: option,
                    selected: this.today !== '' && matchingCustomPreset(this.customFrom, this.customTo, this.today) === option.preset,
                    onSelect: (): void => this.selectPreset(option.preset),
                  })
                }, (option: CustomPresetOption): string => option.preset)
              }.width('100%')
            }, (row: CustomPresetOption[], rowIndex: number): string => `${rowIndex}`)
          }.width('100%')
        } else {
          Row({ space: SPACE_S }) {
            ForEach(CUSTOM_PRESETS, (option: CustomPresetOption): void => {
              ReviewPresetChip({
                option: option,
                selected: this.today !== '' && matchingCustomPreset(this.customFrom, this.customTo, this.today) === option.preset,
                onSelect: (): void => this.selectPreset(option.preset),
              })
            }, (option: CustomPresetOption): string => option.preset)
          }.width('100%')
        }

        Row({ space: SPACE_S }) {
          Row() {
            Text(this.customFrom)
              .id('review-custom-from')
              .fontSize(FS_BODY)
              .fontColor($r('app.color.text'))
              .maxLines(1)
              .minFontSize(FS_NOTE)
              .maxFontSize(FS_BODY)
              .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
          }
          .layoutWeight(1)
          .constraintSize({ minHeight: MIN_TOUCH })
          .justifyContent(FlexAlign.Center)
          .padding({ left: SPACE_S, right: SPACE_S })
          .border({ width: 0.75, color: $r('app.color.card_border'), radius: RADIUS_FIELD })
          .attributeModifier(DATE_FIELD_FEEDBACK)
          .accessibilityGroup(true)
          .accessibilityText(`开始日期 ${this.customFrom}`)
          .onClick((): void => this.pickCustomDate('FROM'))

          Text('至')
            .fontSize(FS_NOTE)
            .fontColor($r('app.color.muted'))
            .flexShrink(0)

          Row() {
            Text(this.customTo)
              .id('review-custom-to')
              .fontSize(FS_BODY)
              .fontColor($r('app.color.text'))
              .maxLines(1)
              .minFontSize(FS_NOTE)
              .maxFontSize(FS_BODY)
              .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
          }
          .layoutWeight(1)
          .constraintSize({ minHeight: MIN_TOUCH })
          .justifyContent(FlexAlign.Center)
          .padding({ left: SPACE_S, right: SPACE_S })
          .border({ width: 0.75, color: $r('app.color.card_border'), radius: RADIUS_FIELD })
          .attributeModifier(DATE_FIELD_FEEDBACK)
          .accessibilityGroup(true)
          .accessibilityText(`结束日期 ${this.customTo}`)
          .onClick((): void => this.pickCustomDate('TO'))
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)
      }
      .width('100%')
    } else {
      Row() {
        Button({ type: ButtonType.Circle }) {
          Icon({ path: ICON_CHEVRON_LEFT, iconSize: 20, color: $r('app.color.text') })
        }
        .id('review-period-prev')
        .width(MIN_TOUCH).height(MIN_TOUCH)
        .backgroundColor(Color.Transparent)
        .stateEffect(false)
        .attributeModifier(circlePressFeedback)
        .accessibilityText(this.tab === 'MONTH' ? '上一个月' : '上一年')
        .onClick((): void => this.stepPeriod(-1))

        Column({ space: SPACE_XS }) {
          Text(periodHeading(this.tab, this.year, this.month))
            .id('review-period-heading')
            .fontFamily(this.fonts.title)
            .fontSize(FS_DAY_TITLE)
            .fontColor($r('app.color.text'))
            .maxLines(1)
          if (this.view !== null) {
            Text(reportDatePrefix(this.view.from, this.view.to))
              .fontSize(FS_META)
              .fontColor($r('app.color.muted'))
              .maxLines(1)
          }
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Center)

        Button({ type: ButtonType.Circle }) {
          Icon({ path: ICON_CHEVRON, iconSize: 20, color: this.canStepNext ? $r('app.color.text') : $r('app.color.muted') })
        }
        .id('review-period-next')
        .width(MIN_TOUCH).height(MIN_TOUCH)
        .backgroundColor(Color.Transparent)
        .opacity(this.canStepNext ? 1 : 0.35)
        .enabled(this.canStepNext)
        .stateEffect(false)
        .attributeModifier(circlePressFeedback)
        .accessibilityText(this.tab === 'MONTH' ? '下一个月' : '下一年')
        .onClick((): void => this.stepPeriod(1))
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)
    }
  }

  @Builder
  reportSheetBuilder(): void {
    if (this.view !== null) {
      ReportSheet({
        from: this.view.from,
        to: this.view.to,
        tasks: this.view.tasks,
        freeScriptures: this.view.freeScriptures,
        onCopied: (): void => {
          this.reportOpen = false;
          this.showCopiedToast();
        },
        onClose: (): void => {
          this.reportOpen = false;
        },
      })
    }
  }

  @Builder
  reviewBody(): void {
    if (this.view !== null) {
      if (!this.hasReportItems) {
        Column({ space: SPACE_M }) {
          LotusMark({ state: 'EMPTY', markSize: 64, label: '', seamColor: $r('app.color.paper') })
            .accessibilityLevel('no')
          Text('这段时间没有修习记录')
            .id('review-empty')
            .fontSize(FS_BODY)
            .fontColor($r('app.color.muted'))
            .textAlign(TextAlign.Center)
        }
        .width('100%')
        .padding({ top: 56, bottom: 32 })
        .alignItems(HorizontalAlign.Center)
      } else {
        // 宣纸通底双指标 + 纯金色圆满轻注
        Column({ space: SPACE_S }) {
          Row() {
            Column({ space: SPACE_XS }) {
              Text(`${this.view.recordedDays}`)
                .id('review-recorded-days')
                .fontSize(FS_TITLE)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.text'))
              Text('记录天数')
                .fontSize(FS_META)
                .fontColor($r('app.color.muted'))
            }
            .layoutWeight(1)
            .alignItems(HorizontalAlign.Center)

            Row()
              .width(0.5)
              .height(36)
              .backgroundColor($r('app.color.rule'))

            Column({ space: SPACE_XS }) {
              Text(`${this.view.reachedDays}`)
                .id('review-reached-days')
                .fontSize(FS_TITLE)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.text'))
              Text('达标天数')
                .fontSize(FS_META)
                .fontColor($r('app.color.muted'))
            }
            .layoutWeight(1)
            .alignItems(HorizontalAlign.Center)
          }
          .width('100%')
          .padding({ top: SPACE_S, bottom: SPACE_S })
          .alignItems(VerticalAlign.Center)

          if (this.milestoneLine !== '') {
            Text(this.milestoneLine)
              .id('review-milestone-summary')
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.gold_text'))
              .textAlign(TextAlign.Center)
              .width('100%')
          }
        }
        .width('100%')

        // 唯一润玉「各项日课」大卡（无右箭头）
        if (this.view.tasks.length > 0) {
          Column({ space: SPACE_S }) {
            Text('各项日课')
              .fontSize(FS_META)
              .fontColor($r('app.color.muted'))
              .width('100%')
            Column() {
              ForEach(this.view.tasks, (item: RangeTaskItem, index: number): void => {
                ReviewTaskRow({ item: item, showRule: index > 0 })
              }, (item: RangeTaskItem): string => item.taskId)
            }
            .id('review-tasks-card')
            .width('100%')
            .borderRadius(RADIUS_CARD)
            .backgroundColor($r('app.color.surface'))
            .border({ width: 0.75, color: $r('app.color.card_border'), radius: RADIUS_CARD })
            .clip(true)
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
        }

        // 宣纸面自由选品列表（只读展示行不强撑 MIN_TOUCH，与上下分组保持匀称 24vp 节拍）
        if (this.view.freeScriptures.length > 0) {
          Column({ space: SPACE_XS }) {
            Text('自由选品')
              .fontSize(FS_META)
              .fontColor($r('app.color.muted'))
              .width('100%')
            ForEach(this.view.freeScriptures, (item: RangeFreeItem, index: number): void => {
              Column() {
                if (index > 0) {
                  Row().width('100%').height(0.5).backgroundColor($r('app.color.rule'))
                }
                Row({ space: SPACE_S }) {
                  Text(item.title)
                    .fontFamily(this.fonts.name)
                    .fontSize(FS_BODY)
                    .fontColor($r('app.color.text'))
                    .layoutWeight(1)
                  Text(`${grouped(item.instances)} ${item.segmentUnit}次`)
                    .fontSize(FS_BODY)
                    .fontColor($r('app.color.muted'))
                    .flexShrink(0)
                }
                .id(`review-free-${item.scriptureId}`)
                .width('100%')
                .padding({
                  top: index === 0 ? SPACE_XS : SPACE_S,
                  bottom: index === this.view!.freeScriptures.length - 1 ? 0 : SPACE_S,
                })
                .alignItems(VerticalAlign.Center)
              }
              .width('100%')
            }, (item: RangeFreeItem): string => item.scriptureId)
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
        }
      }

      // 当期回向与备注折叠区（独立于修习记录；视觉收紧贴齐分组节拍，常规字号借 responseRegion 维持 48vp 热区，展开后平滑上推）
      if (this.view.notes.length > 0) {
        Column({ space: stackedAt(this.textScale.fontScale) ? SPACE_S : SPACE_M }) {
          Row({ space: SPACE_S }) {
            Text(`当期回向与备注（${this.view.notes.length}）`)
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.muted'))
              .layoutWeight(1)
            ExpandChevron({ expanded: this.notesExpanded })
          }
          .id('review-notes-toggle')
          .width('calc(100% + 20vp)')
          .margin(stackedAt(this.textScale.fontScale)
            ? { left: -10, right: -10 } : { left: -10, right: -10, top: -SPACE_S, bottom: -SPACE_S })
          .constraintSize({ minHeight: stackedAt(this.textScale.fontScale) ? MIN_TOUCH : undefined })
          .padding({ left: 10, right: 10, top: SPACE_S, bottom: SPACE_S })
          .responseRegion(stackedAt(this.textScale.fontScale)
            ? { x: 0, y: 0, width: '100%', height: '100%' } : { x: 0, y: -7, width: '100%', height: MIN_TOUCH })
          .alignItems(VerticalAlign.Center)
          .attributeModifier(pressFeedback)
          .accessibilityGroup(true)
          .accessibilityText(`当期回向与备注，共 ${this.view.notes.length} 条，${this.notesExpanded ? '已展开' : '已收起'}`)
          .onClick((): void => {
            const expanding = !this.notesExpanded;
            this.pendingScrollNotes = expanding;
            this.getUIContext().animateTo(expandAnimation(), (): void => {
              this.notesExpanded = expanding;
            });
          })

          if (this.notesExpanded) {
            Column() {
              ForEach(this.view.notes, (note: RangeNoteItem, index: number): void => {
                ReviewNoteRow({ note: note, showTopGap: index > 0 })
              }, (note: RangeNoteItem): string => note.date)
            }
            .id('review-notes-list')
            .width('100%')
            .alignItems(HorizontalAlign.Start)
            .transition(expandEffect())
            .onAreaChange((_oldArea: Area, newArea: Area): void => {
              this.revealExpandedNotes(newArea);
            })
          }
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }
    }
  }

  build() {
    NavDestination() {
      Stack({ alignContent: Alignment.Top }) {
        Column() {
          Scroll(this.scroller) {
            Column() {
              Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
              Column({ space: SPACE_L }) {
                SegmentSwitch({
                  options: REVIEW_TABS,
                  selected: this.tab,
                  onSelect: (value: string): void => this.switchTab(value),
                })

                this.periodSelector()

                if (this.failure !== null) {
                  LoadFailure({ message: this.failure, onRetry: (): void => { this.reload(); } })
                }

                this.reviewBody()
              }
              .width('100%')
              .alignItems(HorizontalAlign.Start)
              .padding({ left: GUTTER, right: GUTTER, top: SPACE_S, bottom: this.hasReportItems ? SPACE_M : this.safeArea.bottom + SPACE_L })
            }
            .width('100%')
            .alignItems(HorizontalAlign.Start)
          }
          .id('review-scroll')
          .layoutWeight(1)
          .width('100%')
          .align(Alignment.Top)
          .scrollBar(BarState.Off)
          .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
          .onDidScroll((): void => this.updateFog())
          .onAreaChange((_oldArea: Area, newArea: Area): void => {
            const top = Number(newArea.globalPosition.y);
            this.scrollViewportTop = top;
            this.scrollViewportBottom = top + Number(newArea.height);
          })

          if (this.hasReportItems) {
            Column() {
              OutlineWideButton({
                label: '生成报数文字',
                buttonId: 'review-generate-report',
                onTap: (): void => { this.reportOpen = true; },
              })
            }
            .width('100%')
            .padding({ left: GUTTER, right: GUTTER, top: SPACE_S, bottom: Math.max(this.safeArea.bottom, SPACE_M) + SPACE_S })
            .backgroundColor($r('app.color.paper'))
          }
        }
        .width('100%')
        .height('100%')
        .bindSheet(this.reportOpen, this.reportSheetBuilder(), {
          detents: [SheetSize.MEDIUM, SheetSize.LARGE],
          dragBar: true,
          showClose: false,
          backgroundColor: $r('app.color.surface'),
          radius: { topLeft: RADIUS_SHEET, topRight: RADIUS_SHEET },
          onDisappear: (): void => { this.reportOpen = false; },
        })

        PageHeader({
          title: '回顾与报数',
          fog: true,
          topFog: this.topFog,
          onHeaderHeight: (height: number): void => { this.headerHeight = height; },
          onBack: (): void => { this.stack.pop('back'); },
        })

        if (this.copyToast !== '') {
          Row() {
            Text(this.copyToast)
              .id('review-copy-toast')
              .fontSize(FS_NOTE)
              .fontColor($r('app.color.text'))
          }
          .padding({ left: SPACE_M, right: SPACE_M, top: SPACE_S, bottom: SPACE_S })
          .borderRadius(RADIUS_PILL)
          .backgroundColor($r('app.color.surface'))
          .border({ width: 0.75, color: $r('app.color.card_border'), radius: RADIUS_PILL })
          .shadow({ radius: 12, color: $r('app.color.shadow'), offsetY: 2 })
          .position({ x: '50%', y: '100%' })
          .translate({ x: '-50%', y: -(this.safeArea.bottom + 88) })
          .transition(appearEffect())
          .hitTestBehavior(HitTestMode.None)
        }
      }
      .width('100%')
      .height('100%')
    }
    .hideTitleBar(true)
    .backgroundColor($r('app.color.paper'))
    .onReady((): void => {
      this.headerHeight = 60 + this.safeArea.top;
    })
    .onShown((): void => {
      this.loadInitial();
    })
    .onBackPressed((): boolean => {
      this.stack.pop('back');
      return true;
    })
  }
}
