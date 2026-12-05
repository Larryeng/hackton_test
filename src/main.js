import './style.css';
import { createGame, SIGNAL_LABEL } from './game/engine.js';
import { createRenderer } from './game/render.js';
import { createMusic } from './audio/music.js';
import { startCamera } from './sensors/camera.js';
import { startMic } from './sensors/mic.js';
import { startPhoneSensor, requestOrientationPermission, isLikelyMobile } from './sensors/phone.js';
import { recordSession, getStats, loadPrefs, savePrefs } from './storage.js';
import { fetchHeistReport, fetchCommits } from './api.js';

const $ = (id) => document.getElementById(id);
const fmt = (sec) => {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mmss = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return h ? `${h}:${mmss}` : mmss;
};

// ───────── 設定 ─────────
const prefs = {
  mode: isLikelyMobile() ? 'phone' : 'camera',
  minutes: 25,
  mic: true,
  music: true,
  preview: true,
  repo: '',
  author: '',
  ...loadPrefs(),
};

function renderHome() {
  document.querySelectorAll('#mode-grid .mode').forEach((b) => {
    b.classList.toggle('selected', b.dataset.mode === prefs.mode);
  });
  document.querySelectorAll('#duration-chips .chip').forEach((b) => {
    b.classList.toggle('selected', Number(b.dataset.min) === prefs.minutes);
  });
  $('opt-mic').checked = prefs.mic;
  $('opt-music').checked = prefs.music;
  $('opt-preview').checked = prefs.preview;
  $('opt-repo').value = prefs.repo;
  $('opt-author').value = prefs.author;
  $('toggle-mic-row').classList.toggle('disabled', prefs.mode === 'demo');
  $('toggle-preview-row').classList.toggle('disabled', prefs.mode !== 'camera');

  const st = getStats();
  $('home-stats').innerHTML = [
    ['累積金幣', st.totalLoot],
    ['成功行動', st.heists],
    ['連續天數', st.streak],
    ['專注分鐘', st.focusedMin],
  ]
    .map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`)
    .join('');
}

$('mode-grid').addEventListener('click', (e) => {
  const b = e.target.closest('.mode');
  if (!b) return;
  prefs.mode = b.dataset.mode;
  savePrefs(prefs);
  renderHome();
});
$('duration-chips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  prefs.minutes = Number(b.dataset.min);
  savePrefs(prefs);
  renderHome();
});
for (const [id, key] of [['opt-mic', 'mic'], ['opt-music', 'music'], ['opt-preview', 'preview']]) {
  $(id).addEventListener('change', (e) => {
    prefs[key] = e.target.checked;
    savePrefs(prefs);
  });
}
for (const [id, key] of [['opt-repo', 'repo'], ['opt-author', 'author']]) {
  $(id).addEventListener('input', (e) => {
    prefs[key] = e.target.value.trim();
    savePrefs(prefs);
  });
}

function show(screen) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${screen}`));
}

// ───────── 提示訊息 ─────────
let toastTimer = null;
function toast(msg, kind = '') {
  const el = $('toast');
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = 'toast'), 2800);
}

// ───────── 一場行動 ─────────
let session = null;
let renderer = null;
let audioCtx = null;

async function startSession() {
  // iOS：這兩個都必須在點擊當下立刻執行
  const orientOk = prefs.mode === 'phone' ? requestOrientationPermission() : Promise.resolve(true);
  audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  audioCtx.resume();

  const targetSec = prefs.minutes * 60;
  const game = createGame(targetSec);
  const demoFlags = { phone: false, away: false, noisy: false };
  const s = {
    game,
    mode: prefs.mode,
    cam: null,
    mic: null,
    phone: null,
    music: null,
    demoFlags,
    camStatus: prefs.mode === 'camera' ? 'loading' : 'off',
    phoneArmed: false, // 手機模式：第一次放下後才開始計算
    startedAt: new Date(),
    seenCommits: 0,
    commitTimer: null,
    loopTimer: null,
    raf: 0,
    lastTick: performance.now(),
    lastCoin: 0,
    ended: false,
  };
  session = s;

  show('game');
  $('hud-target').textContent = fmt(targetSec);
  $('demo-pad').classList.toggle('hidden', s.mode !== 'demo');
  $('cam-box').classList.toggle('hidden', !(s.mode === 'camera' && prefs.preview));
  $('noise-meter').classList.toggle('hidden', !(prefs.mic && s.mode !== 'demo'));
  $('phone-guide').classList.toggle('hidden', s.mode !== 'phone');
  $('phone-guide-note').textContent = '';
  $('btn-quit').textContent = '撤退';
  $('btn-mute').textContent = prefs.music ? '配樂：開' : '配樂：關';

  if (!renderer) renderer = createRenderer($('game-canvas'));
  else renderer.resize();

  if (prefs.music) {
    s.music = createMusic(audioCtx);
    s.music.start();
  } else {
    s.music = createMusic(audioCtx); // 仍保留音效
    s.music.setMuted(true);
    s.music.start();
  }

  // 感測器
  if (s.mode === 'camera') {
    toast('正在載入影像辨識模型…');
    startCamera($('cam-video'), $('cam-overlay'))
      .then((cam) => {
        if (s.ended) return cam.stop();
        s.cam = cam;
        s.camStatus = 'ready';
        toast('鏡頭就緒，小偷出發了');
      })
      .catch((err) => {
        console.warn(err);
        s.camStatus = 'failed';
        $('cam-box').classList.add('hidden');
        $('demo-pad').classList.remove('hidden');
        toast('無法使用鏡頭，已切換成按鈕模擬', 'bad');
      });
  }
  if (prefs.mic && s.mode !== 'demo') {
    startMic(audioCtx)
      .then((mic) => (s.ended ? mic.stop() : (s.mic = mic)))
      .catch(() => {
        $('noise-meter').classList.add('hidden');
        toast('沒有麥克風權限，略過噪音偵測');
      });
  }
  if (s.mode === 'phone') {
    s.phone = startPhoneSensor();
    orientOk.then((ok) => {
      // 等權限結果出來後再給 3 秒，還是收不到方向資料就退回「只偵測切換 App」
      setTimeout(() => {
        if (s.ended || s.phone.getState().supported) return;
        toast(ok ? '偵測不到方向感測器，改成只偵測切換 App' : '沒有方向感測權限，改成只偵測切換 App');
        s.phoneArmed = true;
        $('phone-guide').classList.add('hidden');
      }, 3000);
    });
  }

  if (prefs.repo) {
    pollCommits(s);
    s.commitTimer = setInterval(() => pollCommits(s), 60_000);
  }

  s.loopTimer = setInterval(() => tick(s), 200);
  const frame = () => {
    if (s.ended) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - (s.lastFrame || now)) / 1000);
    s.lastFrame = now;
    renderer.draw(game, dt);
    updateHud(s);
    s.raf = requestAnimationFrame(frame);
  };
  s.raf = requestAnimationFrame(frame);
}

function collectSignals(s) {
  const sig = { phone: false, away: false, noisy: false, pickedUp: false, hidden: false };
  const useDemo = s.mode === 'demo' || s.camStatus === 'failed';
  if (useDemo) Object.assign(sig, s.demoFlags);
  if (s.cam) {
    const c = s.cam.getState();
    sig.phone = c.phone;
    sig.away = c.awayFor > 6; // 離開超過 6 秒才算，起身拿個東西沒關係
  }
  if (s.mic) sig.noisy = sig.noisy || s.mic.getState().noisy;
  if (s.phone) {
    const p = s.phone.getState();
    if (p.supported && p.faceDown && !s.phoneArmed) {
      s.phoneArmed = true;
      $('phone-guide').classList.add('hidden');
    }
    if (s.phoneArmed) {
      sig.pickedUp = p.supported && !p.faceDown;
      sig.hidden = p.hidden;
    }
  }
  return sig;
}

function isWaiting(s) {
  return (s.mode === 'camera' && s.camStatus === 'loading') || (s.mode === 'phone' && !s.phoneArmed);
}

function tick(s) {
  if (s.ended) return;
  const now = performance.now();
  const dt = Math.min(5, (now - s.lastTick) / 1000); // 背景分頁時用真實經過時間
  s.lastTick = now;
  if (isWaiting(s)) return;

  const game = s.game;
  game.update(dt, collectSignals(s));
  s.music.setTension(game.state.suspicion / 100);

  const coin = Math.floor((game.progress() * 3300) / 150);
  if (coin > s.lastCoin) s.music.sfx('coin');
  s.lastCoin = coin;

  for (const ev of game.drainEvents()) {
    if (ev.type === 'distract') {
      toast(SIGNAL_LABEL[ev.reason], 'warn');
      if (ev.reason === 'noisy') s.music.sfx('creak');
    } else if (ev.type === 'caught') {
      s.music.sfx('alarm');
      toast(`被發現了！小偷退回 ${Math.round(ev.penalty)} 秒的路`, 'bad');
      navigator.vibrate?.([200, 100, 200]);
    } else if (ev.type === 'lockpick') {
      s.music.sfx('lockpick');
      toast('開鎖器發動，警衛轉頭看別的地方了', 'good');
    } else if (ev.type === 'success') {
      finish(s, true);
    }
  }
}

async function pollCommits(s) {
  if (s.ended || !prefs.repo) return;
  try {
    const data = await fetchCommits(prefs.repo, s.startedAt.toISOString(), prefs.author);
    const delta = data.count - s.seenCommits;
    if (delta > 0) {
      s.seenCommits = data.count;
      s.game.addCommits(delta);
      s.music.sfx('coin');
      toast(`偵測到新 commit「${data.commits[0]?.message || ''}」，獲得開鎖器 ×${delta}`, 'good');
    }
  } catch (err) {
    clearInterval(s.commitTimer);
    toast(`GitHub 加成暫時無法使用：${err.message}`);
  }
}

function updateHud(s) {
  const st = s.game.state;
  $('hud-focused').textContent = fmt(st.focusedSec);
  $('bar-progress').style.width = `${Math.min(100, s.game.progress() * 100)}%`;
  const sus = $('bar-suspicion');
  sus.style.width = `${st.suspicion}%`;
  sus.className = st.suspicion >= 50 ? 'danger' : st.suspicion >= 25 ? 'warn' : '';
  $('lockpick-count').textContent = st.lockpicks;
  $('btn-lockpick').disabled = st.lockpicks <= 0;

  const chips = [];
  if (isWaiting(s)) chips.push(['等待開始', 'idle']);
  else chips.push([{ sneaking: '潛行中', hiding: '躲藏中', caught: '被發現', done: '得手' }[st.status], st.status]);
  if (s.mode === 'camera') {
    if (s.camStatus === 'loading') chips.push(['模型載入中', 'idle']);
    if (s.cam) {
      const c = s.cam.getState();
      chips.push([c.person ? '在座位上' : '不在座位', c.person ? 'ok' : 'bad']);
      if (c.phone) chips.push(['偵測到手機', 'bad']);
    }
  }
  if (s.phone && s.phoneArmed) {
    const p = s.phone.getState();
    if (p.supported) chips.push([p.faceDown ? '手機朝下' : '手機被拿起', p.faceDown ? 'ok' : 'bad']);
  }
  if (s.mic) {
    const m = s.mic.getState();
    if (m.calibrating) chips.push(['測量環境音', 'idle']);
    else if (m.noisy) chips.push(['太吵了', 'bad']);
    $('noise-meter').firstElementChild.style.width = `${m.level * 100}%`;
  }
  $('status-chips').innerHTML = chips.map(([t, c]) => `<span class="schip ${c}">${t}</span>`).join('');
}

function stopSensors(s) {
  clearInterval(s.loopTimer);
  clearInterval(s.commitTimer);
  cancelAnimationFrame(s.raf);
  s.cam?.stop();
  s.mic?.stop();
  s.phone?.stop();
}

async function finish(s, success) {
  if (s.ended) return;
  s.ended = true;
  if (prefs.repo) await pollCommits({ ...s, ended: false }).catch(() => {}); // 結算前再抓一次 commit
  stopSensors(s);
  const st = s.game.state;
  if (success) s.music.sfx('success');
  setTimeout(() => s.music.stop(), success ? 1200 : 200);

  const loot = s.game.loot();
  const stats = {
    success,
    focusedSec: Math.round(st.focusedSec),
    elapsedSec: Math.round(st.elapsedSec),
    caught: st.caught,
    phoneSec: Math.round(st.phoneSec),
    awaySec: Math.round(st.awaySec),
    noiseSec: Math.round(st.noiseSec),
    loot,
    commits: st.commits,
  };
  recordSession({ success, focusedSec: stats.focusedSec, loot, caught: st.caught, mode: s.mode });

  $('result-title').textContent = success ? '金庫得手' : '行動中止';
  $('result-title').className = success ? 'win' : 'lose';
  $('result-grid').innerHTML = [
    ['專注時間', fmt(stats.focusedSec)],
    ['總經過時間', fmt(stats.elapsedSec)],
    ['帶走金幣', loot],
    ['被發現', `${stats.caught} 次`],
    ['看手機', fmt(stats.phoneSec)],
    ['離開座位', fmt(stats.awaySec)],
    ['製造噪音', fmt(stats.noiseSec)],
    ['commit 開鎖器', stats.commits],
  ]
    .map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`)
    .join('');
  $('result-report').textContent = '旁白正在寫戰報…';
  $('result-source').textContent = '';
  show('result');

  const rep = await fetchHeistReport(stats);
  if (rep) {
    $('result-report').textContent = rep.text;
    $('result-source').textContent = rep.source === 'ai' ? '由官方 AI (gemma-4) 撰寫' : '內建旁白 (設定 HAQUASO_AI_API_KEY 可改用官方 AI 撰寫)';
  } else {
    $('result-report').textContent = success
      ? '小偷帶著戰利品消失在夜色中。'
      : '小偷悄悄撤退，金庫明天還在。';
    $('result-source').textContent = '離線模式：連不到戰報伺服器';
  }
}

// ───────── 遊戲中的按鈕與鍵盤 ─────────
$('btn-start').addEventListener('click', startSession);
$('btn-again').addEventListener('click', startSession);
$('btn-home').addEventListener('click', () => {
  renderHome();
  show('home');
});
$('btn-lockpick').addEventListener('click', () => session?.game.useLockpick());
$('btn-mute').addEventListener('click', () => {
  prefs.music = !prefs.music;
  savePrefs(prefs);
  session?.music?.setMuted(!prefs.music);
  $('btn-mute').textContent = prefs.music ? '配樂：開' : '配樂：關';
});

let quitArmed = null;
$('btn-quit').addEventListener('click', () => {
  if (!session || session.ended) return;
  if (quitArmed) {
    clearTimeout(quitArmed);
    quitArmed = null;
    finish(session, false);
    return;
  }
  $('btn-quit').textContent = '確定撤退？';
  quitArmed = setTimeout(() => {
    quitArmed = null;
    $('btn-quit').textContent = '撤退';
  }, 3000);
});

// 示範模式：按住按鈕 = 持續分心
document.querySelectorAll('#demo-pad .hold').forEach((btn) => {
  const sig = btn.dataset.sig;
  const on = (e) => {
    e.preventDefault();
    if (session) session.demoFlags[sig] = true;
    btn.classList.add('pressed');
  };
  const off = () => {
    if (session) session.demoFlags[sig] = false;
    btn.classList.remove('pressed');
  };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off);
  btn.addEventListener('pointercancel', off);
});
$('btn-fake-commit').addEventListener('click', () => {
  if (!session || session.ended) return;
  session.game.addCommits(1);
  session.music.sfx('coin');
  toast('模擬 commit：獲得開鎖器 ×1', 'good');
});

const KEYMAP = { p: 'phone', a: 'away', n: 'noisy' };
function demoKeysActive() {
  return session && !session.ended && (session.mode === 'demo' || session.camStatus === 'failed');
}
window.addEventListener('keydown', (e) => {
  if (!demoKeysActive() || e.repeat) return;
  const k = e.key.toLowerCase();
  if (KEYMAP[k]) {
    session.demoFlags[KEYMAP[k]] = true;
    document.querySelector(`[data-sig="${KEYMAP[k]}"]`)?.classList.add('pressed');
  } else if (k === 'c') $('btn-fake-commit').click();
  else if (k === 'l') session.game.useLockpick();
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (session && KEYMAP[k]) {
    session.demoFlags[KEYMAP[k]] = false;
    document.querySelector(`[data-sig="${KEYMAP[k]}"]`)?.classList.remove('pressed');
  }
});

renderHome();
