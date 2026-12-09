import { FontSignal, fontSignal } from '../infrastructure/FontSignal';
import { attachImmersiveWindow, SafeAreaSignal, safeAreaSignal } from '../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../infrastructure/TextScaleSignal';
import { CHROME_MAX_FONT_SCALE, tabBarHeight } from '../presentation/TextScale';
import { KeyboardAvoidMode } from '@kit.ArkUI';
import { appServices, appSignals, AppSignals } from '../infrastructure/AppServices';
import { motionReduced } from '../infrastructure/Feedback';
import { Icon, ICON_HISTORY, ICON_HISTORY_SELECTED, ICON_STATS, ICON_STATS_SELECTED, ICON_TODAY, ICON_TODAY_SELECTED, TabGlyph } from './Icon';
import {
  FONT_KAI, FS_BODY, FS_META, FS_SECTION, GUTTER, SPACE_M, SPACE_XS, TABBAR_HEIGHT, TAB_FADE_MS
} from './Theme';
import { TodayPage } from './today/TodayPage';
import { HistoryPage } from './history/HistoryPage';
import { StatsPage } from './stats/StatsPage';
import { StatsTaskPage } from './stats/StatsTaskPage';
import { StatsTablePage } from './stats/StatsTablePage';
import { StatsArchivedPage } from './stats/StatsArchivedPage';
import { LotusPondPage } from './stats/LotusPondPage';
import { ReviewPage } from './stats/ReviewPage';
import { TaskCreatePage } from './task/TaskCreatePage';
import { TaskEditPage } from './task/TaskEditPage';
import { TaskManagePage } from './task/TaskManagePage';
import { ScripturePickPage } from './scripture/ScripturePickPage';
import { ScriptureEditPage } from './scripture/ScriptureEditPage';
import { SettingsPage } from './settings/SettingsPage';
import { RestoreConfirmPage } from './settings/RestoreConfirmPage';
import { DayStartPage } from './settings/DayStartPage';
import { FontPage } from './settings/FontPage';
import { AboutPage } from './settings/AboutPage';
import { HelpPage } from './settings/HelpPage';
import { LicensePage } from './settings/LicensePage';
import { MemorialPage } from './today/MemorialPage';

const TASK_CREATE: string = 'task-create';

@Entry
@ComponentV2
struct Index {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Local ready: boolean = false;
  @Local failed: boolean = false;
  @Local tab: number = 0;
  @Local tabVeil: number = 0;
  @Local tabVeilShown: boolean = false;
  @Local signals: AppSignals = appSignals;
  private tabVeilSeq: number = 0;
  private detachSafeArea: (() => void) | null = null;
  private stack: NavPathStack = new NavPathStack();

  // 点桌面卡片：回到今日页（关掉叠在上面的页面），由今日页弹出那项的记录面板。
  @Monitor('signals.widgetLaunches')
  onWidgetLaunch(): void {
    this.stack.clear(false);
    this.tab = 0;
  }

  aboutToAppear(): void {
    this.detachSafeArea = attachImmersiveWindow(this.getUIContext());
    this.getUIContext().setKeyboardAvoidMode(KeyboardAvoidMode.RESIZE);
    this.getUIContext().getFont().registerFont({ familyName: FONT_KAI, familySrc: $rawfile('fonts/LXGWWenKai-Subset.ttf') });
    appServices().then((): void => {
      this.ready = true;
    }).catch((): void => {
      this.failed = true;
    });
  }

  aboutToDisappear(): void {
    this.detachSafeArea?.();
    this.detachSafeArea = null;
  }

  @Builder
  destinations(name: string): void {
    if (name === TASK_CREATE) {
      TaskCreatePage({ stack: this.stack })
    } else if (name === 'task-edit') {
      TaskEditPage({ stack: this.stack })
    } else if (name === 'task-manage') {
      TaskManagePage({ stack: this.stack })
    } else if (name === 'stats-task') {
      StatsTaskPage({ stack: this.stack })
    } else if (name === 'stats-table') {
      StatsTablePage({ stack: this.stack })
    } else if (name === 'stats-archived') {
      StatsArchivedPage({ stack: this.stack })
    } else if (name === 'stats-pond') {
      LotusPondPage({ stack: this.stack })
    } else if (name === 'stats-review') {
      ReviewPage({ stack: this.stack })
    } else if (name === 'scripture-pick') {
      ScripturePickPage({ stack: this.stack })
    } else if (name === 'scripture-edit') {
      ScriptureEditPage({ stack: this.stack })
    } else if (name === 'settings') {
      SettingsPage({ stack: this.stack })
    } else if (name === 'restore-confirm') {
      RestoreConfirmPage({ stack: this.stack })
    } else if (name === 'day-start') {
      DayStartPage({ stack: this.stack })
    } else if (name === 'font') {
      FontPage({ stack: this.stack })
    } else if (name === 'help') {
      HelpPage({ stack: this.stack })
    } else if (name === 'about') {
      AboutPage({ stack: this.stack })
    } else if (name === 'license') {
      LicensePage({ stack: this.stack })
    } else if (name === 'memorials') {
      MemorialPage({ stack: this.stack })
    }
  }

  // 参数均为固定的标签与几何；选中态仍在构建器内读取，避免按值传递状态。
  @Builder
  tabItem(label: string, icon: string, selected: TabGlyph, index: number): void {
    Column({ space: SPACE_XS }) {
      Icon({
        fixed: true,
        path: this.tab === index ? selected.stroke : icon,
        fillPath: this.tab === index ? selected.fill : '',
        knockPath: this.tab === index ? selected.knock : '',
        color: this.tab === index ? $r('app.color.ink') : $r('app.color.control')
      })
      Text(label)
        .id(`tab-label-${index}`)
        .fontSize(FS_META)
        .maxFontScale(CHROME_MAX_FONT_SCALE).maxLines(1)
        .fontColor(this.tab === index ? $r('app.color.ink') : $r('app.color.muted'))
        .fontWeight(this.tab === index ? FontWeight.Medium : FontWeight.Normal)
    }
    .width('100%')
    .id(`tab-bar-item-${index}`)
    .height(tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom)
    .justifyContent(FlexAlign.End)
    .padding({ bottom: this.safeArea.bottom + 2 })
    .backgroundColor(Color.Transparent)
  }

  /** 切标签时用上层宣纸薄幕快速淡出替代页面本体 opacity 动画，避免离屏合成层在淡入期间屏蔽顶/底毛玻璃。 */
  private triggerTabFade(): void {
    const seq = ++this.tabVeilSeq;
    if (motionReduced()) {
      this.tabVeil = 0;
      this.tabVeilShown = false;
      return;
    }
    this.tabVeilShown = true;
    this.tabVeil = 0.5;
    this.getUIContext().animateTo({
      duration: TAB_FADE_MS,
      curve: Curve.EaseOut,
      onFinish: (): void => {
        if (this.tabVeilSeq === seq) {
          this.tabVeilShown = false;
        }
      },
    }, (): void => {
      this.tabVeil = 0;
    });
  }

  build() {
    if (this.failed) {
      Column({ space: SPACE_M }) {
        Text('念迹没能打开数据').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text'))
        Text('已有记录没有改动。请关闭念迹后重新打开；仍打不开时请勿清除应用数据，先联系开发者。')
          .fontSize(FS_BODY).fontColor($r('app.color.muted'))
      }
      .alignItems(HorizontalAlign.Start)
      .padding({ left: GUTTER, right: GUTTER, top: this.safeArea.top, bottom: this.safeArea.bottom })
      .width('100%').height('100%').justifyContent(FlexAlign.Center)
      .backgroundColor($r('app.color.paper'))
    } else if (!this.ready || !this.safeArea.ready) {
      Column().width('100%').height('100%').backgroundColor($r('app.color.paper'))
    } else {
      Navigation(this.stack) {
        Stack({ alignContent: Alignment.Top }) {
          // 禁止标签间滑动，避免与页内横向手势（如历史周条）冲突；页面本体保持 opacity=1 保障顶/底毛玻璃首帧生效。
          Tabs({ barPosition: BarPosition.End, index: this.tab }) {
            TabContent() {
              TodayPage({ stack: this.stack, createRoute: TASK_CREATE, active: this.tab === 0 })
            }.tabBar(this.tabItem('今日', ICON_TODAY, ICON_TODAY_SELECTED, 0))
            TabContent() {
              HistoryPage({ stack: this.stack, active: this.tab === 1 })
            }.tabBar(this.tabItem('历史', ICON_HISTORY, ICON_HISTORY_SELECTED, 1))
            TabContent() {
              StatsPage({ stack: this.stack, active: this.tab === 2 })
            }.tabBar(this.tabItem('统计', ICON_STATS, ICON_STATS_SELECTED, 2))
          }
          .barHeight(tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom)
          .barOverlap(true)
          .barBackgroundBlurStyle(BlurStyle.NONE)
          .scrollable(false)
          .animationDuration(0)
          .barBackgroundColor(Color.Transparent)
          .expandSafeArea([SafeAreaType.KEYBOARD])
          .onChange((index: number): void => {
            this.tab = index;
            this.triggerTabFade();
          })

          // 宣纸薄幕常驻且仅盖住内容区（留出底栏稳固不动），淡出完毕再隐藏以完整播放过渡。
          Column()
            .width('100%')
            .height(`calc(100% - ${tabBarHeight(TABBAR_HEIGHT, FS_META, this.textScale.fontScale) + this.safeArea.bottom}vp)`)
            .backgroundColor($r('app.color.paper'))
            .opacity(this.tabVeil)
            .visibility(this.tabVeilShown ? Visibility.Visible : Visibility.None)
            .hitTestBehavior(HitTestMode.None)
            .accessibilityLevel('no')
        }
        .width('100%')
        .height('100%')
      }
      .navDestination(this.destinations)
      .hideTitleBar(true)
      .mode(NavigationMode.Stack)
      .backgroundColor($r('app.color.paper'))
    }
  }
}
