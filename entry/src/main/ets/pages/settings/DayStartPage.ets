import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { FONT_SYSTEM } from '../../presentation/FontPrefs';
import { DAY_START_HOUR_MAX, DEFAULT_DAY_START_HOUR } from '../../domain/LocalDate';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { LoadFailure } from '../form/FormParts';
import { DAY_START_NOTE, dayStartExplanation, dayStartLabel } from '../../presentation/SettingsView';
import { Icon, ICON_BACK, ICON_CHECK } from '../Icon';
import {
  FS_BODY, FS_NAME, FS_NOTE, FS_SECTION, GUTTER, MIN_TOUCH, SPACE_M, SPACE_XS
} from '../Theme';
import { appearEffect } from '../Motion';

function dayStartHours(): number[] {
  const hours: number[] = [];
  for (let hour: number = 0; hour <= DAY_START_HOUR_MAX; hour++) hours.push(hour);
  return hours;
}

@ComponentV2
export struct DayStartPage {
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local selected: number = DEFAULT_DAY_START_HOUR;
  @Local loaded: boolean = false;
  @Local busy: boolean = false;
  @Local loadFailure: string | null = null;
  @Local saveFailure: string | null = null;
  private hours: number[] = dayStartHours();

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
    this.busy = true;
    this.saveFailure = null;
    try {
      const services = await appServices();
      await services.settings.setDayStartHour(hour);
      this.selected = hour;
    } catch (error) { this.saveFailure = errorMessage(error as Error, 'SETTINGS'); }
    finally { this.busy = false; }
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: SPACE_XS }) {
          Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_BACK }) }
            .width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor(Color.Transparent).accessibilityText('返回')
            .onClick((): void => { this.stack.pop('back'); })
          Text('日界时间').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }.width('100%').padding({ left: 12, right: 12, top: 4, bottom: 8 })
        if (this.loadFailure !== null) {
          LoadFailure({ message: this.loadFailure, canRetry: !this.busy,
            onRetry: (): void => { this.reload(); } }).padding({ left: GUTTER, right: GUTTER })
        }
        if (this.loaded) {
          Scroll() {
            Column({ space: SPACE_M }) {
              Text(dayStartExplanation(this.selected)).fontSize(FS_BODY).fontColor($r('app.color.text')).width('100%')
              Text(DAY_START_NOTE).fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%').margin({ bottom: SPACE_M })
              ForEach(this.hours, (hour: number): void => {
                Row() {
                  Text(dayStartLabel(hour)).fontFamily(FONT_SYSTEM).fontSize(FS_NAME)
                    .fontColor($r('app.color.text')).layoutWeight(1)
                  if (this.selected === hour) { Icon({ path: ICON_CHECK, color: $r('app.color.ink') }) }
                }.id(`day-start-${hour}`).width('100%').height(MIN_TOUCH).enabled(!this.busy)
                  .accessibilityText(dayStartLabel(hour) + (this.selected === hour ? '，已选中' : ''))
                  .onClick((): void => { this.select(hour); })
              }, (hour: number): string => String(hour))
              if (this.saveFailure !== null) {
                Text(this.saveFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
                  .transition(appearEffect())
              }
            }.width('100%').padding({ left: GUTTER, right: GUTTER, top: 16, bottom: 28 })
          }.id('day-start-list').width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
        }
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onShown((): void => { this.reload(); })
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
