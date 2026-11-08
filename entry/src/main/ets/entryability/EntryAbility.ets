import { AbilityConstant, Configuration, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { databaseNameFor, UITEST_DATABASE_PARAM } from '../application/DatabaseSetup';
import type { Settings } from '../application/SettingsService';
import { appServices, appSignals, AppServices, startAppServices } from '../infrastructure/AppServices';
import { applyColorMode } from '../infrastructure/Appearance';
import { applyFontStyle } from '../infrastructure/FontSignal';
import { applyFontScale, captureSystemFontScale, updateFontScale } from '../infrastructure/FontScaleAdapter';
import { gripSideAdapter } from '../infrastructure/GripSideAdapter';

export default class EntryAbility extends UIAbility {
  private environmentId: number | null = null;

  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    captureSystemFontScale(this.context);
    const requested: Object | undefined = want.parameters === undefined ? undefined : want.parameters[UITEST_DATABASE_PARAM];
    startAppServices(this.context, databaseNameFor(typeof requested === 'string' ? requested as string : null));
    const applicationContext = this.context.getApplicationContext();
    this.environmentId = applicationContext.on('environment', {
      onConfigurationUpdated(config: Configuration): void {
        if (config.fontSizeScale !== undefined) updateFontScale(config.fontSizeScale);
      },
      onMemoryLevel(): void {}
    });
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err): void => {
      if (err.code) {
        hilog.error(0x0000, 'Nianji', 'loadContent failed: %{public}d', err.code);
        return;
      }
      // setColorMode 须在页面加载后调用。读不到设置时保持系统外观；数据库打不开由首页显示失败页。
      appServices()
        .then((services: AppServices): Promise<Settings> => services.settings.getSettings())
        .then((settings: Settings): void => {
          applyFontStyle(settings.fontStyle);
          applyFontScale(this.context, settings.fontScale);
          applyColorMode(this.context, settings.colorMode);
        })
        .catch((error: Error): void => {
          hilog.error(0x0000, 'Nianji', 'appearance not applied: %{public}s', error.message);
        });
    });
  }

  onForeground(): void {
    appSignals.foregrounds++;
    gripSideAdapter.foreground = true;
    gripSideAdapter.sync();
  }

  onBackground(): void {
    gripSideAdapter.foreground = false;
    gripSideAdapter.sync();
    appServices().then((services: AppServices): Promise<void> => services.refreshSystemExport())
      .catch((error: Error): void => {
        hilog.error(0x0000, 'Nianji', 'background backup failed: %{public}s', error.message);
      });
  }

  onDestroy(): void {
    gripSideAdapter.foreground = false;
    gripSideAdapter.sync();
    if (this.environmentId !== null) {
      this.context.getApplicationContext().off('environment', this.environmentId)
        .catch((error: Error): void => {
          hilog.error(0x0000, 'Nianji', 'environment cleanup failed: %{public}s', error.message);
        });
      this.environmentId = null;
    }
  }
}
