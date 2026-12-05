// 麥克風感測：只計算音量大小，不錄音、不上傳。
// 開頭 3 秒先量環境底噪，之後比底噪大很多才算「製造噪音」。

export async function startMic(audioCtx) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
    video: false,
  });
  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser); // 不接到喇叭，避免回授
  const buf = new Float32Array(analyser.fftSize);

  const state = { db: -100, level: 0, noisy: false, calibrating: true };
  const calib = [];
  let baseline = -60;
  let loudFrames = 0;
  const startedAt = performance.now();

  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const db = 20 * Math.log10(rms + 1e-8);
    state.db = db;

    if (performance.now() - startedAt < 3000) {
      calib.push(db);
      state.calibrating = true;
    } else {
      if (state.calibrating) {
        calib.sort((a, b) => a - b);
        baseline = calib.length ? calib[Math.floor(calib.length / 2)] : -60;
        state.calibrating = false;
      }
      const threshold = Math.max(baseline + 18, -42);
      loudFrames = db > threshold ? Math.min(loudFrames + 1, 10) : Math.max(loudFrames - 1, 0);
      state.noisy = loudFrames >= 3; // 連續大聲才算，拍桌一下不會被判定
      state.level = Math.max(0, Math.min(1, (db - baseline) / 30));
    }
  }, 100);

  return {
    getState: () => ({ ...state }),
    stop() {
      clearInterval(timer);
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}
