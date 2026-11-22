import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { applyFontStyle } from '../../infrastructure/FontSignal';
import type { common } from '@kit.AbilityKit';
import { RuleViolation } from '../../domain/DailyRecord';
import { appServices, appSignals } from '../../infrastructure/AppServices';
import { applyColorMode } from '../../infrastructure/Appearance';
import { applyFontScale } from '../../infrastructure/FontScaleAdapter';
import { gripSideAdapter } from '../../infrastructure/GripSideAdapter';
import { restoreButtonLabel, restoreResultNote, restoreSummary } from '../../presentation/BackupView';
import { errorMessage } from '../../presentation/Errors';
import { PageHeader } from '../form/PageHeader';
import {
  FS_BODY, FS_NOTE, GUTTER, MIN_TOUCH, RADIUS_PILL, SPACE_L, WIDE_BUTTON_HEIGHT
} from '../Theme';
import type { RestoreConfirmParam } from './BackupFlow';

@ComponentV2
export struct RestoreConfirmPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local title: string = '从备份恢复';
  @Local revert: boolean = false;
  @Local lines: string[] = [];
  @Local busy: boolean = false;
  @Local failure: string | null = null;
  private text: string = '';

  private cancel(): void {
    if (!this.busy) this.stack.pop('');
  }

  private async restore(): Promise<void> {
    if (this.busy || this.text === '') return;
    this.busy = true;
    this.failure = null;
    let promoteFailed: boolean = false;
    try {
      const services = await appServices();
      try {
        await services.backups.restore(this.text);
      } catch (error) {
        // 整理暂存失败发生在提交之后；仍须刷新并套用设置，不能再次执行恢复。
        if (!(error instanceof RuleViolation) || error.code !== 'BACKUP_PROMOTE_FAILED') throw error as Error;
        promoteFailed = true;
      }
      appSignals.dataVersion++;
      let applyFailed: boolean = false;
      try {
        const context = this.getUIContext().getHostContext() as common.Context;
        const settings = await services.settings.getSettings();
        applyFontStyle(settings.fontStyle);
        applyFontScale(context, settings.fontScale);
        applyColorMode(context, settings.colorMode);
      }
      catch (_) { applyFailed = true; }
      // 外观失败仍尝试握姿，让互不依赖的设置各自有机会生效。
      try { if (!(await gripSideAdapter.sync())) applyFailed = true; }
      catch (_) { applyFailed = true; }
      this.stack.pop(restoreResultNote(promoteFailed, applyFailed, this.revert));
    } catch (error) {
      this.failure = errorMessage(error as Error, 'BACKUP');
    } finally { this.busy = false; }
  }

  build() {
    NavDestination() {
      Column() {
        PageHeader({
          title: this.title,
          canBack: !this.busy,
          onBack: (): void => this.cancel(),
        })
        Scroll() {
          Column({ space: SPACE_L }) {
            ForEach(this.lines, (line: string): void => {
              Text(line).fontSize(FS_BODY).fontColor($r('app.color.text')).width('100%')
            }, (line: string): string => line)
            if (this.failure !== null) {
              Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.danger')).width('100%')
            }
            Button(restoreButtonLabel(this.revert, this.busy)).id('restore-confirm')
              .width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
              .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT }).borderRadius(RADIUS_PILL).fontSize(FS_BODY)
              .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
              .backgroundColor(Color.Transparent).fontColor($r('app.color.danger'))
              .border({ width: 1, color: $r('app.color.danger') }).enabled(!this.busy && this.text !== '')
              .onClick((): void => { this.restore(); })
            Button('取消').id('restore-cancel').width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH).constraintSize({ minHeight: MIN_TOUCH }).fontSize(FS_BODY)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
              .backgroundColor(Color.Transparent).fontColor($r('app.color.muted')).enabled(!this.busy)
              .onClick((): void => this.cancel())
          }.width('100%').alignItems(HorizontalAlign.Start).padding({ left: GUTTER, right: GUTTER, top: 24, bottom: 28 })
        }.width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onReady((context: NavDestinationContext): void => {
        const param = context.pathInfo.param as RestoreConfirmParam;
        this.title = param.title;
        this.revert = param.revert;
        this.text = param.text;
        this.lines = restoreSummary(param.summary);
      })
      .onBackPressed((): boolean => { this.cancel(); return true; })
  }
}
