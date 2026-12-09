/**
 * 半屏「报数纸笺」：顶部实时纯文本预览、中部可勾选各项日课与自由选品（自由选品默认不勾选）、
 * 底部通栏实心主按钮「复制报数文字」经 Clipboard 适配器写入系统剪贴板。
 */
import type { LocalDate } from '../../domain/LocalDate';
import type { RangeFreeItem, RangeTaskItem } from '../../domain/RangeStats';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { copyPlainText } from '../../infrastructure/Clipboard';
import { CLIPBOARD_COPY_FAILED } from '../../presentation/Errors';
import { grouped } from '../../presentation/Format';
import { formatReportText, rangeTaskRowText } from '../../presentation/ReviewView';
import { stackedAt } from '../../presentation/TextScale';
import { Icon, ICON_CHECK } from '../Icon';
import { FieldNote } from '../form/FormParts';
import { SheetHeader } from '../form/SheetHeader';
import { pressFeedback } from '../PressFeedback';
import {
  FS_BODY, FS_META, FS_NAME, FS_NOTE, FS_SECTION, GUTTER, MIN_TOUCH, RADIUS_CARD, RADIUS_FIELD,
  RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, WIDE_BUTTON_HEIGHT
} from '../Theme';

@ComponentV2
struct ReportCheckRow {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param rowId: string;
  @Require @Param title: string;
  @Require @Param summary: string;
  @Param checked: boolean = false;
  @Param showRule: boolean = false;
  @Event onToggle: () => void = (): void => {};

  build() {
    Column() {
      if (this.showRule) {
        Row().width('100%').height(0.5).backgroundColor($r('app.color.rule'))
      }
      Row({ space: SPACE_S }) {
        Stack({ alignContent: Alignment.Center }) {
          if (this.checked) {
            Icon({ path: ICON_CHECK, iconSize: 13, color: $r('app.color.on_ink') })
          }
        }
        .width(20)
        .height(20)
        .borderRadius(RADIUS_FIELD)
        .backgroundColor(this.checked ? $r('app.color.ink_fill') : Color.Transparent)
        .border({ width: this.checked ? 0 : 1, color: $r('app.color.control'), radius: RADIUS_FIELD })
        .flexShrink(0)

        Column({ space: SPACE_XS }) {
          Text(this.title)
            .fontFamily(this.fonts.name)
            .fontSize(FS_NAME)
            .fontColor($r('app.color.text'))
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .width('100%')
          Text(this.summary)
            .fontSize(FS_NOTE)
            .fontColor($r('app.color.muted'))
            .width('100%')
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Start)
      }
      .id(this.rowId)
      .width('calc(100% + 20vp)')
      .margin({ left: -10, right: -10 })
      .constraintSize({ minHeight: MIN_TOUCH })
      .padding({ left: 10, right: 10, top: 10, bottom: 10 })
      .alignItems(VerticalAlign.Center)
      .attributeModifier(pressFeedback)
      .accessibilityGroup(true)
      .accessibilityText(`${this.title}，${this.summary}，${this.checked ? '已勾选' : '未勾选'}`)
      .onClick((): void => this.onToggle())
    }
    .width('100%')
  }
}

@ComponentV2
export struct ReportSheet {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param from: LocalDate;
  @Require @Param to: LocalDate;
  @Require @Param tasks: RangeTaskItem[];
  @Require @Param freeScriptures: RangeFreeItem[];
  @Event onCopied: () => void = (): void => {};
  @Event onClose: () => void = (): void => {};

  @Local selectedTaskIds: string[] = [];
  @Local selectedFreeIds: string[] = [];
  @Local copying: boolean = false;
  @Local copyFailure: string | null = null;

  aboutToAppear(): void {
    // 默认勾选全部日课，自由选品默认不勾选
    this.selectedTaskIds = this.tasks.map((item: RangeTaskItem): string => item.taskId);
    this.selectedFreeIds = [];
  }

  private toggleTask(taskId: string): void {
    this.copyFailure = null;
    if (this.selectedTaskIds.includes(taskId)) {
      this.selectedTaskIds = this.selectedTaskIds.filter((id: string): boolean => id !== taskId);
    } else {
      this.selectedTaskIds = [...this.selectedTaskIds, taskId];
    }
  }

  private toggleFree(scriptureId: string): void {
    this.copyFailure = null;
    if (this.selectedFreeIds.includes(scriptureId)) {
      this.selectedFreeIds = this.selectedFreeIds.filter((id: string): boolean => id !== scriptureId);
    } else {
      this.selectedFreeIds = [...this.selectedFreeIds, scriptureId];
    }
  }

  @Computed
  get previewText(): string {
    const pickedTasks = this.tasks.filter((item: RangeTaskItem): boolean => this.selectedTaskIds.includes(item.taskId));
    const pickedFree = this.freeScriptures.filter((item: RangeFreeItem): boolean => this.selectedFreeIds.includes(item.scriptureId));
    return formatReportText(this.from, this.to, pickedTasks, pickedFree);
  }

  private async copy(): Promise<void> {
    const text = this.previewText;
    if (text === '' || this.copying) return;
    this.copying = true;
    this.copyFailure = null;
    try {
      await copyPlainText(text);
      this.onCopied();
    } catch (_error) {
      this.copyFailure = CLIPBOARD_COPY_FAILED;
    } finally {
      this.copying = false;
    }
  }

  build() {
    Column() {
      Column() {
        SheetHeader({
          title: '报数纸笺',
          closeId: 'report-sheet-close',
          onClose: (): void => this.onClose(),
        })
      }
      .width('100%')
      .padding({ left: GUTTER, right: GUTTER, top: SPACE_L })

      Scroll() {
        Column({ space: SPACE_M }) {
          // 顶部实时纯文本预览笺
          Column({ space: SPACE_XS }) {
            Text(this.previewText === '' ? '请至少勾选一项要报数的日课或自由选品' : this.previewText)
              .id('report-sheet-preview')
              .fontSize(FS_BODY)
              .fontColor(this.previewText === '' ? $r('app.color.muted') : $r('app.color.text'))
              .lineHeight(FS_BODY * 1.6)
              .width('100%')
          }
          .width('100%')
          .padding(SPACE_M)
          .borderRadius(RADIUS_CARD)
          .backgroundColor($r('app.color.paper'))
          .border({ width: 0.75, color: $r('app.color.card_border'), radius: RADIUS_CARD })

          if (this.tasks.length > 0) {
            Column() {
              Text('日课')
                .fontSize(FS_META)
                .fontColor($r('app.color.muted'))
                .width('100%')
                .margin({ bottom: SPACE_XS })
              ForEach(this.tasks, (item: RangeTaskItem, index: number): void => {
                ReportCheckRow({
                  rowId: `report-task-${item.taskId}`,
                  title: item.name,
                  summary: rangeTaskRowText(item).value,
                  checked: this.selectedTaskIds.includes(item.taskId),
                  showRule: index > 0,
                  onToggle: (): void => this.toggleTask(item.taskId),
                })
              }, (item: RangeTaskItem): string => item.taskId)
            }
            .width('100%')
            .alignItems(HorizontalAlign.Start)
          }

          if (this.freeScriptures.length > 0) {
            Column() {
              Text('自由选品')
                .fontSize(FS_META)
                .fontColor($r('app.color.muted'))
                .width('100%')
                .margin({ bottom: SPACE_XS })
              ForEach(this.freeScriptures, (item: RangeFreeItem, index: number): void => {
                ReportCheckRow({
                  rowId: `report-free-${item.scriptureId}`,
                  title: `${item.title}自由选品`,
                  summary: `${grouped(item.instances)} ${item.segmentUnit}次`,
                  checked: this.selectedFreeIds.includes(item.scriptureId),
                  showRule: index > 0,
                  onToggle: (): void => this.toggleFree(item.scriptureId),
                })
              }, (item: RangeFreeItem): string => item.scriptureId)
            }
            .width('100%')
            .alignItems(HorizontalAlign.Start)
          }

          FieldNote({ text: this.copyFailure, tone: 'ERROR', topGap: SPACE_XS })
        }
        .width('100%')
        .padding({ left: GUTTER, right: GUTTER, bottom: SPACE_M })
      }
      .id('report-sheet-scroll')
      .layoutWeight(1)
      .width('100%')
      .scrollBar(BarState.Off)
      .edgeEffect(EdgeEffect.Spring)

      Column() {
        Button(this.copying ? '正在复制…' : '复制报数文字')
          .id('report-sheet-copy')
          .type(ButtonType.Capsule)
          .width('100%')
          .height(stackedAt(this.textScale.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .padding({ left: 16, right: 16, top: stackedAt(this.textScale.fontScale) ? 10 : 0,
            bottom: stackedAt(this.textScale.fontScale) ? 10 : 0 })
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .fontColor(this.previewText !== '' ? $r('app.color.on_ink') : $r('app.color.muted'))
          .backgroundColor(this.previewText !== '' ? $r('app.color.ink_fill') : $r('app.color.rule'))
          .borderRadius(RADIUS_PILL)
          .enabled(this.previewText !== '' && !this.copying)
          .onClick((): void => { this.copy(); })
      }
      .width('100%')
      .padding({ left: GUTTER, right: GUTTER, top: SPACE_S, bottom: Math.max(safeAreaSignal.bottom, SPACE_M) + SPACE_S })
    }
    .width('100%')
    .constraintSize({ maxHeight: '85%' })
    .backgroundColor($r('app.color.surface'))
  }
}
