import { bundleManager, common } from '@kit.AbilityKit';
import { ColorMode, DEFAULT_COLOR_MODE, DEFAULT_ONE_HAND_MODE, OneHandMode } from '../../application/SettingsService';
import { DEFAULT_DAY_START_HOUR } from '../../domain/LocalDate';
import { appServices } from '../../infrastructure/AppServices';
import { applyColorMode } from '../../infrastructure/Appearance';
import { GripSideAdapter, gripSideAdapter } from '../../infrastructure/GripSideAdapter';
import { errorMessage } from '../../presentation/Errors';
import { manageModel } from '../../presentation/TaskManage';
import { AppearanceSwitch, appearanceSwitches, nextColorMode, dayStartExample, dayStartLabel,
  taskSummary, scriptureSummary } from '../../presentation/SettingsView';
import { Icon, ICON_BACK, ICON_CHEVRON } from '../Icon';
import { FONT_KAI, FS_BODY, FS_NAME, FS_NOTE, FS_SECTION, GUTTER, MIN_TOUCH } from '../Theme';
import { ScripturePickParam } from '../scripture/ScripturePickPage';

/** 行尾摘要是响应式输入，不能通过带参数的 Builder 捕获初次读取的值。 */
@ComponentV2
struct SettingsLink {
  @Require @Param rowId: string;
  @Require @Param title: string;
  @Param note: string = '';
  @Param detail: string = '';
  @Event onOpen: () => void = (): void => {};

  build() {
    Row({ space: 8 }) {
      Column({ space: 5 }) {
        Text(this.title).fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text'))
        if (this.note !== '') {
          Text(this.note).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
        }
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      Text(this.detail).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      Icon({ path: ICON_CHEVRON, iconSize: 20, color: $r('app.color.muted') })
    }.id(this.rowId).width('100%').constraintSize({ minHeight: MIN_TOUCH })
      .padding({ top: 14, bottom: 14 }).onClick((): void => this.onOpen())
  }
}

@ComponentV2
struct SettingsGroupTitle {
  @Require @Param title: string;

  build() {
    Text(this.title).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      .padding({ top: 24, bottom: 6 }).width('100%')
  }
}

/** 设置只在规范服务写入成功后更新；子页返回统一重读摘要。 */
@ComponentV2
export struct SettingsPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local mode: ColorMode = DEFAULT_COLOR_MODE;
  @Local oneHandMode: OneHandMode = DEFAULT_ONE_HAND_MODE;
  @Local grip: GripSideAdapter = gripSideAdapter;
  @Local dayStartHour: number = DEFAULT_DAY_START_HOUR;
  @Local tasks: string = '';
  @Local scriptures: string = '';
  @Local version: string = '';
  @Local busy: boolean = false;
  @Local loaded: boolean = false;
  @Local loadFailure: string | null = null;
  @Local appearanceFailure: string | null = null;
  @Local gripFailure: string | null = null;
  @Local switchRevision: number = 0;

  private async reload(): Promise<void> {
    this.busy = true;
    this.loadFailure = null;
    try {
      const services = await appServices();
      const settings = await services.settings.getSettings();
      const tasks = await services.tasks.listTasks();
      const today = await services.settings.today();
      const model = manageModel(tasks, today);
      const scriptures = await services.scriptures.listScriptures();
      const version = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName;
      this.mode = settings.colorMode;
      this.oneHandMode = settings.oneHandMode;
      this.grip.probe();
      this.dayStartHour = settings.dayStartHour;
      this.tasks = taskSummary(model.active.length, model.archived.length);
      this.scriptures = scriptureSummary(scriptures.length);
      this.version = version;
      this.loaded = true;
    } catch (error) { this.loadFailure = errorMessage(error as Error, 'LOAD'); }
    finally { this.busy = false; }
  }

  private async changeAppearance(which: AppearanceSwitch, on: boolean): Promise<void> {
    if (this.busy) {
      // 原生开关已切换；拒绝本次写入时仍须按有效 mode 还原，避免界面与设置分离。
      this.switchRevision++;
      return;
    }
    const next = nextColorMode(this.mode, which, on);
    if (next === this.mode) return;
    this.busy = true;
    this.appearanceFailure = null;
    try {
      const context = this.getUIContext().getHostContext() as common.Context;
      const services = await appServices();
      await services.settings.setColorMode(next);
      this.mode = next;
      try {
        applyColorMode(context, next);
      } catch (error) {
        // 持久化已成功，平台套用失败不能再声称设置未改动；下次启动会重试套用。
        this.appearanceFailure = '外观已保存，暂未套用。请重新打开念迹。';
      }
    } catch (error) {
      this.appearanceFailure = errorMessage(error as Error, 'SETTINGS');
      // 原生开关已先行切换；保存失败时重建，确保按仍有效的 mode 还原两只开关。
      this.switchRevision++;
    } finally { this.busy = false; }
  }

  private async changeGrip(on: boolean): Promise<void> {
    const next: OneHandMode = on ? 'FOLLOW_GRIP' : 'FIXED_RIGHT';
    // 重建原生开关时也可能回调；相同值不写设置、不再次重建。
    if (next === this.oneHandMode) return;
    if (this.busy) {
      this.switchRevision++;
      return;
    }
    this.busy = true;
    this.gripFailure = null;
    try {
      const services = await appServices();
      await services.settings.setOneHandMode(next);
      this.oneHandMode = next;
      await this.grip.sync();
    } catch (error) {
      this.gripFailure = errorMessage(error as Error, 'SETTINGS');
      // 保存失败后仍以持久化前的值重建，避免开关显示未保存的状态。
      this.switchRevision++;
    } finally { this.busy = false; }
  }

  private open(route: string): void {
    if (this.busy) return;
    if (route === 'scripture-pick') {
      const param: ScripturePickParam = { mode: 'MANAGE' };
      this.stack.pushPathByName(route, param);
    } else {
      this.stack.pushPathByName(route, '');
    }
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: 4 }) {
          Button({ type: ButtonType.Circle }) { Icon({ path: ICON_BACK }) }
            .width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor(Color.Transparent).accessibilityText('返回')
            .onClick((): void => { this.stack.pop('back'); })
          Text('设置').fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }.width('100%').padding({ left: 12, right: 12, top: 4, bottom: 8 })
        if (this.loadFailure !== null) {
          Row({ space: 8 }) {
            Text(this.loadFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).layoutWeight(1)
            Button('重试').height(MIN_TOUCH).fontSize(FS_BODY).fontColor($r('app.color.ink'))
              .backgroundColor(Color.Transparent).enabled(!this.busy)
              .onClick((): void => { this.reload(); })
          }.padding({ left: GUTTER, right: GUTTER })
        }
        if (this.loaded) {
          Scroll() {
            Column() {
              SettingsGroupTitle({ title: '外观' })
              ForEach([this.switchRevision], (revision: number): void => {
                Column() {
                  Row() {
                    Text('深色模式').fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text')).layoutWeight(1)
                    Toggle({ type: ToggleType.Switch, isOn: appearanceSwitches(this.mode).dark })
                      .id('settings-dark').accessibilityText('深色模式').selectedColor($r('app.color.ink'))
                      .onChange((on: boolean): void => { this.changeAppearance('DARK', on); })
                  }.width('100%').constraintSize({ minHeight: MIN_TOUCH }).padding({ top: 12, bottom: 12 })
                  Row() {
                    Column({ space: 5 }) {
                      Text('跟随系统').fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text'))
                      Text('随手机的深浅色切换').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                    }.layoutWeight(1).alignItems(HorizontalAlign.Start)
                    Toggle({ type: ToggleType.Switch, isOn: appearanceSwitches(this.mode).followSystem })
                      .id('settings-follow-system').accessibilityText('跟随系统').selectedColor($r('app.color.ink'))
                      .onChange((on: boolean): void => { this.changeAppearance('FOLLOW_SYSTEM', on); })
                  }.width('100%').constraintSize({ minHeight: MIN_TOUCH }).padding({ top: 12, bottom: 12 })
                }
              }, (revision: number): string => String(revision))
              if (this.appearanceFailure !== null) {
                Text(this.appearanceFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
              }
              SettingsGroupTitle({ title: '日课' })
              SettingsLink({ rowId: 'settings-tasks', title: '日课管理', note: '排序、已归档、取消归档', detail: this.tasks,
                onOpen: (): void => this.open('task-manage') })
              SettingsLink({ rowId: 'settings-scriptures', title: '经典', detail: this.scriptures,
                onOpen: (): void => this.open('scripture-pick') })
              SettingsGroupTitle({ title: '记录' })
              SettingsLink({ rowId: 'settings-day-start', title: '日界时间',
                note: dayStartExample(this.dayStartHour), detail: dayStartLabel(this.dayStartHour),
                onOpen: (): void => this.open('day-start') })
              if (this.grip.supported !== false) {
                ForEach([this.switchRevision], (revision: number): void => {
                  Row({ space: 8 }) {
                    Column({ space: 5 }) {
                      Text('智感握姿').fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text'))
                      Text('按握持的手换边；关闭时按右手摆放').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                    }.layoutWeight(1).alignItems(HorizontalAlign.Start)
                    Toggle({ type: ToggleType.Switch, isOn: this.oneHandMode === 'FOLLOW_GRIP' })
                      .accessibilityText('智感握姿').selectedColor($r('app.color.ink'))
                      .onChange((on: boolean): void => { this.changeGrip(on); })
                  }.id('settings-grip').width('100%').constraintSize({ minHeight: MIN_TOUCH })
                    .padding({ top: 12, bottom: 12 })
                }, (revision: number): string => String(revision))
                if (this.gripFailure !== null) {
                  Text(this.gripFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
                }
              }
              SettingsGroupTitle({ title: '关于' })
              SettingsLink({ rowId: 'settings-about', title: '关于与隐私', detail: this.version,
                onOpen: (): void => this.open('about') })
              Text('念迹只在本机保存记录，不联网、不需要账号。').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                .width('100%').padding({ top: 24, bottom: 28 })
            }.padding({ left: GUTTER, right: GUTTER }).width('100%').alignItems(HorizontalAlign.Start).enabled(!this.busy)
          }.id('settings-list').width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
        }
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onShown((): void => { this.reload(); })
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
