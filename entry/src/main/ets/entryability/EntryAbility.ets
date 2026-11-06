import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { databaseNameFor, UITEST_DATABASE_PARAM } from '../application/DatabaseSetup';
import { appSignals, startAppServices } from '../infrastructure/AppServices';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    const requested: Object | undefined = want.parameters === undefined ? undefined : want.parameters[UITEST_DATABASE_PARAM];
    startAppServices(this.context, databaseNameFor(typeof requested === 'string' ? requested as string : null));
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err): void => {
      if (err.code) hilog.error(0x0000, 'Nianji', 'loadContent failed: %{public}d', err.code);
    });
  }

  onForeground(): void {
    appSignals.foregrounds++;
  }
}
