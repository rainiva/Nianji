import { appServices } from '../infrastructure/AppServices';
import { Icon, ICON_HISTORY, ICON_STATS, ICON_TODAY } from './Icon';
import { FONT_KAI, FS_BODY, FS_META, FS_SECTION, GUTTER, TABBAR_HEIGHT } from './Theme';
import { TodayPage } from './today/TodayPage';
import { TaskCreatePage } from './task/TaskCreatePage';

const TASK_CREATE: string = 'task-create';

@Entry
@ComponentV2
struct Index {
  @Local ready: boolean = false;
  @Local failed: boolean = false;
  @Local tab: number = 0;
  private stack: NavPathStack = new NavPathStack();

  aboutToAppear(): void {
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
    }
  }

  // 标签栏：三个标签平均分布，选中为墨绿。
  @Builder
  tabItem(label: string, icon: string, index: number): void {
    Column({ space: 3 }) {
      Icon({ path: icon, color: this.tab === index ? $r('app.color.ink') : $r('app.color.muted') })
      Text(label)
        .fontSize(FS_META)
        .fontColor(this.tab === index ? $r('app.color.ink') : $r('app.color.muted'))
        .fontWeight(this.tab === index ? FontWeight.Medium : FontWeight.Normal)
    }
    .width('100%')
    .height(TABBAR_HEIGHT)
    .padding({ top: 9 })
    .backgroundColor($r('app.color.surface'))
    .border({ width: { top: 1 }, color: $r('app.color.rule') })
  }

  @Builder
  placeholder(text: string): void {
    Column() {
      Text(text).fontSize(FS_BODY).fontColor($r('app.color.muted'))
    }
    .width('100%').height('100%').justifyContent(FlexAlign.Center).backgroundColor($r('app.color.paper'))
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
        Tabs({ barPosition: BarPosition.End, index: this.tab }) {
          TabContent() {
            TodayPage({ stack: this.stack, createRoute: TASK_CREATE })
          }.tabBar(this.tabItem('今日', ICON_TODAY, 0))
          TabContent() {
            this.placeholder('历史页还在制作中')
          }.tabBar(this.tabItem('历史', ICON_HISTORY, 1))
          TabContent() {
            this.placeholder('统计页还在制作中')
          }.tabBar(this.tabItem('统计', ICON_STATS, 2))
        }
        .barHeight(TABBAR_HEIGHT)
        .barBackgroundColor($r('app.color.surface'))
        .onChange((index: number): void => {
          this.tab = index;
        })
      }
      .navDestination(this.destinations)
      .hideTitleBar(true)
      .mode(NavigationMode.Stack)
      .backgroundColor($r('app.color.paper'))
    }
  }
}
