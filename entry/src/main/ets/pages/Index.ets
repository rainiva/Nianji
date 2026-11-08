import { KeyboardAvoidMode } from '@kit.ArkUI';
import { appServices } from '../infrastructure/AppServices';
import { motionReduced } from '../infrastructure/Feedback';
import { TabBarGlass, tabBarGlass } from '../infrastructure/TabBarGlass';
import { Icon, ICON_HISTORY, ICON_HISTORY_SELECTED, ICON_STATS, ICON_STATS_SELECTED, ICON_TODAY, ICON_TODAY_SELECTED, TabGlyph } from './Icon';
import { BAR_GLASS_MS, FONT_KAI, FS_BODY, FS_META, FS_SECTION, GUTTER, TABBAR_HEIGHT, TAB_FADE_MS } from './Theme';
import { TodayPage } from './today/TodayPage';
import { HistoryPage } from './history/HistoryPage';
import { StatsPage } from './stats/StatsPage';
import { TaskCreatePage } from './task/TaskCreatePage';
import { TaskEditPage } from './task/TaskEditPage';
import { TaskManagePage } from './task/TaskManagePage';
import { ScripturePickPage } from './scripture/ScripturePickPage';
import { ScriptureEditPage } from './scripture/ScriptureEditPage';
import { SettingsPage } from './settings/SettingsPage';
import { RestoreConfirmPage } from './settings/RestoreConfirmPage';
import { DayStartPage } from './settings/DayStartPage';
import { AboutPage } from './settings/AboutPage';
import { FeedbackPage } from './settings/FeedbackPage';
import { LicensePage } from './settings/LicensePage';

const TASK_CREATE: string = 'task-create';

@Entry
@ComponentV2
struct Index {
  @Local ready: boolean = false;
  @Local failed: boolean = false;
  @Local tab: number = 0;
  @Local bar: TabBarGlass = tabBarGlass;
  private stack: NavPathStack = new NavPathStack();

  aboutToAppear(): void {
    this.getUIContext().setKeyboardAvoidMode(KeyboardAvoidMode.RESIZE);
    this.getUIContext().getFont().registerFont({ familyName: FONT_KAI, familySrc: $rawfile('fonts/LXGWWenKai-Subset.ttf') });
    appServices().then((): void => {
      this.ready = true;
    }).catch((): void => {
      this.failed = true;
    });
  }

  @Builder
  destinations(name: string): void {
    if (name === TASK_CREATE) {
      TaskCreatePage({ stack: this.stack })
    } else if (name === 'task-edit') {
      TaskEditPage({ stack: this.stack })
    } else if (name === 'task-manage') {
      TaskManagePage({ stack: this.stack })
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
    } else if (name === 'feedback') {
      FeedbackPage({ stack: this.stack })
    } else if (name === 'about') {
      AboutPage({ stack: this.stack })
    } else if (name === 'license') {
      LicensePage({ stack: this.stack })
    }
  }

  // 参数均为固定的标签与几何；选中态仍在构建器内读取，避免按值传递状态。
  @Builder
  tabItem(label: string, icon: string, selected: TabGlyph, index: number): void {
    Column({ space: 3 }) {
      Icon({
        path: this.tab === index ? selected.stroke : icon,
        fillPath: this.tab === index ? selected.fill : '',
        knockPath: this.tab === index ? selected.knock : '',
        color: this.tab === index ? $r('app.color.ink') : $r('app.color.control')
      })
      Text(label)
        .fontSize(FS_META)
        .fontColor(this.tab === index ? $r('app.color.ink') : $r('app.color.muted'))
        .fontWeight(this.tab === index ? FontWeight.Medium : FontWeight.Normal)
    }
    .width('100%')
    .height(TABBAR_HEIGHT)
    .justifyContent(FlexAlign.End)
    .padding({ bottom: 2 })
  }

  private fadeAnimation(): AnimateParam {
    return { duration: motionReduced() ? 0 : TAB_FADE_MS, curve: Curve.EaseOut };
  }

  build() {
    if (this.failed) {
      Column({ space: 12 }) {
        Text('念迹没有打开数据').fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text'))
        Text('已有记录没有改动。请关闭念迹后重新打开；仍打不开时请勿清除应用数据，先联系开发者。')
          .fontSize(FS_BODY).fontColor($r('app.color.muted'))
      }
      .alignItems(HorizontalAlign.Start)
      .padding(GUTTER).width('100%').height('100%').justifyContent(FlexAlign.Center)
      .backgroundColor($r('app.color.paper'))
    } else if (!this.ready) {
      Column().width('100%').height('100%').backgroundColor($r('app.color.paper'))
    } else {
      Navigation(this.stack) {
        Stack({ alignContent: Alignment.Bottom }) {
        // 禁止标签间滑动，避免与页内横向手势（如历史周条）冲突；即时切换并淡入内容。
        Tabs({ barPosition: BarPosition.End, index: this.tab }) {
          TabContent() {
            Column() {
              TodayPage({ stack: this.stack, createRoute: TASK_CREATE, active: this.tab === 0 })
            }.padding({ bottom: TABBAR_HEIGHT }).opacity(this.tab === 0 ? 1 : 0).animation(this.fadeAnimation())
          }.tabBar(this.tabItem('今日', ICON_TODAY, ICON_TODAY_SELECTED, 0))
          TabContent() {
            Column() {
              HistoryPage({ stack: this.stack, active: this.tab === 1 })
            }.opacity(this.tab === 1 ? 1 : 0).animation(this.fadeAnimation())
          }.tabBar(this.tabItem('历史', ICON_HISTORY, ICON_HISTORY_SELECTED, 1))
          TabContent() {
            Column() {
              StatsPage({ stack: this.stack, active: this.tab === 2 })
            }.opacity(this.tab === 2 ? 1 : 0).animation(this.fadeAnimation())
          }.tabBar(this.tabItem('统计', ICON_STATS, ICON_STATS_SELECTED, 2))
        }
        .barHeight(TABBAR_HEIGHT)
        .barOverlap(true)
        .scrollable(false)
        .animationDuration(0)
        .barBackgroundColor(this.bar.glass ? $r('app.color.bar_glass') : $r('app.color.paper'))
        .barBackgroundBlurStyle(this.bar.glass ? BlurStyle.COMPONENT_THIN : BlurStyle.NONE)
        .animation({ duration: motionReduced() ? 0 : BAR_GLASS_MS, curve: Curve.EaseOut })
        .onChange((index: number): void => {
          this.tab = index;
        })
        // Tabs has no bar-only border; this non-interactive overlay marks its top edge.
        Column() {}
          .width('100%').height(TABBAR_HEIGHT)
          .border({ width: { top: 1 }, color: $r('app.color.rule') })
          .opacity(this.bar.glass ? 1 : 0)
          .animation({ duration: motionReduced() ? 0 : BAR_GLASS_MS, curve: Curve.EaseOut })
          .hitTestBehavior(HitTestMode.None)
          .accessibilityLevel('no')
        }.width('100%').height('100%')
      }
      .navDestination(this.destinations)
      .hideTitleBar(true)
      .mode(NavigationMode.Stack)
      .backgroundColor($r('app.color.paper'))
    }
  }
}
