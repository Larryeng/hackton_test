// 遊戲規則核心：輸入「這一刻有沒有分心」，輸出懷疑值、進度與事件。
// 進度 = 累積的專注秒數；累積到目標時間，小偷就打開金庫。

const WEIGHTS = {
  phone: 24, // 看手機：最嚴重
  pickedUp: 24, // 手機模式：把手機拿起來
  hidden: 30, // 手機模式：切到別的 App
  away: 10, // 離開座位
  noisy: 8, // 製造噪音
};
const COOL_DOWN = 6; // 專心時每秒降低的懷疑值
const HIDE_AT = 50;
const CAUGHT_AT = 100;

export const SIGNAL_LABEL = {
  phone: '警衛看到手機的光',
  pickedUp: '有人把手機拿起來了',
  hidden: '小偷被丟下了，你跑去別的 App',
  away: '座位上沒人，小偷不敢動',
  noisy: '警衛聽到聲響',
};

export function createGame(targetSec) {
  const s = {
    targetSec,
    focusedSec: 0,
    elapsedSec: 0,
    suspicion: 0,
    caught: 0,
    phoneSec: 0,
    awaySec: 0,
    noiseSec: 0,
    lockpicks: 0,
    commits: 0,
    status: 'sneaking', // sneaking | hiding | caught | done
    caughtTimer: 0,
    walkPhase: 0,
    lastReason: null,
  };
  const events = [];
  const emit = (type, data = {}) => events.push({ type, ...data });

  function update(dt, sig) {
    if (s.status === 'done') return;
    s.elapsedSec += dt;

    const active = Object.keys(WEIGHTS).filter((k) => sig[k]);
    if (sig.phone || sig.pickedUp) s.phoneSec += dt;
    if (sig.away || sig.hidden) s.awaySec += dt;
    if (sig.noisy) s.noiseSec += dt;

    const reason = active[0] || null;
    if (reason && reason !== s.lastReason) emit('distract', { reason });
    s.lastReason = reason;

    if (s.status === 'caught') {
      s.caughtTimer -= dt;
      if (s.caughtTimer <= 0) s.status = 'hiding';
      return;
    }

    if (active.length) {
      const add = active.reduce((sum, k) => sum + WEIGHTS[k], 0);
      s.suspicion = Math.min(CAUGHT_AT, s.suspicion + add * dt);
    } else {
      s.suspicion = Math.max(0, s.suspicion - COOL_DOWN * dt);
      s.focusedSec += dt;
      s.walkPhase += dt;
    }

    if (s.suspicion >= CAUGHT_AT) {
      s.caught += 1;
      const penalty = Math.min(60, s.targetSec * 0.1);
      s.focusedSec = Math.max(0, s.focusedSec - penalty);
      s.suspicion = 45;
      s.status = 'caught';
      s.caughtTimer = 2.5;
      emit('caught', { penalty });
      return;
    }

    const prev = s.status;
    s.status = s.suspicion >= HIDE_AT ? 'hiding' : 'sneaking';
    if (prev === 'sneaking' && s.status === 'hiding') emit('hide');

    if (s.focusedSec >= s.targetSec) {
      s.focusedSec = s.targetSec;
      s.status = 'done';
      emit('success');
    }
  }

  function useLockpick() {
    if (s.lockpicks <= 0 || s.status === 'done') return false;
    s.lockpicks -= 1;
    s.suspicion = Math.max(0, s.suspicion - 40);
    if (s.status === 'caught') s.status = 'hiding';
    emit('lockpick');
    return true;
  }

  function addCommits(n) {
    if (n <= 0) return;
    s.commits += n;
    s.lockpicks += n;
  }

  function loot() {
    const base = Math.round((s.focusedSec / 60) * 10);
    const bonus = s.status === 'done' ? Math.round(base * 0.5) : 0;
    return Math.max(0, base + bonus + s.commits * 15 - s.caught * 5);
  }

  return {
    state: s,
    update,
    useLockpick,
    addCommits,
    loot,
    drainEvents: () => events.splice(0),
    progress: () => s.focusedSec / s.targetSec,
  };
}
