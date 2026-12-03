function nowMs() {
  return Date.now();
}

export const SQUEEZE_SEC = 5;
export const RELAX_SEC = 5;
export const MAX_SETS = null;

const SQUEEZE_LABEL = "提肛";
const RELAX_LABEL = "放松";
const CYCLE_SEC = SQUEEZE_SEC + RELAX_SEC;
const CYCLE_MS = CYCLE_SEC * 1000;
const SQUEEZE_MS = SQUEEZE_SEC * 1000;

function hasSetLimit() {
  return Number.isFinite(MAX_SETS) && MAX_SETS > 0;
}

function getLimitedElapsedMs(elapsedMs) {
  const safeMs = Math.max(0, Number(elapsedMs) || 0);
  if (!hasSetLimit()) return safeMs;
  return Math.min(safeMs, MAX_SETS * CYCLE_MS);
}

function getTrainingBreakdown(elapsedMs) {
  const limitedElapsedMs = getLimitedElapsedMs(elapsedMs);
  const totalSec = Math.floor(limitedElapsedMs / 1000);
  const fullSets = Math.floor(totalSec / CYCLE_SEC);
  const secInCycle = totalSec % CYCLE_SEC;
  const squeezeSec = fullSets * SQUEEZE_SEC + Math.min(secInCycle, SQUEEZE_SEC);
  const hasPartial = secInCycle !== 0;

  let partialPhase = null;
  if (hasPartial) {
    if (secInCycle <= SQUEEZE_SEC) {
      partialPhase = { phase: "squeeze", second: secInCycle, label: SQUEEZE_LABEL };
    } else {
      partialPhase = { phase: "relax", second: secInCycle - SQUEEZE_SEC, label: RELAX_LABEL };
    }
  }

  const phaseMs = limitedElapsedMs % CYCLE_MS;
  const phase = phaseMs < SQUEEZE_MS ? "squeeze" : "relax";
  const inPhaseMs = phase === "squeeze" ? phaseMs : phaseMs - SQUEEZE_MS;
  const phaseDurationSec = phase === "squeeze" ? SQUEEZE_SEC : RELAX_SEC;
  const phaseRemainingSec = Math.max(1, phaseDurationSec - Math.floor(inPhaseMs / 1000));

  return {
    elapsedMs: limitedElapsedMs,
    totalSec,
    fullSets,
    squeezeSec,
    partialPhase,
    phase,
    phaseLabel: phase === "squeeze" ? SQUEEZE_LABEL : RELAX_LABEL,
    phaseRemainingSec
  };
}

export class TrainingTimer extends EventTarget {
  constructor() {
    super();
    this.status = "idle";
    this.startedAtMs = 0;
    this.elapsedBeforeMs = 0;
    this.tickHandle = null;
    this.pauseReason = "";
    this.wakeLock = null;
  }

  getElapsedMs() {
    if (this.status === "running") {
      return getLimitedElapsedMs(this.elapsedBeforeMs + (nowMs() - this.startedAtMs));
    }
    return getLimitedElapsedMs(this.elapsedBeforeMs);
  }

  getSnapshot() {
    const breakdown = getTrainingBreakdown(this.getElapsedMs());
    return {
      status: this.status,
      pauseReason: this.pauseReason,
      elapsedMs: breakdown.elapsedMs,
      phase: this.status === "idle" ? null : breakdown.phase,
      phaseLabel: this.status === "idle" ? "" : breakdown.phaseLabel,
      phaseRemainingSec: this.status === "idle" ? SQUEEZE_SEC : breakdown.phaseRemainingSec,
      fullSets: breakdown.fullSets,
      squeezeSec: breakdown.squeezeSec
    };
  }

  emitUpdate() {
    this.dispatchEvent(new CustomEvent("update", { detail: this.getSnapshot() }));
  }

  async acquireWakeLock() {
    if (!("wakeLock" in navigator) || this.wakeLock) return;
    try {
      this.wakeLock = await navigator.wakeLock.request("screen");
      this.wakeLock.addEventListener("release", () => {
        this.wakeLock = null;
      });
    } catch (_error) {
      this.wakeLock = null;
    }
  }

  async releaseWakeLock() {
    if (!this.wakeLock) return;
    try {
      await this.wakeLock.release();
    } catch (_error) {
      // Ignore lock release failures.
    } finally {
      this.wakeLock = null;
    }
  }

  start() {
    this.elapsedBeforeMs = 0;
    this.startedAtMs = nowMs();
    this.status = "running";
    this.pauseReason = "";
    this.startTickLoop();
    this.acquireWakeLock();
    this.emitUpdate();
  }

  pause(reason = "manual") {
    if (this.status !== "running") return;
    this.elapsedBeforeMs += nowMs() - this.startedAtMs;
    this.elapsedBeforeMs = getLimitedElapsedMs(this.elapsedBeforeMs);
    this.startedAtMs = 0;
    this.status = "paused";
    this.pauseReason = reason;
    this.stopTickLoop();
    this.releaseWakeLock();
    this.emitUpdate();
  }

  resume() {
    if (this.status !== "paused") return;
    this.startedAtMs = nowMs();
    this.status = "running";
    this.pauseReason = "";
    this.startTickLoop();
    this.acquireWakeLock();
    this.emitUpdate();
  }

  finish() {
    if (this.status === "idle" || this.status === "completed") return;
    if (this.status === "running") {
      this.elapsedBeforeMs += nowMs() - this.startedAtMs;
      this.elapsedBeforeMs = getLimitedElapsedMs(this.elapsedBeforeMs);
      this.startedAtMs = 0;
    }
    this.status = "completed";
    this.pauseReason = "";
    this.stopTickLoop();
    this.releaseWakeLock();
    this.emitUpdate();
  }

  resetToIdle() {
    this.status = "idle";
    this.startedAtMs = 0;
    this.elapsedBeforeMs = 0;
    this.pauseReason = "";
    this.stopTickLoop();
    this.releaseWakeLock();
    this.emitUpdate();
  }

  tick() {
    if (this.status !== "running") return;
    if (hasSetLimit() && this.getSnapshot().fullSets >= MAX_SETS) {
      this.finish();
      return;
    }
    this.emitUpdate();
  }

  startTickLoop() {
    this.stopTickLoop();
    this.tickHandle = window.setInterval(() => this.tick(), 200);
  }

  stopTickLoop() {
    if (this.tickHandle !== null) {
      window.clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
  }

  getSessionSummary() {
    const breakdown = getTrainingBreakdown(this.getElapsedMs());
    return {
      totalSec: breakdown.totalSec,
      fullSets: breakdown.fullSets,
      partialPhase: breakdown.partialPhase,
      squeezeSec: breakdown.squeezeSec
    };
  }
}
