/**
 * 轻量确定性故障仿真基座（L5 DST）：
 * - SimClock：零真时钟、零时区飘移的虚拟单调时钟，直接实现念迹 Clock 端口。
 * - SimRng：32-bit 固定种子 Mulberry32 PRNG，任意失败均可凭 SEED 100% 复现。
 * - SimTrace：有界事件环形缓冲区，同步/异步失败时自动输出 SEED 与末尾回放轨迹。
 */

export class SimClock {
  constructor(startIsoUtc = '2026-11-05T10:00:00.000Z') {
    this.ms = Date.parse(startIsoUtc);
    if (!Number.isFinite(this.ms)) throw new Error('SIM_INVALID_START_TIME');
  }

  now = () => this.ms;

  epochMs() {
    return this.ms;
  }

  localNow() {
    const d = new Date(this.ms);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
    };
  }

  isoTimestamp() {
    const d = new Date(this.ms);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}Z`;
  }

  advanceMs(deltaMs) {
    if (!Number.isFinite(deltaMs) || deltaMs < 0) throw new Error('SIM_INVALID_CLOCK_DELTA');
    this.ms += deltaMs;
    return this.ms;
  }

  advanceHours(hours) {
    return this.advanceMs(hours * 3_600_000);
  }

  advanceDays(days) {
    return this.advanceMs(days * 86_400_000);
  }
}

export class SimRng {
  constructor(seed) {
    if (typeof seed !== 'number' || !Number.isInteger(seed)) {
      throw new Error(`SIM_INVALID_SEED: expected integer seed, got ${String(seed)}`);
    }
    this.seed = seed >>> 0;
    this.state = this.seed;
  }

  next() {
    this.state = (this.state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min, maxInclusive) {
    if (!Number.isInteger(min) || !Number.isInteger(maxInclusive) || min > maxInclusive) {
      throw new Error(`SIM_INVALID_RANGE: [${min}, ${maxInclusive}]`);
    }
    return min + Math.floor(this.next() * (maxInclusive - min + 1));
  }

  chance(prob) {
    if (typeof prob !== 'number' || !Number.isFinite(prob) || prob < 0 || prob > 1) {
      throw new Error(`SIM_INVALID_PROBABILITY: ${String(prob)}`);
    }
    return this.next() < prob;
  }

  pick(list) {
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error('SIM_EMPTY_PICK_LIST');
    }
    return list[Math.floor(this.next() * list.length)];
  }
}

export class SimTrace {
  constructor(seed, maxEvents = 256) {
    this.seed = seed >>> 0;
    this.maxEvents = Math.max(16, maxEvents);
    this.totalEvents = 0;
    this.events = [];
  }

  record(step, op, detail = '') {
    this.totalEvents += 1;
    if (this.events.length >= this.maxEvents) this.events.shift();
    this.events.push({ step, op, detail });
  }

  formatFailure(message) {
    const tail = this.events
      .slice(-25)
      .map(e => `  #${e.step} ${e.op}${e.detail ? ` (${e.detail})` : ''}`)
      .join('\n');
    return `SIM_FAILURE [SEED=0x${this.seed.toString(16).padStart(8, '0')}]: ${message}\nReplay tail (${this.totalEvents} total events):\n${tail}`;
  }
}

export function runDeterministicSimulation(seed, runFn) {
  const clock = new SimClock();
  const rng = new SimRng(seed);
  const trace = new SimTrace(seed);
  const wrap = error => {
    const msg = error instanceof Error ? error.message : String(error);
    return new Error(trace.formatFailure(msg), { cause: error });
  };
  try {
    const out = runFn({ clock, rng, trace });
    if (out && typeof out.then === 'function') {
      return out.catch(error => { throw wrap(error); });
    }
    return out;
  } catch (error) {
    throw wrap(error);
  }
}
