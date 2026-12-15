import test from 'node:test';
import assert from 'node:assert/strict';
import { exploreBfs, exploreBfsAsync } from './helpers/bfs-model-check.mjs';
import { SheetSessions } from '../entry/src/main/ets/presentation/SheetSessions.ts';
import { LatestRead } from '../entry/src/main/ets/presentation/LatestRead.ts';
import { SequenceSheetFlow } from '../entry/src/main/ets/presentation/SequenceSheetFlow.ts';
import { RuleViolation } from '../entry/src/main/ets/domain/DailyRecord.ts';

function makeRequest(id, kind = 'TASK') {
  return { id, kind, date: '2026-12-15', task: null, scriptureId: null, dayScriptureIds: [] };
}

test('BFS Protocol 1: SheetSessions preserves single active session, ignores stale callbacks and prioritizes pending open over create', () => {
  // Replay action history against a fresh real SheetSessions instance at every explored state.
  const replay = trace => {
    const sessions = new SheetSessions();
    let cleanupCount = 0;
    let lastOpened = null;
    let lastDecision = null;
    let alive = true;
    let createSession = null;
    let maxSerialSeen = 0;
    const staleViolations = [];

    for (const op of trace) {
      if (op === 'openA') {
        const before = sessions.current;
        const allocated = sessions.open(makeRequest(1, 'TASK'));
        if (before !== null && allocated !== null) staleViolations.push('allocated while active');
        if (allocated !== null) {
          if (allocated <= maxSerialSeen) staleViolations.push('non-monotonic serial');
          maxSerialSeen = allocated;
          lastOpened = allocated;
        }
      } else if (op === 'openB') {
        const allocated = sessions.open(makeRequest(2, 'FREE'));
        if (allocated !== null) {
          if (allocated <= maxSerialSeen) staleViolations.push('non-monotonic serial');
          maxSerialSeen = allocated;
          lastOpened = allocated;
        }
      } else if (op === 'markCreate') {
        if (sessions.current !== null) createSession = sessions.current;
      } else if (op === 'closeCurrent') {
        if (sessions.current !== null) sessions.close(sessions.current);
      } else if (op === 'closeStale') {
        const staleId = Math.max(0, (sessions.current ?? 1) - 1);
        const beforeShown = sessions.shown;
        const ok = sessions.close(staleId);
        if (ok || sessions.shown !== beforeShown) staleViolations.push('stale close mutated active sheet');
      } else if (op === 'disappearStale') {
        const staleId = Math.max(0, (sessions.current ?? 1) - 1);
        const beforeCleanups = cleanupCount;
        const next = sessions.disappear(staleId, () => { cleanupCount += 1; });
        if (next !== null || cleanupCount !== beforeCleanups) staleViolations.push('stale disappear triggered cleanup');
      } else if (op === 'finishCloseCurrent') {
        if (sessions.current !== null) {
          const id = sessions.current;
          const hadPending = sessions.pending !== null;
          const beforeCleanups = cleanupCount;
          let cleanedBeforeDecision = false;
          const decision = sessions.finishClose(id, alive, createSession, makeRequest(99, 'FREE'), () => {
            cleanupCount += 1;
            cleanedBeforeDecision = sessions.current === id;
          });
          if (alive) {
            if (!cleanedBeforeDecision || cleanupCount !== beforeCleanups + 1) staleViolations.push('cleanup order broken');
            if (hadPending && decision?.create !== null) staleViolations.push('create ran despite pending open');
          } else if (decision !== null || cleanupCount !== beforeCleanups) {
            staleViolations.push('dead host executed finishClose');
          }
          lastDecision = decision;
          createSession = null;
        }
      } else if (op === 'hostDie') {
        alive = false;
      }
    }

    return {
      current: sessions.current,
      shown: sessions.shown,
      pendingId: sessions.pending?.id ?? null,
      alive,
      hasCreate: createSession !== null && createSession === sessions.current,
      hasLastOpen: lastDecision?.open !== null && lastDecision !== null,
      staleViolations,
      lastOpened,
    };
  };

  const result = exploreBfs({
    initialState: { trace: [], view: replay([]) },
    stateKey: s => `${s.view.current !== null ? 'A' : 'N'}|${s.view.shown ? 1 : 0}|${s.view.pendingId ?? '-'}|${s.view.alive ? 1 : 0}|${s.view.hasCreate ? 1 : 0}`,
    actions: [
      'openA', 'openB', 'markCreate', 'closeCurrent', 'closeStale', 'disappearStale', 'finishCloseCurrent', 'hostDie',
    ].map(name => ({
      name,
      guard: s => s.trace.length < 7,
      step: s => {
        const trace = [...s.trace, name];
        return { trace, view: replay(trace) };
      },
    })),
    invariants: [
      { name: 'zero stale or ordering violations', check: s => s.view.staleViolations.length === 0 },
      { name: 'shown implies active session', check: s => !s.view.shown || s.view.current !== null },
      { name: 'pending request never exists without active session', check: s => s.view.pendingId === null || s.view.current !== null },
    ],
    maxStates: 2000,
    maxDepth: 7,
  });

  assert.ok(result.statesExplored >= 15, `expected rich state exploration, got ${result.statesExplored}`);
});

test('BFS Protocol 2: LatestRead drops all out-of-order stale results and stale errors across arbitrary interleavings', async () => {
  // Model 3 concurrent requests settling in every possible resolve/reject permutation.
  const evaluateInterleaving = async ops => {
    const reader = new LatestRead();
    const deferred = [];
    const settled = [];

    for (const op of ops) {
      if (op === 'start') {
        const idx = deferred.length;
        let resolveFn;
        let rejectFn;
        const gate = new Promise((res, rej) => { resolveFn = res; rejectFn = rej; });
        const p = reader.read(async () => gate).then(
          val => ({ ok: true, val }),
          err => ({ ok: false, err: err instanceof Error ? err.message : String(err) }),
        );
        deferred.push({ idx, resolveFn, rejectFn, p, done: false });
      } else {
        const [kind, rawIdx] = op.split(':');
        const item = deferred[Number(rawIdx)];
        if (!item || item.done) continue;
        item.done = true;
        if (kind === 'res') item.resolveFn(`v${item.idx}`);
        else item.rejectFn(new Error(`e${item.idx}`));
        const outcome = await item.p;
        settled.push({ idx: item.idx, latestAtStart: deferred.length - 1, ...outcome });
      }
    }
    return { started: deferred.length, doneMask: deferred.map(d => (d.done ? 1 : 0)).join(''), settled };
  };

  const actions = [
    { name: 'start', guard: s => s.started < 3, step: async s => { const ops = [...s.ops, 'start']; return { ops, ...(await evaluateInterleaving(ops)) }; } },
    ...[0, 1, 2].flatMap(i => [
      {
        name: `res:${i}`,
        guard: s => i < s.started && s.doneMask[i] === '0',
        step: async s => { const ops = [...s.ops, `res:${i}`]; return { ops, ...(await evaluateInterleaving(ops)) }; },
      },
      {
        name: `rej:${i}`,
        guard: s => i < s.started && s.doneMask[i] === '0',
        step: async s => { const ops = [...s.ops, `rej:${i}`]; return { ops, ...(await evaluateInterleaving(ops)) }; },
      },
    ]),
  ];

  const result = await exploreBfsAsync({
    initialState: { ops: [], started: 0, doneMask: '', settled: [] },
    stateKey: s => `${s.started}|${s.doneMask}|${s.settled.map(x => `${x.idx}:${x.ok ? x.val : x.err}`).join(',')}`,
    actions,
    invariants: [
      {
        name: 'stale requests never yield non-null value or throw error',
        check: s => s.settled.every(x => (x.idx < x.latestAtStart ? (x.ok && x.val === null) : true)),
      },
      {
        name: 'latest request preserves its exact result or error',
        check: s => s.settled.every(x => (x.idx === x.latestAtStart ? (x.ok ? x.val === `v${x.idx}` : x.err === `e${x.idx}`) : true)),
      },
    ],
    maxStates: 600,
    maxDepth: 6,
  });

  assert.ok(result.statesExplored >= 40, `expected >= 40 interleavings, got ${result.statesExplored}`);
});

test('BFS Protocol 3: BackupService pending-snapshot crash recovery never loses original user dataset', () => {
  // Abstract crash-recovery model matching BackupService.restoreOne + settlePendingSnapshot:
  // db holds dataset id ('A' original | 'B' incoming), pending holds staged pre-restore snapshot,
  // beforeRestore holds promoted safety backup.
  const initialState = {
    db: 'A',
    pending: null,        // null | 'A' | 'B' | 'CORRUPT'
    beforeRestore: null,  // null | 'A' | 'B'
    phase: 'IDLE',        // 'IDLE' | 'STAGED_PRE_COMMIT' | 'COMMITTED_PRE_PROMOTE' | 'ROLLBACK_UNCERTAIN'
  };

  const result = exploreBfs({
    initialState,
    stateKey: s => `${s.db}|${s.pending ?? '-'}|${s.beforeRestore ?? '-'}|${s.phase}`,
    actions: [
      {
        name: 'stageRestoreB',
        guard: s => s.phase === 'IDLE' && s.pending === null && s.db === 'A',
        step: s => ({ ...s, pending: s.db, phase: 'STAGED_PRE_COMMIT' }),
      },
      {
        name: 'commitRestoreB',
        guard: s => s.phase === 'STAGED_PRE_COMMIT',
        step: s => ({ ...s, db: 'B', phase: 'COMMITTED_PRE_PROMOTE' }),
      },
      {
        name: 'rollbackRestoreB',
        guard: s => s.phase === 'STAGED_PRE_COMMIT',
        step: s => ({ ...s, pending: null, phase: 'IDLE' }),
      },
      {
        name: 'rollbackUncertain',
        guard: s => s.phase === 'STAGED_PRE_COMMIT',
        step: s => ({ ...s, beforeRestore: s.pending, pending: null, phase: 'IDLE' }),
      },
      {
        name: 'promotePending',
        guard: s => s.phase === 'COMMITTED_PRE_PROMOTE',
        step: s => ({ ...s, beforeRestore: s.pending, pending: null, phase: 'IDLE' }),
      },
      {
        name: 'crashBeforeCommit',
        guard: s => s.phase === 'STAGED_PRE_COMMIT',
        step: s => ({ ...s, phase: 'IDLE' }),
      },
      {
        name: 'corruptUncommittedPending',
        guard: s => s.phase === 'IDLE' && s.pending !== null && s.db === 'A' && s.pending !== 'CORRUPT',
        step: s => ({ ...s, pending: 'CORRUPT' }),
      },
      {
        name: 'crashBeforePromote',
        guard: s => s.phase === 'COMMITTED_PRE_PROMOTE',
        step: s => ({ ...s, phase: 'IDLE' }),
      },
      {
        name: 'startupSettle',
        guard: s => s.phase === 'IDLE' && s.pending !== null,
        step: s => {
          if (s.pending === 'CORRUPT') return { ...s, pending: null };
          if (s.pending === s.db) return { ...s, pending: null };
          return { ...s, beforeRestore: s.pending, pending: null };
        },
      },
      {
        name: 'revertToBeforeRestore',
        guard: s => s.phase === 'IDLE' && s.pending === null && s.beforeRestore !== null,
        step: s => ({ ...s, db: s.beforeRestore, beforeRestore: s.db }),
      },
    ],
    invariants: [
      {
        name: 'original dataset A is always preserved in db, pending, or beforeRestore',
        check: s => s.db === 'A' || s.pending === 'A' || s.beforeRestore === 'A',
      },
      {
        name: 'when db switched to B and settled (pending null), beforeRestore must hold A',
        check: s => !(s.db === 'B' && s.pending === null) || s.beforeRestore === 'A',
      },
    ],
    maxStates: 200,
    maxDepth: 12,
  });

  assert.ok(result.statesExplored >= 8);
});

test('BFS Protocol 4: SequenceSheetFlow handles in-flight async interleavings without stale commits or post-dispose UI writes', async () => {
  const sampleTask = {
    taskId: 't1', name: '金刚经', kind: 'SEQUENTIAL', unit: '品',
    dailyGoal: 2, actual: 2, status: 'DONE', scriptureId: 's1',
    sequence: { startChapter: 1, endChapter: 2, booksCompleted: 0, conflicts: [] },
  };
  const makePreview = qty => ({
    taskId: 't1',
    edit: { kind: 'DAY', date: '2026-12-15', quantity: qty },
    expectedRevision: 1,
    impact: {
      requiresReaffirmation: false,
      changedDays: [],
      before: { totalBooks: 0, days: [{ date: '2026-12-15', startChapter: 1, endChapter: 2, booksCompletedOnDay: 0, booksAfterDay: 0 }] },
      after: { totalBooks: 0, days: [{ date: '2026-12-15', startChapter: 1, endChapter: qty, booksCompletedOnDay: 0, booksAfterDay: 0 }] },
    },
  });

  const flushMicrotasks = async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  };

  const runTrace = async ops => {
    let changesAfterDispose = 0;
    let disposed = false;
    let committedMismatch = false;
    let expectedQtyAtSave = null;
    const previewQueue = [];
    const confirmQueue = [];

    const flow = new SequenceSheetFlow(
      { task: sampleTask, date: '2026-12-15', today: '2026-12-15', titles: ['第一品', '第二品', '第三品', '第四品'], scriptureTitle: '金刚经', session: 1 },
      {
        previewDay: (_id, _d, q) => new Promise((res, rej) => { previewQueue.push({ q, res, rej, settled: false }); }),
        confirmEdit: preview => {
          if (expectedQtyAtSave !== null && preview.edit.quantity !== expectedQtyAtSave) committedMismatch = true;
          return new Promise((res, rej) => { confirmQueue.push({ res, rej, settled: false }); });
        },
        dayView: async () => ({ date: '2026-12-15', tasks: [sampleTask], freeChapters: [], note: null }),
      },
      () => {},
      () => { if (disposed) changesAfterDispose += 1; },
      () => {},
    );

    flow.start();
    await flushMicrotasks();

    for (const op of ops) {
      if (op === 'edit3') {
        flow.changeQuantity('3');
      } else if (op === 'save') {
        expectedQtyAtSave = Number(flow.quantityText);
        flow.save();
      } else if (op === 'reqDelete') {
        flow.requestDelete();
      } else if (op === 'back') {
        flow.back();
      } else if (op === 'dispose') {
        disposed = true;
        flow.dispose();
      } else if (op === 'resPreviewOldest') {
        const p = previewQueue.find(item => !item.settled);
        if (p) { p.settled = true; p.res(makePreview(p.q)); }
      } else if (op === 'resPreviewNewest') {
        const p = [...previewQueue].reverse().find(item => !item.settled);
        if (p) { p.settled = true; p.res(makePreview(p.q)); }
      } else if (op === 'rejConfirmStale') {
        const c = confirmQueue.find(item => !item.settled);
        if (c) { c.settled = true; c.rej(new RuleViolation('STALE_PREVIEW', '过期')); }
      } else if (op === 'resConfirm') {
        const c = confirmQueue.find(item => !item.settled);
        if (c) { c.settled = true; c.res(); }
      }
      await flushMicrotasks();
    }

    const pendingPreviews = previewQueue.filter(p => !p.settled).length;
    const pendingConfirms = confirmQueue.filter(c => !c.settled).length;
    return {
      view: flow.view,
      qty: flow.quantityText,
      busy: flow.busy,
      disposed,
      pendingPreviews,
      pendingConfirms,
      changesAfterDispose,
      committedMismatch,
    };
  };

  const actionNames = [
    'edit3', 'save', 'reqDelete', 'back', 'dispose',
    'resPreviewOldest', 'resPreviewNewest', 'resConfirm', 'rejConfirmStale',
  ];

  const result = await exploreBfsAsync({
    initialState: { ops: [], state: await runTrace([]) },
    stateKey: s => `${s.state.view}|${s.state.qty}|${s.state.busy ? 1 : 0}|${s.state.disposed ? 1 : 0}|p${s.state.pendingPreviews}|c${s.state.pendingConfirms}`,
    actions: actionNames.map(name => ({
      name,
      guard: s => {
        if (s.ops.length >= 5) return false;
        if ((name === 'resPreviewOldest' || name === 'resPreviewNewest') && s.state.pendingPreviews === 0) return false;
        if ((name === 'resConfirm' || name === 'rejConfirmStale') && s.state.pendingConfirms === 0) return false;
        if (name === 'dispose' && s.state.disposed) return false;
        return true;
      },
      step: async s => {
        const ops = [...s.ops, name];
        return { ops, state: await runTrace(ops) };
      },
    })),
    invariants: [
      { name: 'no UI notifications emitted after dispose even when in-flight promises settle', check: s => s.state.changesAfterDispose === 0 },
      { name: 'confirmEdit never receives a stale preview whose quantity mismatches user input at save', check: s => !s.state.committedMismatch },
      { name: 'never stuck busy once all in-flight promises have settled', check: s => !(s.state.pendingPreviews === 0 && s.state.pendingConfirms === 0 && !s.state.disposed) || !s.state.busy },
    ],
    maxStates: 400,
    maxDepth: 5,
  });

  assert.ok(result.statesExplored >= 20, `expected rich async interleavings, got ${result.statesExplored}`);
});

test('BFS engine reports shortest counterexample trace on invariant violation (negative test)', () => {
  assert.throws(
    () => exploreBfs({
      initialState: 0,
      stateKey: n => String(n),
      actions: [{ name: 'inc', step: n => n + 1 }],
      invariants: [{ name: 'below-3', check: n => n < 3 }],
    }),
    /BFS invariant "below-3" violated at state 3 after 3 step\(s\): inc -> inc -> inc/,
  );
});
