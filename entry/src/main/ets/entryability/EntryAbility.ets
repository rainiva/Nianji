import { AbilityConstant, Configuration, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import BuildProfile from 'BuildProfile';
import { databaseNameFor, UITEST_DATABASE_PARAM } from '../application/DatabaseSetup';
import type { Settings } from '../application/SettingsService';
import { appServices, appSignals, AppServices, startAppServices } from '../infrastructure/AppServices';
import { applyColorMode } from '../infrastructure/Appearance';
import { applyFontStyle } from '../infrastructure/FontSignal';
import { applyFontScale, captureSystemFontScale, updateFontScale } from '../infrastructure/FontScaleAdapter';
import { rpc } from '@kit.IPCKit';
import {
  WIDGET_RECORD_METHOD, WIDGET_UNDO_METHOD, widgetLaunch, widgetRecordRequest, widgetUndoRequest
} from '../presentation/WidgetView';

// 卡片 call 事件要求回一个 Parcelable；写入在后台异步进行，这里只回一个空应答。
class CardCallReply implements rpc.Parcelable {
  marshalling(messageSequence: rpc.MessageSequence): boolean {
    messageSequence.writeInt(0);
    return true;
  }

  unmarshalling(messageSequence: rpc.MessageSequence): boolean {
    messageSequence.readInt();
    return true;
  }
}

// 桌面卡片上点“记 N”：卡片在后台拉起本 Ability 调用此方法（卡片 call 事件），由应用按规范用例写入。
function takeCardRecord(data: rpc.MessageSequence): rpc.Parcelable {
  const raw = data.readString();
  const request = widgetRecordRequest(raw);
  // 参数串格式官方文档未写明，原样记一条日志，便于核对（只含日课编号与日期）。
  hilog.info(0x0000, 'Nianji', 'card record request: %{public}s -> %{public}s', raw, request === null ? 'ignored' : request.taskId);
  if (request !== null) {
    appServices().then((services: AppServices): Promise<void> => services.recordTargetFromCard(request.taskId, request.date))
      .catch((error: Error): void => {
        hilog.error(0x0000, 'Nianji', 'card record failed: %{public}s', error.message);
      });
  }
  return new CardCallReply();
}

// 桌面卡片上点“撤销”：同样经 call 事件，由应用核对刚记下的那一笔后删除。
function takeCardUndo(data: rpc.MessageSequence): rpc.Parcelable {
  const request = widgetUndoRequest(data.readString());
  hilog.info(0x0000, 'Nianji', 'card undo request: %{public}s', request === null ? 'ignored' : request.taskId);
  if (request !== null) {
    appServices().then((services: AppServices): Promise<void> => services.undoTargetFromCard(request.taskId, request.date))
      .catch((error: Error): void => {
        hilog.error(0x0000, 'Nianji', 'card undo failed: %{public}s', error.message);
      });
  }
  return new CardCallReply();
}

// 点桌面卡片时，卡片的参数以 JSON 字符串放在 want.parameters.params（卡片 router 事件）。
function takeWidgetLaunch(want: Want): void {
  const params: Object | undefined = want.parameters === undefined ? undefined : want.parameters['params'];
  const launch = widgetLaunch(typeof params === 'string' ? params as string : undefined);
  if (launch === null) return;
  appSignals.widgetTaskId = launch.taskId;
  appSignals.widgetLaunches++;
}

export default class EntryAbility extends UIAbility {
  private environmentId: number | null = null;

  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    captureSystemFontScale(this.context);
    const requested: Object | undefined = want.parameters === undefined ? undefined : want.parameters[UITEST_DATABASE_PARAM];
    startAppServices(this.context, databaseNameFor(typeof requested === 'string' ? requested as string : null, BuildProfile.DEBUG));
    takeWidgetLaunch(want);
    try {
      this.callee.on(WIDGET_RECORD_METHOD, takeCardRecord);
      this.callee.on(WIDGET_UNDO_METHOD, takeCardUndo);
    } catch (error) {
      hilog.error(0x0000, 'Nianji', 'card record handler not registered: %{public}s', error instanceof Error ? error.message : String(error));
    }
    const applicationContext = this.context.getApplicationContext();
    this.environmentId = applicationContext.on('environment', {
      onConfigurationUpdated(config: Configuration): void {
        if (config.fontSizeScale !== undefined) updateFontScale(config.fontSizeScale);
      },
      onMemoryLevel(): void {}
    });
  }

  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    takeWidgetLaunch(want);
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
    // 回到前台推一次：跨过日界后桌面卡片也随之换天。
    appServices().then((services: AppServices): Promise<void> =>
      services.widgets === null ? Promise.resolve() : services.widgets.pushNow())
      .catch((error: Error): void => {
        hilog.error(0x0000, 'Nianji', 'cards not refreshed: %{public}s', error.message);
      });
  }

  onBackground(): void {
    appServices().then((services: AppServices): Promise<void> => services.refreshSystemExport())
      .catch((error: Error): void => {
        hilog.error(0x0000, 'Nianji', 'background backup failed: %{public}s', error.message);
      });
  }

  onDestroy(): void {
    try {
      this.callee.off(WIDGET_RECORD_METHOD);
      this.callee.off(WIDGET_UNDO_METHOD);
    } catch (error) {
      hilog.error(0x0000, 'Nianji', 'card record handler not removed: %{public}s', error instanceof Error ? error.message : String(error));
    }
    if (this.environmentId !== null) {
      this.context.getApplicationContext().off('environment', this.environmentId)
        .catch((error: Error): void => {
          hilog.error(0x0000, 'Nianji', 'environment cleanup failed: %{public}s', error.message);
        });
      this.environmentId = null;
    }
  }
}
