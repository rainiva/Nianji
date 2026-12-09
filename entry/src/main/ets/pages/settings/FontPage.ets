import { common } from '@kit.AbilityKit';
import type { DayTask } from '../../application/DayQueryService';
import { DEFAULT_FONT_SCALE, DEFAULT_FONT_STYLE, FontScale, FontStyle } from '../../domain/FontPreferences';
import { EVERY_DAY_SCHEDULE } from '../../domain/Schedule';
import { appServices } from '../../infrastructure/AppServices';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { applyFontScale, systemFollowPaused } from '../../infrastructure/FontScaleAdapter';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { FOLLOW_RESTART_NOTE, fontScaleLevels, FontScaleLevel, fontStyleLabel } from '../../presentation/FontPrefs';
import { CHROME_MAX_FONT_SCALE, stackedAt } from '../../presentation/TextScale';
import { daySummary, DaySummaryText, taskRow, TaskRowModel, TextPart } from '../../presentation/TodayView';
import { errorMessage } from '../../presentation/Errors';
import { LoadFailure, RESTING_SURFACE_CARD, SegmentLine, SegmentOption, SegmentSwitch } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { LotusMark } from '../today/LotusMark';
import { TaskRow } from '../today/TaskRow';
import {
  FS_BODY, FS_NOTE, FS_SECTION, FS_TAB_TITLE, GUTTER, RADIUS_CARD, RADIUS_SHEET,
  SPACE_M, SPACE_S, SPACE_XS, TAB_GUTTER
} from '../Theme';
import { appearEffect } from '../Motion';

const STYLE_OPTIONS: SegmentOption[] = [
  { label: fontStyleLabel('STANDARD'), value: 'STANDARD', id: 'font-style-STANDARD' },
  { label: fontStyleLabel('KAI'), value: 'KAI', id: 'font-style-KAI' },
  { label: fontStyleLabel('SANS'), value: 'SANS', id: 'font-style-SANS' },
];

// 纯静态中性易换行代表样本，直接经 taskRow/daySummary 交由真实 TaskRow 渲染，保证常规与大字号下与今日页 100% 同源、不读写修习记录。
const PREVIEW_COUNT_TASK: DayTask = {
  taskId: 'font-preview-count',
  name: '每日静心临帖',
  kind: 'COUNT',
  unit: '字',
  archived: false,
  target: 1000,
  subtasks: [],
  mode: null,
  actual: null,
  status: 'NOT_RECORDED',
  version: null,
  scriptureId: null,
  fixedChapter: null,
  sequence: null,
  planned: true,
  offPlanReason: null,
  schedule: EVERY_DAY_SCHEDULE,
  pause: null,
};

const PREVIEW_SEQUENCE_TASK: DayTask = {
  taskId: 'font-preview-sequence',
  name: '古文观止通读',
  kind: 'SEQUENTIAL',
  unit: '篇',
  archived: false,
  target: 2,
  subtasks: [],
  mode: 'SEQUENTIAL',
  actual: 2,
  status: 'REACHED',
  version: null,
  scriptureId: 'font-preview-scripture',
  fixedChapter: null,
  sequence: {
    chapterCount: 13,
    baselineBooks: 0,
    totalBooks: 1,
    progressChapters: 4,
    nextChapter: 5,
    nextChapterTitle: '',
    conflicts: [],
    day: {
      quantity: 2,
      startChapter: 12,
      chapterTitles: [],
      booksCompletedOnDay: 1,
    },
  },
  planned: true,
  offPlanReason: null,
  schedule: EVERY_DAY_SCHEDULE,
  pause: null,
};

const PREVIEW_ROWS: TaskRowModel[] = [taskRow(PREVIEW_COUNT_TASK), taskRow(PREVIEW_SEQUENCE_TASK)];
const PREVIEW_SUMMARY: DaySummaryText = daySummary({
  date: '2026-11-27',
  tasks: [PREVIEW_COUNT_TASK, PREVIEW_SEQUENCE_TASK],
  freeDays: [],
  summary: { recorded: 1, total: 2, reached: 1, targeted: 2 },
});

function scaleOptions(levels: FontScaleLevel[]): SegmentOption[] {
  const options: SegmentOption[] = [
    { label: '系统', value: 'SYSTEM', id: 'font-scale-system' },
  ];
  for (const level of levels) {
    options.push({ label: level.label, value: level.value, id: `font-scale-${level.value}` });
  }
  return options;
}

function styleDescription(style: FontStyle): string {
  if (style === 'KAI') return '标题、日课与书目都用楷体';
  if (style === 'SANS') return '全部文字都用鸿蒙黑体';
  return '标题用楷体，日课与书目用鸿蒙黑体';
}

/** 字体与大小（方案 C-2）：上半屏纯净宣纸画卷实时预览 + 下半屏润玉底台（三段样式 + 四段字号一步直选，零跳高）。 */
@ComponentV2
export struct FontPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local fonts: FontSignal = fontSignal;
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Local style: FontStyle = DEFAULT_FONT_STYLE;
  @Local chosenScale: FontScale = DEFAULT_FONT_SCALE;
  @Local loaded: boolean = false;
  @Local busy: boolean = false;
  @Local followPaused: boolean = false;
  @Local loadFailure: string | null = null;
  @Local saveFailure: string | null = null;
  private levels: FontScaleLevel[] = fontScaleLevels();
  private scaleChoices: SegmentOption[] = scaleOptions(this.levels);

  private async reload(): Promise<void> {
    this.busy = true;
    this.loadFailure = null;
    try {
      const services = await appServices();
      const settings = await services.settings.getSettings();
      this.style = settings.fontStyle;
      this.chosenScale = settings.fontScale;
      this.followPaused = systemFollowPaused();
      this.loaded = true;
    } catch (error) { this.loadFailure = errorMessage(error as Error, 'LOAD'); }
    finally { this.busy = false; }
  }

  private async selectStyle(style: FontStyle): Promise<void> {
    if (this.busy || style === this.style) return;
    this.busy = true;
    this.saveFailure = null;
    try {
      const services = await appServices();
      await services.settings.setFontStyle(style);
      this.style = style;
    } catch (error) { this.saveFailure = errorMessage(error as Error, 'SETTINGS'); }
    finally { this.busy = false; }
  }

  private async selectScale(scale: FontScale): Promise<void> {
    if (this.busy || scale === this.chosenScale) return;
    this.busy = true;
    this.saveFailure = null;
    try {
      const services = await appServices();
      await services.settings.setFontScale(scale);
      this.chosenScale = scale;
      try {
        applyFontScale(this.getUIContext().getHostContext() as common.UIAbilityContext, scale);
      } catch (_) {
        // 持久化已成功，平台套用失败不能再声称设置未改动。
        this.saveFailure = '字号已保存，暂未生效，请重新打开念迹';
      }
      this.followPaused = systemFollowPaused();
    } catch (error) { this.saveFailure = errorMessage(error as Error, 'SETTINGS'); }
    finally { this.busy = false; }
  }

  private scaleDescription(): string {
    if (this.chosenScale === 'SYSTEM') {
      return this.followPaused ? FOLLOW_RESTART_NOTE : '随手机设置里的字体大小变化';
    }
    const level = this.levels.find((item: FontScaleLevel): boolean => item.value === this.chosenScale);
    return `已设为「${level === undefined ? '标准' : level.label}」字号`;
  }

  build() {
    NavDestination() {
      Column() {
        PageHeader({
          title: '字体与大小',
          backId: 'font-back',
          canBack: !this.busy,
          onBack: (): void => { this.stack.pop('back'); },
        })
        if (this.loadFailure !== null) {
          LoadFailure({ message: this.loadFailure, canRetry: !this.busy,
            onRetry: (): void => { this.reload(); } }).padding({ left: GUTTER, right: GUTTER })
        }
        if (this.loaded) {
          // 上半屏：纯净宣纸真实画卷预览（复用真实 TaskRow 与今日页头排版，静态样本不读写修习记录；大字号下可顺滑滚动防裁切）。
          Stack({ alignContent: Alignment.Bottom }) {
            Scroll() {
              Column({ space: SPACE_S }) {
                Column({ space: SPACE_XS }) {
                  Row({ space: SPACE_S }) {
                    Text('11月27日')
                      .fontFamily(this.fonts.title)
                      .fontSize(FS_TAB_TITLE)
                      .fontColor($r('app.color.text'))
                      .maxFontScale(CHROME_MAX_FONT_SCALE)
                      .maxLines(1)
                      .minFontSize(FS_SECTION)
                      .maxFontSize(FS_TAB_TITLE)
                      .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
                    Text('周五')
                      .fontSize(FS_NOTE)
                      .fontColor($r('app.color.muted'))
                      .maxFontScale(CHROME_MAX_FONT_SCALE)
                      .maxLines(1)
                      .flexShrink(1)
                  }.width('100%').alignItems(VerticalAlign.Bottom)
                  if (stackedAt(this.textScale.fontScale)) {
                    Column({ space: SPACE_XS }) {
                      Text('十月十五 · 小雪')
                        .fontSize(FS_NOTE)
                        .fontColor($r('app.color.ink'))
                      Row({ space: SPACE_XS }) {
                        LotusMark({ state: 'PARTIAL', markSize: 18 })
                        SegmentLine({
                          styledSegments: PREVIEW_SUMMARY.segments,
                          fontSize: FS_NOTE,
                          fontColor: $r('app.color.muted'),
                        }).layoutWeight(1)
                      }.width('100%').alignItems(VerticalAlign.Center)
                    }.width('100%').alignItems(HorizontalAlign.Start)
                  } else {
                    Row({ space: SPACE_S }) {
                      Text('十月十五 · 小雪')
                        .fontSize(FS_NOTE)
                        .fontColor($r('app.color.ink'))
                        .layoutWeight(1)
                      Row({ space: SPACE_XS }) {
                        LotusMark({ state: 'PARTIAL', markSize: 18 })
                        Row() {
                          ForEach(PREVIEW_SUMMARY.parts, (part: TextPart): void => {
                            Text(part.text)
                              .fontSize(FS_NOTE)
                              .fontColor(part.gold ? $r('app.color.gold_text')
                                : (part.strong ? $r('app.color.text') : $r('app.color.muted')))
                              .fontWeight(part.strong ? FontWeight.Medium : FontWeight.Normal)
                          }, (part: TextPart, index: number): string => `${index}-${part.text}`)
                        }
                      }.alignItems(VerticalAlign.Center).flexShrink(0)
                    }.width('100%').alignItems(VerticalAlign.Center)
                  }
                }.width('100%').alignItems(HorizontalAlign.Start).padding({ bottom: SPACE_XS })

                Column({ space: SPACE_S }) {
                  ForEach(PREVIEW_ROWS, (row: TaskRowModel): void => {
                    Column() {
                      TaskRow({ row: row, preview: true })
                    }
                    .width('100%')
                    .borderRadius(RADIUS_CARD)
                    .clip(true)
                    .attributeModifier(RESTING_SURFACE_CARD)
                  }, (row: TaskRowModel): string => row.taskId)
                }.width('100%')
              }
              .id('font-preview')
              .width('100%')
              .alignItems(HorizontalAlign.Start)
              .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: SPACE_S, bottom: 44 })
              .accessibilityGroup(true)
              .accessibilityText('预览，11月27日 周五，每日静心临帖，记 1,000 字，古文观止通读，2 篇，已达标')
            }
            .id('font-list')
            .width('100%')
            .height('100%')
            .align(Alignment.Top)
            .scrollBar(BarState.Off)
            .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })

            // 画卷底缘宣纸柔和羽化，衔接下方润玉操控台。
            Column()
              .width('100%')
              .height(36)
              .hitTestBehavior(HitTestMode.None)
              .linearGradient({
                direction: GradientDirection.Bottom,
                colors: [[$r('app.color.paper_fog_zero'), 0], [$r('app.color.paper_fog_hi'), 0.78], [$r('app.color.paper'), 1]],
              })
              .accessibilityLevel('no')
          }
          .width('100%')
          .layoutWeight(1)

          // 下半屏：沉稳润玉底台（双区同级标题 + 三段样式 + 四段字号一步直选，0vp 高度跳动）。
          Column({ space: SPACE_M }) {
            Column({ space: SPACE_S }) {
              Text('字体样式')
                .fontSize(FS_BODY)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.text'))
                .maxFontScale(CHROME_MAX_FONT_SCALE)
                .width('100%')
              SegmentSwitch({
                options: STYLE_OPTIONS,
                selected: this.style,
                canSelect: !this.busy,
                onSelect: (value: string): void => { this.selectStyle(value as FontStyle); },
              })
              Text(styleDescription(this.style))
                .fontSize(FS_NOTE)
                .fontColor($r('app.color.muted'))
                .maxFontScale(CHROME_MAX_FONT_SCALE)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .width('100%')
            }.width('100%').alignItems(HorizontalAlign.Start)

            Row().width('100%').height(1).backgroundColor($r('app.color.rule'))

            Column({ space: SPACE_S }) {
              Text('字体大小')
                .fontSize(FS_BODY)
                .fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.text'))
                .maxFontScale(CHROME_MAX_FONT_SCALE)
                .width('100%')
              SegmentSwitch({
                options: this.scaleChoices,
                selected: this.chosenScale,
                canSelect: !this.busy,
                onSelect: (value: string): void => { this.selectScale(value as FontScale); },
              })
              Text(this.scaleDescription())
                .id(this.chosenScale === 'SYSTEM' && this.followPaused ? 'font-follow-restart-note' : 'font-scale-note')
                .fontSize(FS_NOTE)
                .fontColor($r('app.color.muted'))
                .maxFontScale(CHROME_MAX_FONT_SCALE)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .width('100%')
            }.width('100%').alignItems(HorizontalAlign.Start)

            if (this.saveFailure !== null) {
              Text(this.saveFailure).fontSize(FS_BODY).fontColor($r('app.color.danger'))
                .maxFontScale(CHROME_MAX_FONT_SCALE)
                .transition(appearEffect())
            }
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
          .padding({ left: GUTTER, right: GUTTER, top: 20, bottom: this.safeArea.bottom + 24 })
          .backgroundColor($r('app.color.surface'))
          .borderRadius({ topLeft: RADIUS_SHEET, topRight: RADIUS_SHEET })
          .border({ width: { top: 1 }, color: $r('app.color.card_border') })
          .shadow({ radius: 18, color: $r('app.color.shadow'), offsetY: -4 })
        }
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onShown((): void => { this.reload(); })
      .onBackPressed((): boolean => { if (!this.busy) this.stack.pop('back'); return true; })
  }
}
