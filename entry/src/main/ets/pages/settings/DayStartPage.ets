import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { motionReduced } from '../../infrastructure/Feedback';
import { FONT_SYSTEM } from '../../presentation/FontPrefs';
import { DAY_START_HOUR_MAX, DEFAULT_DAY_START_HOUR } from '../../domain/LocalDate';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { LoadFailure } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { DAY_START_NOTE, dayStartExplanation, dayStartLabel } from '../../presentation/SettingsView';
import { Icon, ICON_CHECK } from '../Icon';
import { flatPressFeedback } from '../PressFeedback';
import {
  FS_BODY, FS_META, FS_NAME, GUTTER, MIN_TOUCH, NOTICE_MS, RADIUS_CARD, SPACE_L, SPACE_M, SPACE_S, TAB_GUTTER
} from '../Theme';
import { appearEffect } from '../Motion';

function dayStartHours(): number[] {
  const hours: number[] = [];
  for (let hour: number = 0; hour <= DAY_START_HOUR_MAX; hour++) hours.push(hour);
  return hours;
}

/** 日界时间（方案 A）：宣纸通底 + 顶部等高动态演示 + 静稳润玉圆角大卡（内缩细线、大卡不动、勾号微绽点墨）+ 切换时短暂淡出边界提示。 */
@ComponentV2
export struct DayStartPage {
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local selected: number = DEFAULT_DAY_START_HOUR;
  @Local loaded: boolean = false;
  @Local busy: boolean = false;
  @Local loadFailure: string | null = null;
  @Local saveFailure: string | null = null;
  @Local changeNotice: boolean = false;
  @Local headerHeight: number = 60 + safeAreaSignal.top;
  @Local topFog: boolean = false;
  private scroller: Scroller = new Scroller();
  private hours: number[] = dayStartHours();
  private noticeTimer: number | null = null;

  aboutToDisappear(): void {
    this.clearNotice();
  }

  private clearNotice(): void {
    if (this.noticeTimer !== null) {
      clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
    this.changeNotice = false;
  }

  private flashNotice(): void {
    if (this.noticeTimer !== null) {
      clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
    this.changeNotice = true;
    this.noticeTimer = setTimeout((): void => {
      this.noticeTimer = null;
      this.changeNotice = false;
    }, NOTICE_MS);
  }

  private applySelection(hour: number): void {
    if (motionReduced()) {
      this.selected = hour;
      return;
    }
    this.getUIContext().animateTo({ duration: 160, curve: Curve.EaseOut }, (): void => {
      this.selected = hour;
    });
  }

  private updateFog(): void {
    const offset = this.scroller.currentOffset();
    if (offset === undefined) return;
    const next = offset.yOffset > 2;
    if (next !== this.topFog) this.topFog = next;
  }

  private async reload(): Promise<void> {
    this.busy = true;
    this.loadFailure = null;
    try {
      const services = await appServices();
      this.selected = (await services.settings.getSettings()).dayStartHour;
      this.loaded = true;
    } catch (error) { this.loadFailure = errorMessage(error as Error, 'LOAD'); }
    finally { this.busy = false; }
  }

  private async select(hour: number): Promise<void> {
    if (this.busy || hour === this.selected) return;
    const previous = this.selected;
    this.applySelection(hour);
    this.flashNotice();
    this.busy = true;
    this.saveFailure = null;
    try {
      const services = await appServices();
      await services.settings.setDayStartHour(hour);
    } catch (error) {
      this.applySelection(previous);
      this.clearNotice();
      this.saveFailure = errorMessage(error as Error, 'SETTINGS');
    } finally { this.busy = false; }
  }

  @Builder
  cardDivider(): void {
    Row() {
      Row().width('100%').height(1).backgroundColor($r('app.color.rule')).animation(null)
    }.width('100%').padding({ left: SPACE_M, right: SPACE_M })
  }

  build() {
    NavDestination() {
      Stack({ alignContent: Alignment.Top }) {
        Scroll(this.scroller) {
          Column() {
            Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
            if (this.loadFailure !== null) {
              LoadFailure({ message: this.loadFailure, canRetry: !this.busy,
                onRetry: (): void => { this.reload(); } }).padding({ left: GUTTER, right: GUTTER })
            }
            if (this.loaded) {
              Column({ space: SPACE_M }) {
                // 顶部动态演示句：退为辅助色 muted 并与卡内选项文字左右对称等宽；用不可见最长句占位，切换 0 点与凌晨时不引起大卡上下跳动。
                Stack({ alignContent: Alignment.TopStart }) {
                  Text(dayStartExplanation(DEFAULT_DAY_START_HOUR))
                    .fontSize(FS_BODY)
                    .lineHeight(FS_BODY * 1.55)
                    .opacity(0)
                    .accessibilityLevel('no')
                    .width('100%')
                  Text(dayStartExplanation(this.selected))
                    .fontSize(FS_BODY)
                    .lineHeight(FS_BODY * 1.55)
                    .fontColor($r('app.color.muted'))
                    .width('100%')
                }
                .width('100%')
                .padding({ left: 16, right: 16 })

                // 0～6 点：收进一张静稳润玉圆角大卡，大卡纹丝不动，选中项文字与右侧勾号同以 ink 点墨。
                Column() {
                  ForEach(this.hours, (hour: number, index: number): void => {
                    if (index > 0) {
                      this.cardDivider()
                    }
                    Row({ space: SPACE_S }) {
                      Text(dayStartLabel(hour))
                        .fontFamily(FONT_SYSTEM)
                        .fontSize(FS_NAME)
                        .fontWeight(this.selected === hour ? FontWeight.Medium : FontWeight.Normal)
                        .fontColor(this.selected === hour ? $r('app.color.ink') : $r('app.color.text'))
                        .opacity(this.selected === hour ? 1 : 0.80)
                        .layoutWeight(1)
                      Icon({ path: ICON_CHECK, color: $r('app.color.ink') })
                        .flexShrink(0)
                        .opacity(this.selected === hour ? 1 : 0)
                        .scale({ x: this.selected === hour ? 1 : 0.84, y: this.selected === hour ? 1 : 0.84 })
                        .accessibilityLevel('no')
                    }
                    .id(`day-start-${hour}`)
                    .width('100%')
                    .constraintSize({ minHeight: MIN_TOUCH })
                    .padding({ left: 16, right: 16, top: 12, bottom: 12 })
                    .accessibilityText(dayStartLabel(hour) + (this.selected === hour ? '，已选中' : ''))
                    .onClick((): void => { this.select(hour); })
                    .attributeModifier(flatPressFeedback)
                  }, (hour: number): string => String(hour))
                }
                .width('100%')
                .backgroundColor($r('app.color.surface'))
                .borderRadius(RADIUS_CARD)
                .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
                .clip(true)

                if (this.saveFailure !== null) {
                  Text(this.saveFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).padding({ left: 16, right: 16 }).width('100%')
                    .transition(appearEffect())
                }

                // 静态边界说明默认隐藏，只在用户实际切换钟点时短暂淡入，停留几秒后自行淡出。
                if (this.changeNotice && this.saveFailure === null) {
                  Text(DAY_START_NOTE)
                    .id('day-start-notice')
                    .fontSize(FS_META)
                    .lineHeight(FS_META * 1.55)
                    .fontColor($r('app.color.muted'))
                    .padding({ left: 16, right: 16 })
                    .width('100%')
                    .transition(appearEffect())
                }
              }
              .width('100%')
              .alignItems(HorizontalAlign.Start)
              .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: SPACE_S, bottom: this.safeArea.bottom + SPACE_L })
            }
          }.width('100%').alignItems(HorizontalAlign.Start)
        }
        .id('day-start-list')
        .width('100%')
        .height('100%')
        .align(Alignment.Top)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
        .onDidScroll((): void => this.updateFog())

        PageHeader({
          title: '日界时间',
          fog: true,
          topFog: this.topFog,
          onHeaderHeight: (height: number): void => { this.headerHeight = height; },
          onBack: (): void => { this.stack.pop('back'); },
        })
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onReady((): void => { this.headerHeight = 60 + this.safeArea.top; })
      .onShown((): void => { this.reload(); })
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
