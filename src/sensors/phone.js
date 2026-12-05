// 手機蓋下模式：把手機螢幕朝下放在桌上就算專心；
// 拿起手機、或切到別的 App，警衛就會起疑。

export function isLikelyMobile() {
  return (
    matchMedia('(pointer: coarse)').matches &&
    typeof window.DeviceOrientationEvent !== 'undefined'
  );
}

// iOS 必須在使用者點擊按鈕的當下呼叫，才會跳出權限視窗
export async function requestOrientationPermission() {
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === 'function') {
    try {
      return (await DOE.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

export function startPhoneSensor() {
  const state = { supported: false, faceDown: false, hidden: document.hidden };
  let wakeLock = null;

  const onOrient = (e) => {
    if (e.beta === null) return;
    state.supported = true;
    // beta 接近 ±180 度 = 螢幕朝下平放
    state.faceDown = Math.abs(e.beta) > 140 && Math.abs(e.gamma ?? 0) < 40;
  };
  const acquireWakeLock = async () => {
    try {
      wakeLock = await navigator.wakeLock?.request('screen');
    } catch {}
  };
  const onVis = () => {
    state.hidden = document.hidden;
    if (!document.hidden) acquireWakeLock(); // 回到頁面時重新要求螢幕常亮
  };

  window.addEventListener('deviceorientation', onOrient);
  document.addEventListener('visibilitychange', onVis);
  acquireWakeLock(); // 螢幕朝下時不能讓手機自動休眠，否則頁面會被暫停

  return {
    getState: () => ({ ...state }),
    stop() {
      window.removeEventListener('deviceorientation', onOrient);
      document.removeEventListener('visibilitychange', onVis);
      wakeLock?.release?.().catch(() => {});
    },
  };
}
