// 戰績存在瀏覽器本地 (localStorage)，每台裝置各自獨立。
const KEY = 'focus-thief:v1';

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || { totalLoot: 0, sessions: [] };
  } catch {
    return { totalLoot: 0, sessions: [] };
  }
}

function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {}
}

const dayKey = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`;
};

export function recordSession(entry) {
  const data = load();
  data.sessions.push({ ...entry, at: Date.now() });
  data.sessions = data.sessions.slice(-200);
  data.totalLoot += entry.loot;
  save(data);
}

export function getStats() {
  const data = load();
  const days = new Set(data.sessions.filter((s) => s.success).map((s) => dayKey(s.at)));
  let streak = 0;
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1); // 今天還沒玩不會斷
  while (days.has(dayKey(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  const focusedMin = Math.round(data.sessions.reduce((a, s) => a + (s.focusedSec || 0), 0) / 60);
  return {
    totalLoot: data.totalLoot,
    heists: data.sessions.filter((s) => s.success).length,
    streak,
    focusedMin,
  };
}

const PREF_KEY = 'focus-thief:prefs';
export function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(PREF_KEY)) || {};
  } catch {
    return {};
  }
}
export function savePrefs(p) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {}
}
