// 鏡頭感測：偵測「人在不在座位上」與「手上有沒有手機」。
// 全部在瀏覽器本地執行 (MediaPipe)，影像不會上傳到任何伺服器。
import { FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';

// wasm 版本必須和 package.json 裡 @mediapipe/tasks-vision 的版本一致
const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

const INTERVAL_MS = 400; // 每秒約 2.5 次，手機上也不會太燙
const HISTORY = 6;

async function createDetector() {
  const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
  const base = {
    runningMode: 'VIDEO',
    scoreThreshold: 0.35,
    maxResults: 5,
    categoryAllowlist: ['person', 'cell phone'],
  };
  try {
    return await ObjectDetector.createFromOptions(vision, {
      ...base,
      baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
    });
  } catch {
    return await ObjectDetector.createFromOptions(vision, {
      ...base,
      baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
    });
  }
}

export async function startCamera(videoEl, overlayEl) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  videoEl.srcObject = stream;
  videoEl.muted = true;
  videoEl.playsInline = true;
  await videoEl.play();

  const detector = await createDetector();
  const personHist = [];
  const phoneHist = [];
  let lastTs = -1;
  let lastDetections = [];
  const state = { ready: true, person: true, phone: false, awayFor: 0 };
  let lastTick = performance.now();

  const ctx = overlayEl?.getContext('2d');

  function drawOverlay() {
    if (!ctx || !videoEl.videoWidth) return;
    overlayEl.width = videoEl.videoWidth;
    overlayEl.height = videoEl.videoHeight;
    ctx.clearRect(0, 0, overlayEl.width, overlayEl.height);
    ctx.lineWidth = 3;
    ctx.font = '16px sans-serif';
    for (const d of lastDetections) {
      const b = d.boundingBox;
      if (!b) continue;
      const name = d.categories[0]?.categoryName;
      ctx.strokeStyle = name === 'cell phone' ? '#ff5d5d' : '#5dd6a0';
      ctx.strokeRect(b.originX, b.originY, b.width, b.height);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillText(name === 'cell phone' ? '手機' : '你', b.originX + 4, b.originY + 18);
    }
  }

  const timer = setInterval(() => {
    if (videoEl.readyState < 2) return;
    let ts = performance.now();
    if (ts <= lastTs) ts = lastTs + 1;
    lastTs = ts;
    let result;
    try {
      result = detector.detectForVideo(videoEl, ts);
    } catch {
      return;
    }
    lastDetections = result.detections || [];
    const names = lastDetections.map((d) => d.categories[0]?.categoryName);
    personHist.push(names.includes('person'));
    phoneHist.push(names.includes('cell phone'));
    if (personHist.length > HISTORY) personHist.shift();
    if (phoneHist.length > HISTORY) phoneHist.shift();

    // 平滑處理：避免單一幀誤判
    state.person = personHist.some(Boolean);
    state.phone = phoneHist.filter(Boolean).length >= 2;

    const now = performance.now();
    const dt = (now - lastTick) / 1000;
    lastTick = now;
    state.awayFor = state.person ? 0 : state.awayFor + dt;
    drawOverlay();
  }, INTERVAL_MS);

  return {
    getState: () => ({ ...state }),
    stop() {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      try {
        detector.close();
      } catch {}
      videoEl.srcObject = null;
    },
  };
}
