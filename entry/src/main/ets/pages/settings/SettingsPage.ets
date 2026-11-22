import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { bundleManager, common } from '@kit.AbilityKit';
import { picker } from '@kit.CoreFileKit';
import { ColorMode, DEFAULT_COLOR_MODE, DEFAULT_ONE_HAND_MODE, OneHandMode } from '../../application/SettingsService';
import { DEFAULT_DAY_START_HOUR } from '../../domain/LocalDate';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { applyColorMode } from '../../infrastructure/Appearance';
import { GripSideAdapter, gripSideAdapter } from '../../infrastructure/GripSideAdapter';
import { errorMessage } from '../../presentation/Errors';
import { backupFileName, backupNoteIsError, backupTimestamp, beforeRestoreLine, lastExportLine } from '../../presentation/BackupView';
import { manageModel } from '../../presentation/TaskManage';
import { fontSummary } from '../../presentation/FontPrefs';
import { AppearanceSwitch, appearanceSwitches, nextColorMode, dayStartExample, dayStartLabel,
  taskSummary, scriptureSummary } from '../../presentation/SettingsView';
import { Icon, ICON_BACK } from '../Icon';
import {
  FS_BODY, FS_NAME, FS_NOTE, FS_SECTION, GUTTER, MIN_TOUCH, SPACE_M, SPACE_S, SPACE_XS
} from '../Theme';
import { ScripturePickParam } from '../scripture/ScripturePickPage';
import { openBackupRestore } from './BackupFlow';
import { ConfirmActions, LinkRow, LoadFailure } from '../form/FormParts';
import { appearEffect, expandAnimation, expandEffect } from '../Motion';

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
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local signals: AppSignals = appSignals;
  @Local mode: ColorMode = DEFAULT_COLOR_MODE;
  @Local oneHandMode: OneHandMode = DEFAULT_ONE_HAND_MODE;
  @Local grip: GripSideAdapter = gripSideAdapter;
  @Local dayStartHour: number = DEFAULT_DAY_START_HOUR;
  @Local tasks: string = '';
  @Local scriptures: string = '';
  @Local version: string = '';
  @Local fontDetail: string = '';
  @Local busy: boolean = false;
  @Local loaded: boolean = false;
  @Local loadFailure: string | null = null;
  @Local appearanceFailure: string | null = null;
  @Local gripFailure: string | null = null;
  @Local lunarMarks: boolean = true;
  @Local lunarFailure: string | null = null;
  @Local switchRevision: number = 0;
  @Local exportLine: string = '';
  @Local undoLine: string | null = null;
  @Local exportConfirm: boolean = false;
  @Local backupBusy: boolean = false;
  @Local backupNote: string = '';
  @Local backupReadFailure: string | null = null;

  @Monitor('signals.foregrounds', 'signals.dataVersion')
  onDataChanged(): void {
    this.reload();
  }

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
      this.fontDetail = fontSummary(settings);
      this.oneHandMode = settings.oneHandMode;
      this.lunarMarks = settings.lunarMarks;
      this.grip.probe();
      this.dayStartHour = settings.dayStartHour;
      this.tasks = taskSummary(model.active.length, model.archived.length);
      this.scriptures = scriptureSummary(scriptures.length);
      this.version = version;
      this.loaded = true;
      // 备份文件读取失败只影响数据组，不挡住其他设置与已有记录。
      this.backupReadFailure = null;
      try {
        this.exportLine = lastExportLine(await services.backups.lastExport(), today);
        const before = await services.backupStore.readBeforeRestore();
        this.undoLine = before === null ? null : beforeRestoreLine((await services.backups.inspect(before)).exportedAt);
      } catch (_) {
        this.undoLine = null;
        // 读取失败与刚完成的恢复无关，不能覆盖恢复结果或声称原数据未变。
        this.backupReadFailure = '备份信息暂时无法读取，请重新打开念迹后核对';
      }
    } catch (error) { this.loadFailure = errorMessage(error as Error, 'LOAD'); }
    finally { this.busy = false; }
  }

  private async changeAppearance(which: AppearanceSwitch, on: boolean): Promise<void> {
    if (this.busy || this.backupBusy) {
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
        this.appearanceFailure = '外观已保存，暂未生效，请重新打开念迹';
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
    if (this.busy || this.backupBusy) {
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

  private async changeLunar(on: boolean): Promise<void> {
    if (on === this.lunarMarks) return;
    if (this.busy || this.backupBusy) {
      this.switchRevision++;
      return;
    }
    this.busy = true;
    this.lunarFailure = null;
    try {
      const services = await appServices();
      await services.settings.setLunarMarks(on);
      this.lunarMarks = on;
      // 今日页与历史页按开关重读页头。
      appSignals.dataVersion++;
    } catch (error) {
      this.lunarFailure = errorMessage(error as Error, 'SETTINGS');
      this.switchRevision++;
    } finally { this.busy = false; }
  }

  private open(route: string): void {
    if (this.busy || this.backupBusy) return;
    if (route === 'scripture-pick') {
      const param: ScripturePickParam = { mode: 'MANAGE' };
      this.stack.pushPathByName(route, param);
    } else {
      this.stack.pushPathByName(route, '');
    }
  }

  private async exportBackup(): Promise<void> {
    if (this.busy || this.backupBusy) return;
    this.backupBusy = true;
    this.exportConfirm = false;
    this.backupNote = '';
    try {
      const services = await appServices();
      const context = this.getUIContext().getHostContext() as common.Context;
      const options: picker.DocumentSaveOptions = { newFileNames: [backupFileName(await services.settings.today())] };
      const uris = await new picker.DocumentViewPicker(context).save(options);
      if (uris.length === 0) return;
      const at = backupTimestamp(new Date());
      const text = await services.backups.exportBackup(at);
      await services.backupStore.writeUserFile(uris[0], text);
      await services.backups.markExported(at);
      this.backupNote = '已导出';
      await this.reload();
    } catch (error) { this.backupNote = errorMessage(error as Error, 'BACKUP'); }
    finally { this.backupBusy = false; }
  }

  private async restoreBackup(beforeRestore: boolean = false): Promise<void> {
    if (this.busy || this.backupBusy) return;
    this.backupBusy = true;
    this.backupNote = '';
    this.exportConfirm = false;
    try {
      await openBackupRestore(this.getUIContext().getHostContext() as common.Context, this.stack,
        (note: string): void => { this.backupNote = note; this.reload(); }, beforeRestore);
    } catch (error) { this.backupNote = errorMessage(error as Error, 'BACKUP'); }
    finally { this.backupBusy = false; }
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: SPACE_XS }) {
          Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_BACK }) }
            .width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor(Color.Transparent).accessibilityText('返回')
            .enabled(!this.backupBusy)
            .onClick((): void => { this.stack.pop('back'); })
          Text('设置').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }.width('100%').padding({ left: 0, right: 12, top: 4, bottom: 8 })
        if (this.loadFailure !== null) {
          LoadFailure({ message: this.loadFailure, canRetry: !this.busy,
            onRetry: (): void => { this.reload(); } }).padding({ left: GUTTER, right: GUTTER })
        }
        if (this.loaded) {
          Scroll() {
            Column() {
              SettingsGroupTitle({ title: '日课' })
              LinkRow({ rowId: 'settings-tasks', title: '日课管理', note: '排序、已归档、取消归档', detail: this.tasks,
                onOpen: (): void => this.open('task-manage') })
              Divider().strokeWidth(1).color($r('app.color.rule'))
              LinkRow({ rowId: 'settings-scriptures', title: '经典', detail: this.scriptures,
                onOpen: (): void => this.open('scripture-pick') })
              Divider().strokeWidth(1).color($r('app.color.rule'))
              LinkRow({ rowId: 'settings-day-start', title: '日界时间',
                note: dayStartExample(this.dayStartHour), detail: dayStartLabel(this.dayStartHour),
                onOpen: (): void => this.open('day-start') })
              SettingsGroupTitle({ title: '显示与操作' })
              ForEach([this.switchRevision], (revision: number): void => {
                Column() {
                  Row() {
                    Column({ space: SPACE_XS }) {
                      Text('跟随系统').fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
                      Text('随手机的深浅色切换').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                    }.layoutWeight(1).alignItems(HorizontalAlign.Start)
                    Toggle({ type: ToggleType.Switch, isOn: appearanceSwitches(this.mode).followSystem })
                      .id('settings-follow-system').accessibilityText('跟随系统').selectedColor($r('app.color.ink_fill'))
                      .onChange((on: boolean): void => { this.changeAppearance('FOLLOW_SYSTEM', on); })
                  }.width('100%').constraintSize({ minHeight: MIN_TOUCH }).padding({ top: 8, bottom: 8 })
                  Divider().strokeWidth(1).color($r('app.color.rule'))
                  Row() {
                    Text('深色模式').fontFamily(this.fonts.name).fontSize(FS_NAME)
                      .fontColor(appearanceSwitches(this.mode).darkEnabled ? $r('app.color.text') : $r('app.color.muted'))
                      .layoutWeight(1)
                    Toggle({ type: ToggleType.Switch, isOn: appearanceSwitches(this.mode).dark })
                      .id('settings-dark').accessibilityText('深色模式').selectedColor($r('app.color.ink_fill'))
                      .enabled(appearanceSwitches(this.mode).darkEnabled)
                      .onChange((on: boolean): void => { this.changeAppearance('DARK', on); })
                  }.width('100%').constraintSize({ minHeight: MIN_TOUCH }).padding({ top: 8, bottom: 8 })
                }
              }, (revision: number): string => String(revision))
              if (this.appearanceFailure !== null) {
                Text(this.appearanceFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
                  .transition(appearEffect())
              }
              Divider().strokeWidth(1).color($r('app.color.rule'))
              LinkRow({ rowId: 'settings-font', title: '字体', detail: this.fontDetail,
                onOpen: (): void => this.open('font') })
              Divider().strokeWidth(1).color($r('app.color.rule'))
              ForEach([this.switchRevision], (revision: number): void => {
                Row({ space: SPACE_S }) {
                  Column({ space: SPACE_XS }) {
                    Text('农历与斋日').fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
                    Text('在日期旁显示农历、十斋日和佛菩萨纪念日').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                  }.layoutWeight(1).alignItems(HorizontalAlign.Start)
                  Toggle({ type: ToggleType.Switch, isOn: this.lunarMarks })
                    .accessibilityText('农历与斋日').selectedColor($r('app.color.ink_fill'))
                    .onChange((on: boolean): void => { this.changeLunar(on); })
                }.id('settings-lunar').width('100%').constraintSize({ minHeight: MIN_TOUCH })
                  .padding({ top: 8, bottom: 8 })
              }, (revision: number): string => String(revision))
              if (this.lunarFailure !== null) {
                Text(this.lunarFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
                  .transition(appearEffect())
              }
              if (this.grip.supported !== false) {
                Divider().strokeWidth(1).color($r('app.color.rule'))
                ForEach([this.switchRevision], (revision: number): void => {
                  Row({ space: SPACE_S }) {
                    Column({ space: SPACE_XS }) {
                      Text('智感握姿').fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
                      Text('按握持的手换边；关闭时按右手摆放').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                    }.layoutWeight(1).alignItems(HorizontalAlign.Start)
                    Toggle({ type: ToggleType.Switch, isOn: this.oneHandMode === 'FOLLOW_GRIP' })
                      .accessibilityText('智感握姿').selectedColor($r('app.color.ink_fill'))
                      .onChange((on: boolean): void => { this.changeGrip(on); })
                  }.id('settings-grip').width('100%').constraintSize({ minHeight: MIN_TOUCH })
                    .padding({ top: 8, bottom: 8 })
                }, (revision: number): string => String(revision))
                if (this.gripFailure !== null) {
                  Text(this.gripFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
                    .transition(appearEffect())
                }
              }
              SettingsGroupTitle({ title: '数据' })
              LinkRow({ rowId: 'settings-export', title: '导出备份', note: this.exportLine,
                onOpen: (): void => {
                  this.getUIContext().animateTo(expandAnimation(), (): void => { this.exportConfirm = true; this.backupNote = ''; });
                } })
              if (this.exportConfirm) {
                Column({ space: SPACE_S }) {
                  Text('备份文件含你的修习记录，未加密，请妥善保管')
                    .fontSize(FS_NOTE).fontColor($r('app.color.muted')).width('100%')
                  ConfirmActions({ confirmLabel: '继续导出', confirmId: 'settings-export-continue',
                    onConfirm: (): void => { this.exportBackup(); }, onCancel: (): void => {
                      this.getUIContext().animateTo(expandAnimation(), (): void => { this.exportConfirm = false; });
                    } })
                }.alignItems(HorizontalAlign.Start).width('100%').padding({ bottom: SPACE_M }).transition(expandEffect())
              }
              Divider().strokeWidth(1).color($r('app.color.rule'))
              LinkRow({ rowId: 'settings-restore', title: '从备份恢复', note: '恢复前会自动保存当前数据',
                onOpen: (): void => { this.restoreBackup(); } })
              if (this.undoLine !== null) {
                Divider().strokeWidth(1).color($r('app.color.rule'))
                LinkRow({ rowId: 'settings-undo-restore', title: '还原到恢复前', note: this.undoLine,
                  onOpen: (): void => { this.restoreBackup(true); } })
              }
              if (this.backupNote !== '') {
                Text(this.backupNote).fontSize(FS_BODY).fontColor(backupNoteIsError(this.backupNote) ? $r('app.color.danger') : $r('app.color.muted')).width('100%')
                  .transition(appearEffect())
              }
              if (this.backupReadFailure !== null) {
                Text(this.backupReadFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
                  .transition(appearEffect())
              }
              SettingsGroupTitle({ title: '关于' })
              LinkRow({ rowId: 'settings-feedback', title: '问题反馈', note: '联网发送给开发者',
                onOpen: (): void => this.open('feedback') })
              Divider().strokeWidth(1).color($r('app.color.rule'))
              LinkRow({ rowId: 'settings-about', title: '关于与隐私', detail: this.version,
                onOpen: (): void => this.open('about') })
            }.padding({ left: GUTTER, right: GUTTER, bottom: 28 }).width('100%').alignItems(HorizontalAlign.Start)
              .enabled(!this.busy && !this.backupBusy)
          }.id('settings-list').width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
        }
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onReady((context: NavDestinationContext): void => {
        // 今日空态恢复后也落到设置，保留这次恢复结果供核对与还原。
        const note: Object | undefined = context.pathInfo.param as Object | undefined;
        if (typeof note === 'string') this.backupNote = note as string;
      })
      .onShown((): void => { this.reload(); })
      .onBackPressed((): boolean => { if (!this.backupBusy) this.stack.pop('back'); return true; })
  }
}
