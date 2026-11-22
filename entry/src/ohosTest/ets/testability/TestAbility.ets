import { UIAbility } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { abilityDelegatorRegistry } from '@kit.TestKit';
import { Hypium } from '@ohos/hypium';
import databaseTests from '../test/Database.test';
import servicesTests from '../test/Services.test';
import lunarTests from '../test/Lunar.test';
import todayUiTests from '../test/TodayUi.test';
import historyUiTests from '../test/HistoryUi.test';
import statsUiTests from '../test/StatsUi.test';
import editUiTests from '../test/EditUi.test';
import settingsUiTests from '../test/SettingsUi.test';
import accessUiTests from '../test/AccessUi.test';
import shotsUiTests from '../test/ShotsUi.test';

export default class TestAbility extends UIAbility {
  onWindowStageCreate(stage: window.WindowStage): void {
    const delegator = abilityDelegatorRegistry.getAbilityDelegator();
    stage.loadContent('pages/TestHost', (error): void => {
      if (error.code) {
        delegator.finishTest('TEST_PAGE_LOAD_FAILED', -1, (): void => {});
        return;
      }
      Hypium.hypiumTest(delegator, abilityDelegatorRegistry.getArguments(), (): void => {
        databaseTests(this.context);
        servicesTests(this.context);
        lunarTests();
        todayUiTests(this.context);
        historyUiTests(this.context);
        statsUiTests(this.context);
        editUiTests(this.context);
        settingsUiTests(this.context);
        accessUiTests(this.context);
        shotsUiTests(this.context);
      });
    });
  }
}
