import { abilityDelegatorRegistry, TestRunner } from '@kit.TestKit';

/** TestKit 的 instrument runner 只启动测试模块的 Ability，测试在 Ability 内由 Hypium 执行。 */
export default class NianjiTestRunner implements TestRunner {
  onPrepare(): void {}

  async onRun(): Promise<void> {
    const delegator = abilityDelegatorRegistry.getAbilityDelegator();
    try {
      await delegator.startAbility({
        bundleName: abilityDelegatorRegistry.getArguments().bundleName,
        moduleName: 'entry_test',
        abilityName: 'TestAbility'
      });
    } catch {
      delegator.finishTest('TEST_ABILITY_START_FAILED', -1, (): void => {});
    }
  }
}
