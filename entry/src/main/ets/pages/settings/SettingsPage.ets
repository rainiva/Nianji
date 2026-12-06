import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { bundleManager, common } from '@kit.AbilityKit';
import { picker } from '@kit.CoreFileKit';
import { ColorMode, DEFAULT_COLOR_MODE } from '../../application/SettingsService';
import { DEFAULT_DAY_START_HOUR } from '../../domain/LocalDate';
import { appServices, appSignals, AppSignals } from '../../infrastructure/AppServices';
import { applyColorMode } from '../../infrastructure/Appearance';
import { errorMessage } from '../../presentation/Errors';
import { backupFileName, backupNoteIsError, backupTimestamp, beforeRestoreLine, EXPORT_DONE_NOTE, lastExportLine } from '../../presentation/BackupView';
import { manageModel } from '../../presentation/TaskManage';
import { fontSummary } from '../../presentation/FontPrefs';
import { AppearanceSwitch, appearanceSwitches, nextColorMode, dayStartExample, dayStartLabel,
  taskSummary, scriptureSummary } from '../../presentation/SettingsView';
import {
  FS_BODY, FS_NAME, FS_NOTE, GUTTER, MIN_TOUCH, NOTICE_MS, RADIUS_CARD, SPACE_L, SPACE_M, SPACE_S, SPACE_XS, TAB_GUTTER
} from '../Theme';
import { ScripturePickParam } from '../scripture/ScripturePickPage';
import { openBackupRestore } from './BackupFlow';
import { LinkRow, LoadFailure } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { appearEffect, expandAnimation, expandEffect } from '../Motion';

@ComponentV2
export struct SettingsGroupTitle {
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
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local signals: AppSignals = appSignals;
  @Local headerHeight: number = 60 + safeAreaSignal.top;
  @Local topFog: boolean = false;
  private scroller: Scroller = new Scroller();

  private updateFog(): void {
    const offset = this.scroller.currentOffset();
    if (offset === undefined) return;
    const next = offset.yOffset > 2;
    if (next !== this.topFog) this.topFog = next;
  }
  @Local mode: ColorMode = DEFAULT_COLOR_MODE;
  @Local dayStartHour: number = DEFAULT_DAY_START_HOUR;
  @Local tasks: string = '';
  @Local scriptures: string = '';
  @Local version: string = '';
  @Local fontDetail: string = '';
  @Local busy: boolean = false;
  @Local loaded: boolean = false;
  @Local loadFailure: string | null = null;
  @Local appearanceFailure: string | null = null;
  @Local lunarMarks: boolean = true;
  @Local lunarFailure: string | null = null;
  @Local switchRevision: number = 0;
  @Local exportLine: string = '';
  @Local undoLine: string | null = null;
  @Local backupBusy: boolean = false;
  @Local backupNote: string = '';
  @Local backupReadFailure: string | null = null;
  private exportNoteTimer: number | null = null;

  aboutToDisappear(): void {
    this.clearExportNoteTimer();
  }

  private clearExportNoteTimer(): void {
    if (this.exportNoteTimer !== null) {
      clearTimeout(this.exportNoteTimer);
      this.exportNoteTimer = null;
    }
  }

  private showExportDoneNote(): void {
    this.clearExportNoteTimer();
    this.backupNote = EXPORT_DONE_NOTE;
    this.exportNoteTimer = setTimeout((): void => {
      this.exportNoteTimer = null;
      if (this.backupNote === EXPORT_DONE_NOTE) this.backupNote = '';
    }, NOTICE_MS);
  }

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
      this.lunarMarks = settings.lunarMarks;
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
      try {
        applyColorMode(context, next);
      } catch (error) {
        // 持久化已成功，平台套用失败不能再声称设置未改动；下次启动会重试套用。
        this.appearanceFailure = '外观已保存，暂未生效，请重新打开念迹';
      }
      // 方案 B：先套用外观再做展开/收起，避免 animateTo 期间撞上 setColorMode 刷新资源。
      if (which === 'FOLLOW_SYSTEM') {
        this.getUIContext().animateTo(expandAnimation(), (): void => { this.mode = next; });
      } else {
        this.mode = next;
      }
    } catch (error) {
      this.appearanceFailure = errorMessage(error as Error, 'SETTINGS');
      // 原生开关已先行切换；保存失败时重建，确保按仍有效的 mode 还原两只开关。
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
    this.clearExportNoteTimer();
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
      this.showExportDoneNote();
      await this.reload();
    } catch (error) {
      this.clearExportNoteTimer();
      this.backupNote = errorMessage(error as Error, 'BACKUP');
    }
    finally { this.backupBusy = false; }
  }

  private async restoreBackup(beforeRestore: boolean = false): Promise<void> {
    if (this.busy || this.backupBusy) return;
    this.backupBusy = true;
    this.clearExportNoteTimer();
    this.backupNote = '';
    try {
      await openBackupRestore(this.getUIContext().getHostContext() as common.Context, this.stack,
        (note: string): void => { this.backupNote = note; this.reload(); }, beforeRestore);
    } catch (error) { this.backupNote = errorMessage(error as Error, 'BACKUP'); }
    finally { this.backupBusy = false; }
  }

  @Builder
  cardDivider(): void {
    // 用 1vp 矩形并禁掉隐式属性动画，避免 ArkUI Divider 在 animateTo 展开或 setColorMode 刷新时闪出默认蓝色。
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
              Column({ space: SPACE_L }) {
                // 日课
                Column({ space: SPACE_S }) {
                  Text('日课').fontSize(FS_NOTE).fontColor($r('app.color.muted')).padding({ left: 12 }).width('100%')
                  Column() {
                    LinkRow({ rowId: 'settings-tasks', title: '日课管理', note: '排序、编辑与取消归档', detail: this.tasks,
                      inCard: true, onOpen: (): void => this.open('task-manage') })
                    this.cardDivider()
                    LinkRow({ rowId: 'settings-scriptures', title: '经典', detail: this.scriptures,
                      inCard: true, onOpen: (): void => this.open('scripture-pick') })
                    this.cardDivider()
                    LinkRow({ rowId: 'settings-day-start', title: '日界时间',
                      note: dayStartExample(this.dayStartHour), detail: dayStartLabel(this.dayStartHour),
                      inCard: true, onOpen: (): void => this.open('day-start') })
                  }
                  .width('100%')
                  .backgroundColor($r('app.color.surface'))
                  .borderRadius(RADIUS_CARD)
                  .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
                  .clip(true)
                }.width('100%').alignItems(HorizontalAlign.Start)

                // 显示
                Column({ space: SPACE_S }) {
                  Text('显示').fontSize(FS_NOTE).fontColor($r('app.color.muted')).padding({ left: 12 }).width('100%')
                  Column() {
                    ForEach([this.switchRevision], (revision: number): void => {
                      Column() {
                        Row({ space: SPACE_S }) {
                          Column({ space: SPACE_XS }) {
                            Text('跟随系统').fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
                            Text('随手机的深浅色切换').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
                          Toggle({ type: ToggleType.Switch, isOn: appearanceSwitches(this.mode).followSystem })
                            .id('settings-follow-system').accessibilityText('跟随系统').selectedColor($r('app.color.ink_fill'))
                            .onChange((on: boolean): void => { this.changeAppearance('FOLLOW_SYSTEM', on); })
                        }.width('100%').constraintSize({ minHeight: MIN_TOUCH }).padding({ left: 16, right: 16, top: 12, bottom: 12 })
                        if (appearanceSwitches(this.mode).darkEnabled) {
                          Column() {
                            this.cardDivider()
                            Row({ space: SPACE_S }) {
                              Text('深色模式').fontFamily(this.fonts.name).fontSize(FS_NAME)
                                .fontColor($r('app.color.text'))
                                .layoutWeight(1)
                              Toggle({ type: ToggleType.Switch, isOn: appearanceSwitches(this.mode).dark })
                                .id('settings-dark').accessibilityText('深色模式').selectedColor($r('app.color.ink_fill'))
                                .onChange((on: boolean): void => { this.changeAppearance('DARK', on); })
                            }.width('100%').constraintSize({ minHeight: MIN_TOUCH }).padding({ left: 16, right: 16, top: 12, bottom: 12 })
                          }.width('100%').transition(expandEffect())
                        }
                      }
                    }, (revision: number): string => String(revision))
                    this.cardDivider()
                    LinkRow({ rowId: 'settings-font', title: '字体与大小', detail: this.fontDetail,
                      inCard: true, onOpen: (): void => this.open('font') })
                    this.cardDivider()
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
                        .padding({ left: 16, right: 16, top: 12, bottom: 12 })
                    }, (revision: number): string => String(revision))
                  }
                  .width('100%')
                  .backgroundColor($r('app.color.surface'))
                  .borderRadius(RADIUS_CARD)
                  .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
                  .clip(true)
                  if (this.appearanceFailure !== null) {
                    Text(this.appearanceFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
                      .transition(appearEffect())
                  }
                  if (this.lunarFailure !== null) {
                    Text(this.lunarFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
                      .transition(appearEffect())
                  }
                }.width('100%').alignItems(HorizontalAlign.Start)

                // 数据
                Column({ space: SPACE_S }) {
                  Text('数据').fontSize(FS_NOTE).fontColor($r('app.color.muted')).padding({ left: 12 }).width('100%')
                  Column() {
                    LinkRow({ rowId: 'settings-export', title: '导出备份', note: this.exportLine,
                      inCard: true, onOpen: (): void => { this.exportBackup(); } })
                    this.cardDivider()
                    LinkRow({ rowId: 'settings-restore', title: '从备份恢复', note: '恢复前会自动保存当前数据',
                      inCard: true, onOpen: (): void => { this.restoreBackup(); } })
                    if (this.undoLine !== null) {
                      this.cardDivider()
                      LinkRow({ rowId: 'settings-undo-restore', title: '还原到恢复前', note: this.undoLine,
                        inCard: true, onOpen: (): void => { this.restoreBackup(true); } })
                    }
                  }
                  .width('100%')
                  .backgroundColor($r('app.color.surface'))
                  .borderRadius(RADIUS_CARD)
                  .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
                  .clip(true)
                  if (this.backupNote !== '') {
                    Text(this.backupNote).fontSize(FS_NOTE).lineHeight(FS_NOTE * 1.55).fontColor(backupNoteIsError(this.backupNote) ? $r('app.color.danger') : $r('app.color.muted')).padding({ left: 12, right: 12 }).width('100%')
                      .transition(appearEffect())
                  }
                  if (this.backupReadFailure !== null) {
                    Text(this.backupReadFailure).fontSize(FS_BODY).fontColor($r('app.color.danger')).padding({ left: 12, right: 12 }).width('100%')
                      .transition(appearEffect())
                  }
                }.width('100%').alignItems(HorizontalAlign.Start)

                // 关于
                Column({ space: SPACE_S }) {
                  Text('关于').fontSize(FS_NOTE).fontColor($r('app.color.muted')).padding({ left: 12 }).width('100%')
                  Column() {
                    LinkRow({ rowId: 'settings-help', title: '帮助与反馈',
                      inCard: true, onOpen: (): void => this.open('help') })
                    this.cardDivider()
                    LinkRow({ rowId: 'settings-about', title: '关于与隐私', detail: this.version,
                      inCard: true, onOpen: (): void => this.open('about') })
                  }
                  .width('100%')
                  .backgroundColor($r('app.color.surface'))
                  .borderRadius(RADIUS_CARD)
                  .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
                  .clip(true)
                }.width('100%').alignItems(HorizontalAlign.Start)
              }
              .padding({ left: TAB_GUTTER, right: TAB_GUTTER, top: SPACE_XS, bottom: this.safeArea.bottom + 28 })
              .width('100%').alignItems(HorizontalAlign.Start)
              .enabled(!this.busy && !this.backupBusy)
            }
          }.width('100%').alignItems(HorizontalAlign.Start)
        }
        .id('settings-list').width('100%').height('100%').align(Alignment.Top).scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
        .onDidScroll((): void => this.updateFog())

        PageHeader({
          title: '设置',
          canBack: !this.backupBusy,
          fog: true,
          topFog: this.topFog,
          onHeaderHeight: (height: number): void => { this.headerHeight = height; },
          onBack: (): void => { this.stack.pop('back'); },
        })
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onReady((context: NavDestinationContext): void => {
        // 今日空态恢复后也落到设置，保留这次恢复结果供核对与还原。
        this.headerHeight = 60 + this.safeArea.top;
        const note: Object | undefined = context.pathInfo.param as Object | undefined;
        if (typeof note === 'string') this.backupNote = note as string;
      })
      .onShown((): void => { this.reload(); })
      .onBackPressed((): boolean => { if (!this.backupBusy) this.stack.pop('back'); return true; })
  }
}
