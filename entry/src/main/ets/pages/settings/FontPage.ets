import { common } from '@kit.AbilityKit';
import { DEFAULT_FONT_SCALE, DEFAULT_FONT_STYLE, FontScale, FontStyle } from '../../domain/FontPreferences';
import { appServices } from '../../infrastructure/AppServices';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { applyFontScale, systemFollowPaused } from '../../infrastructure/FontScaleAdapter';
import { FOLLOW_RESTART_NOTE, fontScaleLevels, FontScaleLevel, fontStyleLabel } from '../../presentation/FontPrefs';
import { errorMessage } from '../../presentation/Errors';
import { LoadFailure } from '../form/FormParts';
import { Icon, ICON_BACK, ICON_CHECK } from '../Icon';
import {
  FS_BODY, FS_META, FS_NAME, FS_NOTE, FS_SECTION, GUTTER, MIN_TOUCH, RADIUS_FIELD, RADIUS_PILL, SPACE_L, SPACE_M, SPACE_S, SPACE_XS
} from '../Theme';
import { appearEffect, expandAnimation, expandEffect } from '../Motion';

/** Only committed settings drive the page; native slider state is rebuilt after failed saves. */
@ComponentV2
export struct FontPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local fonts: FontSignal = fontSignal;
  @Local style: FontStyle = DEFAULT_FONT_STYLE;
  @Local chosenScale: FontScale = DEFAULT_FONT_SCALE;
  @Local loaded: boolean = false;
  @Local busy: boolean = false;
  @Local followPaused: boolean = false;
  @Local revision: number = 0;
  @Local loadFailure: string | null = null;
  @Local saveFailure: string | null = null;
  private levels: FontScaleLevel[] = fontScaleLevels();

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
      this.getUIContext().animateTo(expandAnimation(), (): void => { this.chosenScale = scale; });
      try {
        applyFontScale(this.getUIContext().getHostContext() as common.UIAbilityContext, scale);
      } catch (_) {
        // A platform failure follows a successful commit: keep the saved choice visible.
        this.saveFailure = '字号已保存，暂未生效，请重新打开念迹';
      }
      this.followPaused = systemFollowPaused();
    } catch (error) { this.saveFailure = errorMessage(error as Error, 'SETTINGS'); }
    finally {
      this.revision++;
      this.busy = false;
    }
  }

  private scaleIndex(): number {
    const index = this.levels.findIndex((level: FontScaleLevel): boolean => level.value === this.chosenScale);
    return index < 0 ? 0 : index;
  }

  @Builder
  styleRow(style: FontStyle, title: string, note: string): void {
    Row({ space: SPACE_S }) {
      Column({ space: SPACE_XS }) {
        Text(title).fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
        Text(note).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      if (this.style === style) { Icon({ path: ICON_CHECK, color: $r('app.color.ink') }) }
    }.id(`font-style-${style}`).width('100%').constraintSize({ minHeight: MIN_TOUCH })
      .padding({ top: 12, bottom: 12 }).enabled(!this.busy)
      .accessibilityGroup(true).accessibilityText(title + '，' + note + (this.style === style ? '，已选中' : ''))
      .onClick((): void => { this.selectStyle(style); })
  }

  @Builder
  scaleRow(system: boolean, title: string, note: string): void {
    Row({ space: SPACE_S }) {
      Column({ space: SPACE_XS }) {
        Text(title).fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
        if (note !== '') { Text(note).fontSize(FS_NOTE).fontColor($r('app.color.muted')) }
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      if (system === (this.chosenScale === 'SYSTEM')) { Icon({ path: ICON_CHECK, color: $r('app.color.ink') }) }
    }.id(system ? 'font-scale-system' : 'font-scale-custom').width('100%')
      .constraintSize({ minHeight: MIN_TOUCH }).padding({ top: 12, bottom: 12 }).enabled(!this.busy)
      .accessibilityGroup(true).accessibilityText(title + (note === '' ? '' : '，' + note) +
        (system === (this.chosenScale === 'SYSTEM') ? '，已选中' : ''))
      .onClick((): void => {
        if (system !== (this.chosenScale === 'SYSTEM')) this.selectScale(system ? 'SYSTEM' : 'STANDARD');
      })
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: SPACE_XS }) {
          Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_BACK }) }
            .id('font-back').width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor(Color.Transparent)
            .accessibilityText('返回').enabled(!this.busy).onClick((): void => { this.stack.pop('back'); })
          Text('字体').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }.width('100%').padding({ left: 0, right: 12, top: 4, bottom: 8 })
        if (this.loadFailure !== null) {
          LoadFailure({ message: this.loadFailure, canRetry: !this.busy,
            onRetry: (): void => { this.reload(); } }).padding({ left: GUTTER, right: GUTTER })
        }
        if (this.loaded) {
          Scroll() {
            Column() {
              // 上方小字“预览”，示例放进浅底圆角块，和下面的设置行分开（2026-11-22 用户选定）；只是示例，不读写修习记录。
              Text('预览').fontSize(FS_META).fontColor($r('app.color.muted')).width('100%')
                .margin({ top: SPACE_M, bottom: SPACE_XS }).accessibilityLevel('no')
              Column({ space: SPACE_S }) {
                Text('念佛').fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
                Text('未记录').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                // 与今日页台账行主按钮同为空心胶囊
                Text('记 50,000 声').fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
                  .padding({ left: 14, right: 14, top: 8, bottom: 8 })
                  .border({ width: 1, color: $r('app.color.ink'), radius: RADIUS_PILL })
              }.id('font-preview').width('100%').alignItems(HorizontalAlign.Start)
                .padding({ left: 14, right: 14, top: 14, bottom: 16 })
                .backgroundColor($r('app.color.surface')).borderRadius(RADIUS_FIELD).margin({ bottom: SPACE_S })
                .accessibilityGroup(true).accessibilityText('预览，念佛，未记录，记 50,000 声')
              Text('字体样式').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text'))
                .margin({ top: SPACE_M, bottom: SPACE_XS })
              this.styleRow('STANDARD', fontStyleLabel('STANDARD'), '页面标题用楷体，如“今日日课”“设置”；日课名、经名和各项设置用鸿蒙黑体。')
              Divider().strokeWidth(1).color($r('app.color.rule'))
              this.styleRow('KAI', fontStyleLabel('KAI'), '页面标题，以及日课名、经名和各项设置的名称都用楷体。')
              Divider().strokeWidth(1).color($r('app.color.rule'))
              this.styleRow('SANS', fontStyleLabel('SANS'), '全部文字都用鸿蒙黑体，页面标题也是。')
              Text('数字、按钮和说明文字在三种样式下都用鸿蒙黑体，小字号也清楚。楷体没有收录的生僻字会用黑体显示。')
                .fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: SPACE_S })
              Text('字体大小').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text'))
                .margin({ top: SPACE_L, bottom: SPACE_XS })
              this.scaleRow(true, '跟随系统', '随手机设置里的字体大小变化')
              if (this.chosenScale === 'SYSTEM' && this.followPaused) {
                Text(FOLLOW_RESTART_NOTE).id('font-follow-restart-note').fontSize(FS_NOTE)
                  .fontColor($r('app.color.muted')).margin({ bottom: SPACE_S }).transition(appearEffect())
              }
              Divider().strokeWidth(1).color($r('app.color.rule'))
              this.scaleRow(false, '自选', '')
              if (this.chosenScale !== 'SYSTEM') {
                Column() {
                Text(this.levels[this.scaleIndex()].label).id('font-scale-current')
                  .fontSize(FS_BODY).fontColor($r('app.color.text'))
                ForEach([this.revision], (revision: number): void => {
                  Slider({ value: this.scaleIndex(), min: 0, max: this.levels.length - 1, step: 1 })
                    .id('font-scale-slider').width('100%').showSteps(true).enabled(!this.busy)
                    .accessibilityText('字体大小，' + this.levels[this.scaleIndex()].label)
                    .onChange((value: number, mode: SliderChangeMode): void => {
                      if (mode === SliderChangeMode.End || mode === SliderChangeMode.Click) {
                        this.selectScale(this.levels[Math.round(value)].value);
                      }
                    })
                }, (revision: number): string => String(revision))
                // 档名两端对齐，对准滑块两头与中间的刻度。
                Row() {
                  ForEach(this.levels, (level: FontScaleLevel): void => {
                    Text(level.label).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                  }, (level: FontScaleLevel): string => level.value)
                }.width('100%').justifyContent(FlexAlign.SpaceBetween)
                Text('只改变念迹里的字，不影响其他应用。').fontSize(FS_NOTE)
                  .fontColor($r('app.color.muted')).margin({ top: SPACE_S })
                }.width('100%').alignItems(HorizontalAlign.Start).transition(expandEffect())
              }
              if (this.saveFailure !== null) {
                Text(this.saveFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).margin({ top: SPACE_M })
                  .transition(appearEffect())
              }
            }.width('100%').alignItems(HorizontalAlign.Start)
              .padding({ left: GUTTER, right: GUTTER, bottom: 28 })
          }.id('font-list').width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
        }
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onShown((): void => { this.reload(); })
      .onBackPressed((): boolean => { if (!this.busy) this.stack.pop('back'); return true; })
  }
}
