// Single Source of Truth for architecture LOC / complexity ratchets.
// Shared by tests/architecture-ratchet.test.mjs (bidirectional enforcement)
// and scripts/pre-commit-fast-gate.mjs (<20-line LOC margin freeze gate).

export const LOC_MARGIN_FREEZE_LINES = 20;

export const DEFAULT_ETS_LIMITS = {
  maxLoc: 700,
  maxState: 22,
  maxBuilder: 10,
  maxBindings: 12,        // @Param/@Prop/@Link/public callback props (anti-prop-drilling)
  maxPublicMethods: 15,   // exported functions + public class methods in non-page modules
  maxRelativeImports: 18, // internal relative imports (anti-god-hub)
};

// Future Android Kotlin production sources start at zero exemptions under this cap.
export const DEFAULT_KT_LIMITS = {
  maxLoc: 700,
};

// Bidirectional ratchets for existing HarmonyOS files (must ONLY shrink; tightened on refactor).
export const LEGACY_ETS_RATCHETS = new Map([
  ['application/TaskRepository.ts', { maxPublicMethods: 32 }],
  ['application/TaskService.ts', { maxPublicMethods: 17 }],
  ['infrastructure/AppServices.ets', { maxRelativeImports: 31 }],
  ['pages/Index.ets', { maxRelativeImports: 29 }],
  ['pages/history/HistoryPage.ets', { maxLoc: 768, maxState: 24, maxRelativeImports: 25 }],
  ['pages/scripture/ScriptureEditPage.ets', { maxState: 23 }],
  ['pages/settings/SettingsPage.ets', { maxState: 23 }],
  ['pages/stats/LotusPondPage.ets', { maxRelativeImports: 19 }],
  ['pages/stats/ReviewPage.ets', { maxLoc: 841, maxRelativeImports: 20 }],
  ['pages/stats/StatsPage.ets', { maxRelativeImports: 21 }],
  ['pages/task/CountTaskFields.ets', { maxBindings: 18 }],
  ['pages/task/FixedTaskFields.ets', { maxBindings: 17 }],
  ['pages/task/SequenceTaskFields.ets', { maxBindings: 16 }],
  ['pages/task/TaskEditPage.ets', { maxLoc: 819, maxState: 24, maxRelativeImports: 32 }],
  ['pages/today/TaskRow.ets', { maxBuilder: 11 }],
  ['pages/today/TodayPage.ets', { maxLoc: 1112, maxState: 24, maxRelativeImports: 32 }],
  ['presentation/FreePanel.ts', { maxPublicMethods: 22 }],
  ['presentation/HistoryView.ts', { maxPublicMethods: 21 }],
  ['presentation/PondLayout.ts', { maxLoc: 807 }],
  ['presentation/RecordPanel.ts', { maxPublicMethods: 23 }],
  ['presentation/SequencePanel.ts', { maxPublicMethods: 16 }],
  ['presentation/SequenceSheetFlow.ts', { maxPublicMethods: 16 }],
  ['presentation/TaskEditForm.ts', { maxPublicMethods: 17 }],
  ['presentation/WidgetView.ts', { maxPublicMethods: 16 }],
]);

export const LEGACY_KT_RATCHETS = new Map([]);

export function getEtsLimits(fileRel, ratchets = LEGACY_ETS_RATCHETS) {
  return { ...DEFAULT_ETS_LIMITS, ...(ratchets.get(fileRel) ?? {}) };
}

export function getKtLimits(fileRel, ratchets = LEGACY_KT_RATCHETS) {
  return { ...DEFAULT_KT_LIMITS, ...(ratchets.get(fileRel) ?? {}) };
}

/**
 * Resolves the max LOC limit for a controlled source file relative to repo root,
 * or null if the path is not a controlled HarmonyOS/Android production file.
 */
export function resolveControlledLocLimit(
  repoRel,
  etsRatchets = LEGACY_ETS_RATCHETS,
  ktRatchets = LEGACY_KT_RATCHETS,
) {
  const norm = String(repoRel ?? '').replaceAll('\\', '/').replace(/^\.\//, '');
  if (norm.startsWith('entry/src/main/ets/') && /\.(?:ts|ets)$/.test(norm)) {
    const key = norm.slice('entry/src/main/ets/'.length);
    return getEtsLimits(key, etsRatchets).maxLoc;
  }
  if (/^android\/[^/]+\/src\/main\/.+\.kt$/.test(norm)) {
    const key = norm.slice('android/'.length);
    return getKtLimits(key, ktRatchets).maxLoc;
  }
  return null;
}
