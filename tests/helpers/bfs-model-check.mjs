/**
 * Generic bounded Breadth-First Search (BFS) protocol model checker.
 *
 * Explores reachable states of a finite-state or abstracted asynchronous protocol
 * up to `maxStates` / `maxDepth`, evaluating every invariant at every discovered state
 * and producing the shortest reproducible counterexample trace on violation.
 */
export function exploreBfs({
  initialState,
  stateKey,
  actions,
  invariants,
  maxStates = 10000,
  maxDepth = 32,
}) {
  if (typeof stateKey !== 'function') throw new Error('BFS_INVALID_STATE_KEY');
  if (!Array.isArray(actions) || actions.length === 0) throw new Error('BFS_EMPTY_ACTIONS');
  if (!Array.isArray(invariants) || invariants.length === 0) throw new Error('BFS_EMPTY_INVARIANTS');

  const checkInvariants = (state, trace) => {
    for (const inv of invariants) {
      let ok = false;
      let cause = '';
      try {
        ok = Boolean(inv.check(state));
      } catch (err) {
        cause = ` (${err instanceof Error ? err.message : String(err)})`;
      }
      if (!ok) {
        const path = trace.length ? trace.join(' -> ') : '<initial>';
        throw new Error(
          `BFS invariant "${inv.name}" violated${cause} at state ${stateKey(state)} after ${trace.length} step(s): ${path}`,
        );
      }
    }
  };

  const visited = new Set();
  const initialKey = stateKey(initialState);
  visited.add(initialKey);
  checkInvariants(initialState, []);

  const queue = [{ state: initialState, trace: [], depth: 0 }];
  let head = 0;
  let transitions = 0;
  let truncated = false;

  while (head < queue.length) {
    const { state, trace, depth } = queue[head++];
    if (depth >= maxDepth) {
      truncated = true;
      continue;
    }
    for (const action of actions) {
      if (action.guard && !action.guard(state)) continue;
      const next = action.step(state);
      if (next === undefined) continue;
      transitions += 1;
      const nextTrace = [...trace, action.name];
      checkInvariants(next, nextTrace);
      const key = stateKey(next);
      if (!visited.has(key)) {
        if (visited.size >= maxStates) {
          truncated = true;
          continue;
        }
        visited.add(key);
        queue.push({ state: next, trace: nextTrace, depth: depth + 1 });
      }
    }
  }

  return {
    statesExplored: visited.size,
    transitions,
    truncated,
  };
}

export async function exploreBfsAsync({
  initialState,
  stateKey,
  actions,
  invariants,
  maxStates = 1000,
  maxDepth = 10,
}) {
  if (typeof stateKey !== 'function') throw new Error('BFS_INVALID_STATE_KEY');
  if (!Array.isArray(actions) || actions.length === 0) throw new Error('BFS_EMPTY_ACTIONS');
  if (!Array.isArray(invariants) || invariants.length === 0) throw new Error('BFS_EMPTY_INVARIANTS');

  const checkInvariants = async (state, trace) => {
    for (const inv of invariants) {
      let ok = false;
      let cause = '';
      try {
        ok = Boolean(await inv.check(state));
      } catch (err) {
        cause = ` (${err instanceof Error ? err.message : String(err)})`;
      }
      if (!ok) {
        const path = trace.length ? trace.join(' -> ') : '<initial>';
        throw new Error(
          `BFS invariant "${inv.name}" violated${cause} at state ${stateKey(state)} after ${trace.length} step(s): ${path}`,
        );
      }
    }
  };

  const visited = new Set();
  visited.add(stateKey(initialState));
  await checkInvariants(initialState, []);

  const queue = [{ state: initialState, trace: [], depth: 0 }];
  let head = 0;
  let transitions = 0;
  let truncated = false;

  while (head < queue.length) {
    const { state, trace, depth } = queue[head++];
    if (depth >= maxDepth) {
      truncated = true;
      continue;
    }
    for (const action of actions) {
      if (action.guard && !action.guard(state)) continue;
      const next = await action.step(state);
      if (next === undefined) continue;
      transitions += 1;
      const nextTrace = [...trace, action.name];
      await checkInvariants(next, nextTrace);
      const key = stateKey(next);
      if (!visited.has(key)) {
        if (visited.size >= maxStates) {
          truncated = true;
          continue;
        }
        visited.add(key);
        queue.push({ state: next, trace: nextTrace, depth: depth + 1 });
      }
    }
  }

  return { statesExplored: visited.size, transitions, truncated };
}
