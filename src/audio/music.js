// 程序化配樂：依「懷疑值」即時生成音樂，越危險節奏越密、和聲越不安。
// 全部用 Web Audio 合成，不需要音檔，也不需要 API。

const A_MINOR_BASS = [55, 55, 65.41, 55, 49, 55, 73.42, 65.41]; // A1 C2 G1 D2
let noiseBuffer = null;

function getNoise(ctx) {
  if (noiseBuffer) return noiseBuffer;
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuffer;
}

export function createMusic(ctx) {
  const master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);

  const musicBus = ctx.createGain();
  musicBus.gain.value = 0.55;
  musicBus.connect(master);

  // 緊張感和聲：兩個微走音的鋸齒波 + 低通濾波
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 300;
  const padGain = ctx.createGain();
  padGain.gain.value = 0;
  padFilter.connect(padGain).connect(musicBus);
  const padOsc = [220, 233.08].map((f, i) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.detune.value = i ? 7 : -7;
    o.connect(padFilter);
    return o;
  });

  // 平靜時的柔和底音
  const calmGain = ctx.createGain();
  calmGain.gain.value = 0;
  calmGain.connect(musicBus);
  const calmOsc = [110, 164.81].map((f) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o.connect(calmGain);
    return o;
  });

  let tension = 0;
  let playing = false;
  let step = 0;
  let nextTime = 0;
  let timer = null;

  function bass(time, freq) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(0.5, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);
    o.connect(g).connect(musicBus);
    o.start(time);
    o.stop(time + 0.3);
  }

  function hat(time, vol) {
    const src = ctx.createBufferSource();
    src.buffer = getNoise(ctx);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
    src.connect(f).connect(g).connect(musicBus);
    src.start(time, Math.random() * 0.5);
    src.stop(time + 0.06);
  }

  function pluck(time, freq, vol = 0.12) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    o.connect(f).connect(g).connect(musicBus);
    o.start(time);
    o.stop(time + 0.2);
  }

  function schedule() {
    const lookahead = document.hidden ? 1.5 : 0.2; // 背景分頁計時器會變慢，要排更遠
    const bpm = 78 + tension * 50;
    const sixteenth = 60 / bpm / 4;
    while (nextTime < ctx.currentTime + lookahead) {
      const s16 = step % 16;
      if (s16 % 4 === 0) bass(nextTime, A_MINOR_BASS[(step / 4) % 8 | 0]);
      if (tension > 0.25 && s16 % 2 === 0) hat(nextTime, 0.05 + tension * 0.08);
      if (tension > 0.65 && s16 % 2 === 1) hat(nextTime, 0.04);
      if (tension < 0.3 && (s16 === 6 || s16 === 14) && Math.random() < 0.5) {
        pluck(nextTime, [440, 523.25, 659.25, 587.33][(Math.random() * 4) | 0], 0.05);
      }
      nextTime += sixteenth;
      step++;
    }
  }

  return {
    start() {
      if (playing) return;
      playing = true;
      padOsc.forEach((o) => o.start());
      calmOsc.forEach((o) => o.start());
      nextTime = ctx.currentTime + 0.1;
      timer = setInterval(schedule, 50);
    },
    setTension(v) {
      tension = Math.max(0, Math.min(1, v));
      const now = ctx.currentTime;
      padGain.gain.setTargetAtTime(tension > 0.3 ? (tension - 0.3) * 0.12 : 0, now, 0.4);
      padFilter.frequency.setTargetAtTime(300 + tension * 2200, now, 0.4);
      calmGain.gain.setTargetAtTime((1 - tension) * 0.035, now, 0.6);
    },
    setMuted(m) {
      musicBus.gain.setTargetAtTime(m ? 0 : 0.55, ctx.currentTime, 0.1);
    },
    stop() {
      if (!playing) return;
      playing = false;
      clearInterval(timer);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      setTimeout(() => {
        padOsc.forEach((o) => o.stop());
        calmOsc.forEach((o) => o.stop());
        master.disconnect();
      }, 800);
    },
    // ── 音效 ──
    sfx(name) {
      const t = ctx.currentTime;
      if (name === 'alarm') {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(600, t);
        for (let i = 0; i < 4; i++) {
          o.frequency.linearRampToValueAtTime(1100, t + i * 0.5 + 0.25);
          o.frequency.linearRampToValueAtTime(600, t + i * 0.5 + 0.5);
        }
        g.gain.setValueAtTime(0.12, t);
        g.gain.linearRampToValueAtTime(0, t + 2);
        o.connect(g).connect(master);
        o.start(t);
        o.stop(t + 2);
      } else if (name === 'creak') {
        const src = ctx.createBufferSource();
        src.buffer = getNoise(ctx);
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.setValueAtTime(400, t);
        f.frequency.linearRampToValueAtTime(900, t + 0.4);
        f.Q.value = 12;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.5, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
        src.connect(f).connect(g).connect(master);
        src.start(t);
        src.stop(t + 0.5);
      } else if (name === 'lockpick') {
        [0, 0.08, 0.16].forEach((d) => pluck(t + d, 2000 + d * 4000, 0.08));
      } else if (name === 'coin') {
        pluck(t, 987.77, 0.1);
        pluck(t + 0.08, 1318.5, 0.1);
      } else if (name === 'success') {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => pluck(t + i * 0.12, f, 0.14));
      }
    },
  };
}
