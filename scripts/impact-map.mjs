// 数据表不执行扫描；路径均相对仓库根目录。用例包含正文及其准备辅助函数实际经过的页面。
export const SCREENS = {
  today: ['entry/src/main/ets/pages/today/TodayPage.ets', 'entry/src/main/ets/pages/today/TaskRow.ets', 'entry/src/main/ets/pages/today/LotusMark.ets', 'entry/src/main/ets/pages/today/CountCirclesView.ets'],
  'record-sheet': ['entry/src/main/ets/pages/today/RecordSheet.ets', 'entry/src/main/ets/pages/today/CountCirclesView.ets', 'entry/src/main/ets/pages/record/DaySheetHost.ets'],
  'free-sheet': ['entry/src/main/ets/pages/today/FreeSheet.ets', 'entry/src/main/ets/pages/record/DaySheetHost.ets'],
  'sequence-sheet': ['entry/src/main/ets/pages/today/SequenceSheet.ets', 'entry/src/main/ets/pages/record/ImpactPreview.ets', 'entry/src/main/ets/pages/record/DaySheetHost.ets'],
  history: ['entry/src/main/ets/pages/history/HistoryPage.ets', 'entry/src/main/ets/pages/history/HistoryRow.ets', 'entry/src/main/ets/pages/history/DateStrip.ets'],
  'stats-list': ['entry/src/main/ets/pages/stats/StatsPage.ets', 'entry/src/main/ets/pages/stats/PagodaMark.ets'],
  'stats-detail': ['entry/src/main/ets/pages/stats/StatsDetailPage.ets', 'entry/src/main/ets/pages/stats/StatsTaskPage.ets', 'entry/src/main/ets/pages/stats/StatsDetailParts.ets', 'entry/src/main/ets/pages/stats/GoalCircles.ets', 'entry/src/main/ets/pages/stats/PagodaCanvas.ets', 'entry/src/main/ets/pages/stats/PagodaMark.ets'],
  'stats-table': ['entry/src/main/ets/pages/stats/StatsTablePage.ets', 'entry/src/main/ets/pages/stats/StatsDetailPage.ets', 'entry/src/main/ets/pages/stats/StatsDetailParts.ets'],
  'stats-archived': ['entry/src/main/ets/pages/stats/StatsArchivedPage.ets', 'entry/src/main/ets/pages/stats/StatsDetailPage.ets', 'entry/src/main/ets/pages/stats/StatsDetailParts.ets', 'entry/src/main/ets/pages/stats/StatsTaskPage.ets', 'entry/src/main/ets/pages/stats/GoalCircles.ets', 'entry/src/main/ets/pages/stats/PagodaCanvas.ets', 'entry/src/main/ets/pages/stats/PagodaMark.ets'],
  'task-form': ['entry/src/main/ets/pages/task/TaskCreatePage.ets', 'entry/src/main/ets/pages/task/TaskEditPage.ets', 'entry/src/main/ets/pages/task/CountTaskFields.ets', 'entry/src/main/ets/pages/task/FixedTaskFields.ets', 'entry/src/main/ets/pages/task/SequenceTaskFields.ets'],
  'task-manage': ['entry/src/main/ets/pages/task/TaskManagePage.ets'],
  scripture: ['entry/src/main/ets/pages/scripture/ScriptureEditPage.ets', 'entry/src/main/ets/pages/scripture/ScripturePickPage.ets'],
  settings: ['entry/src/main/ets/pages/settings/SettingsPage.ets'],
  'settings-day-start': ['entry/src/main/ets/pages/settings/DayStartPage.ets'],
  'settings-font': ['entry/src/main/ets/pages/settings/FontPage.ets'],
  feedback: ['entry/src/main/ets/pages/settings/FeedbackPage.ets'],
  about: ['entry/src/main/ets/pages/settings/AboutPage.ets', 'entry/src/main/ets/pages/settings/LicensePage.ets'],
  backup: ['entry/src/main/ets/pages/settings/BackupFlow.ets', 'entry/src/main/ets/pages/settings/RestoreConfirmPage.ets'],
  tabs: ['entry/src/main/ets/pages/Index.ets'],
};

export const SHARED_PAGE_FILES = [
  'entry/src/main/ets/pages/Theme.ets', 'entry/src/main/ets/pages/Icon.ets',
  'entry/src/main/ets/pages/Motion.ets', 'entry/src/main/ets/pages/PressFeedback.ets',
  'entry/src/main/ets/pages/form/FormParts.ets',
];

export const SHOT_CASES = Object.fromEntries(Object.keys(SCREENS).map(screen =>
  [screen, `ShotsUi#${screen.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())}`]));

export const CASES = [
  ...Object.entries(SHOT_CASES).map(([screen, id]) => ({ id, screens: [screen], check: 'shot' })),
  { id: 'ArkDataVerification#prepareCreatesSchemaAndEnablesForeignKeys', screens: [], check: 'storage' },
  { id: 'ArkDataVerification#prepareIsRepeatableAndKeepsDatasetId', screens: [], check: 'storage' },
  { id: 'ArkDataVerification#dateCheckRejectsImpossibleDates', screens: [], check: 'storage' },
  { id: 'ArkDataVerification#compositeForeignKeyRejectsChapterOfAnotherScripture', screens: [], check: 'storage' },
  { id: 'ArkDataVerification#uniqueTaskDayIsEnforced', screens: [], check: 'storage' },
  { id: 'ArkDataVerification#updateReportsAffectedRowsAfterConsecutiveInserts', screens: [], check: 'storage' },
  { id: 'ArkDataVerification#foreignKeysAreEnforcedInsideTransactions', screens: [], check: 'storage' },
  { id: 'ArkDataVerification#failedTransactionRollsBackAndRethrowsOriginalError', screens: [], check: 'storage' },
  { id: 'ArkDataVerification#deletingParentWithChildrenIsRestricted', screens: [], check: 'storage' },
  { id: 'ServicesOnArkData#settingsPersistAcrossReopen', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/Clock.ts',
  ] },
  { id: 'ServicesOnArkData#versionOneDatabaseMigratesOnArkData', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts',
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#taskWithNewScriptureIsAtomicAndLocksTheScripture', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/DailyRecordRepository.ts',
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts',
    'entry/src/main/ets/application/ScriptureService.ts', 'entry/src/main/ets/application/ScriptureRepository.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#goalAndLifecycleChangesApply', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/DailyRecordRepository.ts',
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts',
    'entry/src/main/ets/application/ScriptureRepository.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#dailyRecordReplacesModesAndRefusesStaleVersions', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts', 'entry/src/main/ets/application/ScriptureRepository.ts',
    'entry/src/main/ets/application/DailyRecordService.ts', 'entry/src/main/ets/application/DailyRecordRepository.ts', 'entry/src/main/ets/application/RowVersion.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#freeChapterDayIsReplacedAndRefusesStaleVersions', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/ScriptureService.ts', 'entry/src/main/ets/application/ScriptureRepository.ts',
    'entry/src/main/ets/application/FreeChapterService.ts', 'entry/src/main/ets/application/FreeChapterRepository.ts', 'entry/src/main/ets/application/RowVersion.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#sequenceEditsArePreviewedThenConfirmed', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/ScriptureService.ts',
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts', 'entry/src/main/ets/application/ScriptureRepository.ts',
    'entry/src/main/ets/application/SequenceService.ts', 'entry/src/main/ets/application/DailyRecordRepository.ts', 'entry/src/main/ets/application/RowVersion.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#dayViewCombinesTasksRecordsAndFreeDays', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts', 'entry/src/main/ets/application/ScriptureService.ts', 'entry/src/main/ets/application/ScriptureRepository.ts',
    'entry/src/main/ets/application/DailyRecordService.ts', 'entry/src/main/ets/application/DailyRecordRepository.ts', 'entry/src/main/ets/application/FreeChapterService.ts', 'entry/src/main/ets/application/FreeChapterRepository.ts',
    'entry/src/main/ets/application/SequenceService.ts', 'entry/src/main/ets/application/DayQueryService.ts', 'entry/src/main/ets/application/RowVersion.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#statsOverviewCountsDaysTotalsAndChapterSources', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts', 'entry/src/main/ets/application/ScriptureService.ts', 'entry/src/main/ets/application/ScriptureRepository.ts',
    'entry/src/main/ets/application/DailyRecordService.ts', 'entry/src/main/ets/application/DailyRecordRepository.ts', 'entry/src/main/ets/application/FreeChapterService.ts', 'entry/src/main/ets/application/FreeChapterRepository.ts',
    'entry/src/main/ets/application/SequenceService.ts', 'entry/src/main/ets/application/StatsService.ts', 'entry/src/main/ets/application/RowVersion.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#backupFileRoundTripRestoresOverviewIntoFreshDatabase', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/BackupService.ts', 'entry/src/main/ets/application/BackupDataset.ts', 'entry/src/main/ets/application/BackupFormat.ts', 'entry/src/main/ets/application/BackupInspect.ts', 'entry/src/main/ets/application/BackupPorts.ts',
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts', 'entry/src/main/ets/application/ScriptureService.ts', 'entry/src/main/ets/application/ScriptureRepository.ts',
    'entry/src/main/ets/application/DailyRecordService.ts', 'entry/src/main/ets/application/DailyRecordRepository.ts', 'entry/src/main/ets/application/FreeChapterService.ts', 'entry/src/main/ets/application/FreeChapterRepository.ts',
    'entry/src/main/ets/application/SequenceService.ts', 'entry/src/main/ets/application/StatsService.ts', 'entry/src/main/ets/application/RowVersion.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#systemBackupPublishesAndRestoresIntoFreshDatabase', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/ScriptureService.ts', 'entry/src/main/ets/application/FreeChapterRepository.ts',
    'entry/src/main/ets/application/SystemBackup.ts', 'entry/src/main/ets/application/BackupService.ts', 'entry/src/main/ets/application/BackupDataset.ts', 'entry/src/main/ets/application/BackupFormat.ts', 'entry/src/main/ets/application/BackupInspect.ts', 'entry/src/main/ets/application/BackupPorts.ts', 'entry/src/main/ets/application/BackupTime.ts',
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts', 'entry/src/main/ets/application/ScriptureRepository.ts',
    'entry/src/main/ets/application/DailyRecordService.ts', 'entry/src/main/ets/application/DailyRecordRepository.ts', 'entry/src/main/ets/application/SequenceService.ts', 'entry/src/main/ets/application/StatsService.ts', 'entry/src/main/ets/application/RowVersion.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#backupInspectRejectsOneChangedByteWithoutChangingAnyDatabaseRow', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/BackupService.ts', 'entry/src/main/ets/application/BackupDataset.ts', 'entry/src/main/ets/application/BackupFormat.ts', 'entry/src/main/ets/application/BackupInspect.ts', 'entry/src/main/ets/application/BackupPorts.ts',
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts', 'entry/src/main/ets/application/ScriptureRepository.ts',
    'entry/src/main/ets/application/DailyRecordService.ts', 'entry/src/main/ets/application/DailyRecordRepository.ts', 'entry/src/main/ets/application/RowVersion.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'ServicesOnArkData#callsMadeTogetherAllSucceedThroughTheQueue', screens: [], check: 'storage', services: [
    'entry/src/main/ets/application/FreeChapterRepository.ts',
    'entry/src/main/ets/application/SettingsService.ts', 'entry/src/main/ets/application/TaskService.ts', 'entry/src/main/ets/application/TaskRepository.ts', 'entry/src/main/ets/application/ScriptureRepository.ts',
    'entry/src/main/ets/application/DailyRecordService.ts', 'entry/src/main/ets/application/DailyRecordRepository.ts', 'entry/src/main/ets/application/DayQueryService.ts', 'entry/src/main/ets/application/StatsService.ts', 'entry/src/main/ets/application/RowVersion.ts', 'entry/src/main/ets/application/Clock.ts', 'entry/src/main/ets/application/Ids.ts',
  ] },
  { id: 'TodayUi#quantityTaskIsCreatedRecordedChangedAndCleared', screens: ['today', 'task-form', 'record-sheet'], check: 'functional' },
  { id: 'TodayUi#subtaskTaskRecordsOnePartThenEveryPartByItsGoal', screens: ['today', 'task-form', 'record-sheet'], check: 'functional' },
  { id: 'TodayUi#sequentialTaskIsCreatedFromANewScriptureAndRecorded', screens: ['today', 'task-form', 'scripture', 'sequence-sheet'], check: 'functional' },
  { id: 'TodayUi#fixedChapterTaskDefaultsToItsChapterAndRecordsTheGoal', screens: ['today', 'task-form', 'scripture'], check: 'functional' },
  { id: 'HistoryUi#recordDotsDistinguishAdjacentDaysInWeekAndMonth', screens: ['today', 'history', 'task-form', 'scripture', 'free-sheet', 'tabs'], check: 'functional' },
  { id: 'HistoryUi#monthStaysOpenAfterPickingADayAndFoldsOnSwipeUp', screens: ['today', 'history', 'tabs'], check: 'functional' },
  { id: 'HistoryUi#freeChaptersAreSavedFromTodayAndClearedFromHistory', screens: ['today', 'history', 'task-form', 'scripture', 'free-sheet', 'tabs'], check: 'functional' },
  { id: 'HistoryUi#editingAnOldSequentialDayAsksToReaffirmAndCanSwitchToFree', screens: ['today', 'history', 'task-form', 'scripture', 'sequence-sheet', 'free-sheet', 'tabs'], check: 'functional' },
  { id: 'HistoryUi#confirmingTheImpactRewritesLaterStarts', screens: ['today', 'history', 'task-form', 'scripture', 'sequence-sheet', 'tabs'], check: 'functional' },
  { id: 'StatsUi#statsShowsTotalsAndLongGoal', screens: ['today', 'task-form', 'record-sheet', 'stats-list', 'stats-detail', 'tabs'], check: 'functional' },
  { id: 'StatsUi#statsShowsSequentialRoundAndChapterTable', screens: ['today', 'task-form', 'scripture', 'sequence-sheet', 'stats-list', 'stats-detail', 'tabs'], check: 'functional' },
  { id: 'StatsUi#fixedOnlyScriptureOpensItsChapterTableFromTheList', screens: ['today', 'task-form', 'scripture', 'record-sheet', 'stats-list', 'stats-table', 'tabs'], check: 'functional' },
  { id: 'StatsUi#newGoalRefreshesDetailAndListOnReturn', screens: ['today', 'task-form', 'record-sheet', 'stats-list', 'stats-detail', 'tabs'], check: 'functional' },
  // 拖动用例读取共享库第二行：正文明确允许数量或顺序面板，因此两者均登记。
  { id: 'EditUi#rowPickedUpAndReleasedInPlaceStaysTappable', screens: ['today', 'task-form', 'record-sheet'], check: 'functional' },
  { id: 'EditUi#dragTodayPersistsOrderAndKeepsRowIdentity', screens: ['today', 'task-form', 'record-sheet', 'sequence-sheet', 'settings', 'task-manage'], check: 'functional' },
  { id: 'EditUi#editRenamesAndChangesGoalFromTomorrow', screens: ['today', 'task-form'], check: 'functional' },
  { id: 'EditUi#archiveShowsInStatsAndUnarchiveRestoresToday', screens: ['today', 'task-form', 'history', 'stats-list', 'stats-archived', 'tabs', 'settings', 'task-manage'], check: 'functional' },
  { id: 'EditUi#pendingConfirmFoldsWhenAnotherEditStarts', screens: ['today', 'task-form'], check: 'functional' },
  { id: 'EditUi#deleteUnrecordedOrArchivedTasks', screens: ['today', 'task-form', 'record-sheet', 'settings', 'task-manage'], check: 'functional' },
  { id: 'EditUi#startDateEarlierAllowsBackfill', screens: ['today', 'task-form', 'history', 'tabs', 'record-sheet'], check: 'functional' },
  { id: 'SettingsUi#settingsIsOnlyReachedFromTodayTab', screens: ['today', 'settings', 'history', 'stats-list', 'tabs'], check: 'functional' },
  { id: 'SettingsUi#darkModeIsLockedWhileFollowingSystem', screens: ['today', 'settings'], check: 'functional' },
  { id: 'SettingsUi#dayStartIsSavedFromItsPage', screens: ['today', 'settings', 'settings-day-start'], check: 'functional' },
  { id: 'SettingsUi#fontStyleAndSliderSizeAreSavedFromTheirPage', screens: ['today', 'settings', 'settings-font'], check: 'functional' },
  { id: 'SettingsUi#scripturesWithoutTaskUseCanBeDeleted', screens: ['today', 'settings', 'scripture', 'task-form'], check: 'functional' },
  { id: 'SettingsUi#scriptureDeleteConfirmFoldsWhenEditingStarts', screens: ['today', 'settings', 'scripture'], check: 'functional' },
  { id: 'SettingsUi#newScriptureIsFilledFromTheBuiltinList', screens: ['today', 'settings', 'scripture'], check: 'functional' },
  { id: 'SettingsUi#feedbackFormChecksTextAndAsksBeforeLeaving', screens: ['today', 'settings', 'feedback'], check: 'functional' },
  { id: 'SettingsUi#feedbackSuccessShowsThanksAfterClearing', screens: ['today', 'settings', 'feedback'], check: 'functional' },
  { id: 'SettingsUi#aboutShowsVersionAndLicense', screens: ['today', 'settings', 'about'], check: 'functional' },
  { id: 'AccessUi#largeTextKeepsActionsReachable', screens: ['today', 'history', 'task-form', 'scripture', 'record-sheet', 'sequence-sheet', 'free-sheet', 'settings', 'tabs'], check: 'layout' },
  { id: 'AccessUi#largeTextKeepsListAndChromeBounds', screens: ['today', 'history', 'task-form', 'record-sheet', 'stats-list', 'stats-detail', 'tabs'], check: 'layout' },
  { id: 'AccessUi#gripSwitchShowsWhenSupported', screens: ['today', 'settings'], check: 'layout' },
];

export const INFRA = {
  'entry/src/main/ets/infrastructure/FontSignal.ets': ['AccessUi', 'SettingsUi#fontStyleAndSliderSizeAreSavedFromTheirPage'],
  'entry/src/main/ets/infrastructure/TextScaleSignal.ets': ['AccessUi', 'SettingsUi#fontStyleAndSliderSizeAreSavedFromTheirPage'],
  'entry/src/main/ets/infrastructure/FontScaleAdapter.ets': ['AccessUi', 'SettingsUi#fontStyleAndSliderSizeAreSavedFromTheirPage'],
  'entry/src/main/ets/infrastructure/GripSideAdapter.ets': ['AccessUi#gripSwitchShowsWhenSupported'],
  'entry/src/main/ets/infrastructure/Appearance.ets': ['SettingsUi#darkModeIsLockedWhileFollowingSystem'],
  // Feedback.ets 实为振动与减少动效适配，并非联网反馈表单；选择实际保存路径。
  'entry/src/main/ets/infrastructure/Feedback.ets': ['TodayUi#quantityTaskIsCreatedRecordedChangedAndCleared', 'TodayUi#subtaskTaskRecordsOnePartThenEveryPartByItsGoal', 'TodayUi#sequentialTaskIsCreatedFromANewScriptureAndRecorded', 'HistoryUi#freeChaptersAreSavedFromTodayAndClearedFromHistory'],
  'entry/src/main/ets/infrastructure/ShotCompressor.ets': ['SettingsUi#feedbackFormChecksTextAndAsksBeforeLeaving'],
  'entry/src/main/ets/infrastructure/FeedbackSender.ets': ['SettingsUi#feedbackFormChecksTextAndAsksBeforeLeaving',
    'SettingsUi#feedbackSuccessShowsThanksAfterClearing'],
  'entry/src/main/ets/infrastructure/FileBackupStore.ets': ['ServicesOnArkData#backupFileRoundTripRestoresOverviewIntoFreshDatabase', 'ServicesOnArkData#systemBackupPublishesAndRestoresIntoFreshDatabase', 'ServicesOnArkData#backupInspectRejectsOneChangedByteWithoutChangingAnyDatabaseRow'],
  'entry/src/main/ets/infrastructure/DeviceDigest.ets': ['ServicesOnArkData#backupFileRoundTripRestoresOverviewIntoFreshDatabase', 'ServicesOnArkData#systemBackupPublishesAndRestoresIntoFreshDatabase', 'ServicesOnArkData#backupInspectRejectsOneChangedByteWithoutChangingAnyDatabaseRow'],
  'entry/src/main/ets/infrastructure/SystemBackupDir.ets': ['ServicesOnArkData#systemBackupPublishesAndRestoresIntoFreshDatabase'],
  // 此例模拟扩展交付文件，不执行扩展生命周期；真正系统备份验收仍需人工执行。
  'entry/src/main/ets/backupextability/EntryBackupAbility.ets': ['ServicesOnArkData#systemBackupPublishesAndRestoresIntoFreshDatabase'],
};

export const LAYOUT_MODULES = ['entry/src/main/ets/presentation/TextScale.ts'];
export const LAYOUT_PREDICATES = ['stackedAt'];
export const LAYOUT_ATTRIBUTES = ['maxFontScale', 'minFontScale', 'heightAdaptivePolicy'];
export const STYLE_ATTRIBUTES = ['fontSize', 'fontColor', 'fontWeight', 'fontFamily', 'lineHeight', 'letterSpacing', 'padding', 'margin', 'width', 'height', 'constraintSize', 'borderRadius', 'border', 'backgroundColor', 'opacity', 'shadow', 'maxLines', 'minFontSize', 'maxFontSize', 'textAlign', 'layoutWeight', 'flexShrink', 'flexGrow', 'alignItems', 'justifyContent', 'labelStyle', 'barHeight', 'textOverflow', 'borderColor', 'borderWidth', 'foregroundColor', 'aspectRatio', 'align', 'alignSelf', 'stateEffect',
  // 图形绘制与纯视觉属性：测试无法按它们查找或点击
  'fill', 'fillOpacity', 'stroke', 'strokeWidth', 'strokeOpacity', 'strokeLineJoin', 'strokeLineCap', 'strokeDashArray', 'commands', 'viewPort',
  'fadingEdge', 'scrollBar', 'barBackgroundColor', 'placeholderFont', 'selectedColor'];
export const NEAR_FULL_RATIO = 0.7;

// 有序正则字符串；没有兜底规则，新增种类必须登记。底座列表严格限制全量设备触发范围。
export const RULES = [
  { pattern: '^\\.claude/settings\\.json$', category: 'hook-config' },
  { pattern: '^(_archive|\\.claude|\\.idea|\\.impeccable|\\.taste-skill)/', category: 'ignore' },
  { pattern: '^docs/|\\.md$', category: 'docs' },
  { pattern: '^entry/src/main/ets/(domain/Schema\\.ts|application/(DatabaseSetup|SqlPort|SerialDatabase)\\.ts|infrastructure/(RdbDatabase|AppServices|SystemClock|UuidGenerator)\\.ets|entryability/EntryAbility\\.ets)$', category: 'full' },
  { pattern: '^entry/src/main/(module\\.json5|resources/base/profile/.+)$|^entry/(build-profile|oh-package)\\.json5$|^build-profile(?:\\.[^/]+)?\\.json5$|^oh-package[^/]*\\.json5$|^(?:entry/)?hvigorfile\\.ts$|^hvigor/|^AppScope/app\\.json5$', category: 'full' },
  { pattern: '^entry/src/ohosTest/ets/testability/TestAbility\\.ets$', category: 'device-registration' },
  { pattern: '^entry/src/ohosTest/(?:ets/(?:testrunner|testability|pages)/|module\\.json5$|resources/)', category: 'full' },
  { pattern: '^entry/src/main/ets/pages/(?:Theme|Icon|Motion|PressFeedback|form/FormParts)\\.ets$', category: 'shared-page' },
  { pattern: '^entry/src/main/ets/pages/.+\\.ets$', category: 'page' },
  { pattern: '^entry/src/main/ets/(?:infrastructure|backupextability)/.+\\.ets$', category: 'infra' },
  { pattern: '^entry/src/main/ets/application/[^/]+\\.ts$', category: 'application' },
  { pattern: '^entry/src/main/ets/domain/[^/]+\\.ts$', category: 'domain' },
  { pattern: '^entry/src/main/ets/presentation/[^/]+\\.ts$', category: 'presentation' },
  { pattern: '^(?:entry/src/main|AppScope)/resources/', category: 'resource' },
  { pattern: '^entry/src/ohosTest/ets/test/[^/]+\\.test\\.ets$', category: 'device-suite' },
  { pattern: '^entry/src/ohosTest/ets/test/(?:UiHelpers\\.ets|Seed\\.ets|HistoryDates\\.ts|SchemaV1\\.ts)$', category: 'device-helper' },
  { pattern: '^tests/(?:[^/]+\\.test\\.mjs|register-ets\\.mjs|(?:support|fixtures)/.+)$', category: 'node-test' },
  { pattern: '^scripts/(?:hooks/)?[^/]+\\.(?:mjs|ps1)$|^\\.githooks/', category: 'script' },
  // 品牌源稿只有 gen_logo.py 的缝宽由 presentation-lotus 核对；Lotus.ts 输出走它的导入图，字库清单走 font-coverage。
  { pattern: '^品牌/', category: 'brand' },
  // 反馈服务端（ADR-031）：按导入图挑选电脑端测试；package.json 只在部署时用。
  { pattern: '^server/feedback/[^/]+\\.(?:mjs|json)$', category: 'server' },
  { pattern: '^\\.(?:gitattributes|gitignore)$', category: 'config' },
];

export const NODE_TEXT_SCANS = {
  'tests/agent-guard.test.mjs': ['scripts/hooks/agent-guard.mjs'],
  'tests/affected.test.mjs': ['entry/**', 'scripts/**', 'tests/**', 'AppScope/**', 'hvigor/**', '*.json5', 'hvigorfile.ts', '.githooks/**', '.gitattributes', '.gitignore'],
  'tests/impact-classify.test.mjs': ['entry/**'],
  'tests/layering.test.mjs': ['entry/src/main/ets/**'],
  'tests/font-coverage.test.mjs': ['entry/src/main/ets/pages/**', 'entry/src/main/ets/presentation/**', 'entry/src/main/resources/rawfile/fonts/**', '品牌/字体子集.txt'],
  'tests/feedback-boundary.test.mjs': ['entry/src/main/ets/**', 'entry/src/main/module.json5'],
  'tests/stale-haps.test.mjs': ['scripts/device-test.ps1'],
  'tests/device-test-guards.test.mjs': ['entry/src/ohosTest/ets/**', 'scripts/device-test.ps1', 'entry/src/main/ets/pages/history/HistoryPage.ets'],
  'tests/docs-maintenance.test.mjs': ['*.md', 'docs/**'],
  'tests/scrollbars.test.mjs': ['entry/src/main/ets/pages/**'],
  'tests/large-font-rules.test.mjs': ['entry/src/main/ets/pages/**', 'entry/src/main/ets/presentation/**'],
  'tests/save-bar-spacing.test.mjs': ['entry/src/main/ets/pages/**'],
  'tests/presentation-lotus.test.mjs': ['品牌/gen_logo.py', 'entry/src/main/ets/pages/**'],
  'tests/page-builders.test.mjs': ['entry/src/main/ets/pages/**'],
  'tests/design-colors.test.mjs': ['docs/design/design.css', 'entry/src/main/resources/*/element/color.json', 'entry/src/main/ets/pages/**'],
  'tests/motion.test.mjs': ['entry/src/main/ets/pages/Motion.ets', 'entry/src/main/ets/pages/Icon.ets', 'entry/src/main/ets/pages/Theme.ets',
    'entry/src/main/ets/pages/history/HistoryPage.ets', 'entry/src/main/ets/pages/history/DateStrip.ets',
    'entry/src/main/ets/pages/task/CountTaskFields.ets', 'entry/src/main/ets/pages/task/SequenceTaskFields.ets', 'entry/src/main/ets/pages/task/TaskEditPage.ets',
    'entry/src/main/ets/pages/scripture/ScripturePickPage.ets', 'entry/src/main/ets/pages/scripture/ScriptureEditPage.ets', 'entry/src/main/ets/pages/settings/SettingsPage.ets',
    'entry/src/main/ets/pages/task/TaskCreatePage.ets', 'entry/src/main/ets/pages/task/TaskManagePage.ets', 'entry/src/main/ets/pages/today/RecordSheet.ets',
    'entry/src/main/ets/pages/today/FreeSheet.ets', 'entry/src/main/ets/pages/today/TodayPage.ets', 'entry/src/main/ets/pages/settings/FontPage.ets',
    'entry/src/main/ets/pages/settings/DayStartPage.ets', 'entry/src/main/ets/pages/form/FormParts.ets'],
  'tests/pagoda-shape.test.mjs': ['entry/src/main/ets/pages/stats/PagodaMark.ets', 'entry/src/main/ets/pages/stats/PagodaCanvas.ets'],
  'tests/icon-commands.test.mjs': ['entry/src/main/ets/pages/Icon.ets', 'entry/src/main/ets/pages/today/LotusMark.ets'],
  'tests/font-scale-adapter.test.mjs': ['entry/src/main/ets/infrastructure/FontScaleAdapter.ets'],
  'tests/font-page.test.mjs': ['entry/src/main/ets/pages/settings/FontPage.ets', 'entry/src/main/ets/pages/settings/SettingsPage.ets', 'entry/src/main/ets/pages/Index.ets'],
  'tests/free-sheet-ui.test.mjs': ['entry/src/main/ets/pages/today/FreeSheet.ets', 'entry/src/main/ets/pages/today/TodayPage.ets'],
  'tests/presentation-history.test.mjs': ['entry/src/main/ets/pages/history/HistoryPage.ets', 'entry/src/main/ets/pages/history/DateStrip.ets'],
  'tests/presentation-free-panel.test.mjs': ['entry/src/main/ets/pages/today/TodayPage.ets', 'entry/src/main/ets/pages/today/FreeSheet.ets', 'entry/src/main/ets/pages/form/FormParts.ets'],
  'tests/infrastructure-grip-animation.test.mjs': ['entry/src/main/ets/infrastructure/GripSideAdapter.ets'],
  'tests/sequence-sheet.test.mjs': ['entry/src/main/ets/pages/today/SequenceSheet.ets', 'entry/src/main/ets/pages/record/ImpactPreview.ets'],
  'tests/presentation-sequence-panel.test.mjs': ['entry/src/main/ets/pages/today/SequenceSheet.ets', 'entry/src/main/ets/presentation/SequencePanel.ts'],
  'tests/task-manage-drag.test.mjs': ['entry/src/main/ets/pages/task/TaskManagePage.ets'],
  'tests/hold-delete.test.mjs': ['entry/src/main/ets/pages/form/FormParts.ets', 'entry/src/main/ets/pages/task/TaskEditPage.ets', 'entry/src/main/ets/pages/scripture/ScriptureEditPage.ets', 'entry/src/main/ets/pages/today/RecordSheet.ets', 'entry/src/main/ets/pages/today/FreeSheet.ets', 'entry/src/main/ets/pages/today/SequenceSheet.ets'],
  'tests/today-swipe-layout.test.mjs': ['entry/src/main/ets/pages/today/TodayPage.ets'],
  'tests/daily-rules.test.mjs': ['tests/fixtures/engine-vectors.json'],
  'tests/sequential.test.mjs': ['tests/fixtures/engine-vectors.json'],
};
