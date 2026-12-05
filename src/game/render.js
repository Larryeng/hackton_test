// Canvas 畫面：側視角的金庫走廊。全部用程式繪製，不需要任何圖片素材。
// 以 360 高的虛擬座標繪製，再依畫面高度縮放，任何螢幕比例都能用。

const VH = 360;
const FLOOR = 292;
const LEVEL = 3400; // 走廊總長 (虛擬單位)
const VAULT_X = 3300;
const GUARDS = [520, 1150, 1780, 2420, 3000];

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0;
  let H = 0;
  let scale = 1;
  let offsetY = 0;
  let vw = 640;
  let shownX = 0;
  let t = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(rect.width * dpr));
    H = Math.max(1, Math.round(rect.height * dpr));
    canvas.width = W;
    canvas.height = H;
    // 直式手機畫面窄：改以寬度縮放 (至少看得到 520 單位寬)，場景貼齊底部
    scale = Math.min(H / VH, W / 520);
    vw = W / scale;
    offsetY = H - VH * scale;
  }
  resize();
  new ResizeObserver(resize).observe(canvas);

  function draw(game, dt) {
    t += dt;
    const s = game.state;
    const targetX = Math.min(game.progress(), 1) * VAULT_X;
    shownX += (targetX - shownX) * Math.min(1, dt * 3); // 被抓時平滑往回退
    const thiefScreenX = vw * 0.32;
    const cam = shownX - thiefScreenX;

    // 場景上方多出來的空間 (直式手機) 填滿夜色
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#070a14';
    ctx.fillRect(0, 0, W, H);
    ctx.setTransform(scale, 0, 0, scale, 0, offsetY);

    // 背景 (直式畫面時往上延伸到畫面頂端)
    const top = -offsetY / scale;
    const g = ctx.createLinearGradient(0, top, 0, VH);
    g.addColorStop(0, '#070a14');
    g.addColorStop(1, '#141a2c');
    ctx.fillStyle = g;
    ctx.fillRect(0, top, vw, VH - top);

    // 後牆磚塊 (視差 0.5)
    ctx.strokeStyle = 'rgba(120,140,190,0.07)';
    ctx.lineWidth = 1;
    const bx = -((cam * 0.5) % 60);
    for (let row = Math.floor((top - 20) / 24) - 1; row < 11; row++) {
      const y = 20 + row * 24;
      const off = Math.abs(row) % 2 ? 30 : 0;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(vw, y);
      for (let x = bx - 60 + off; x < vw + 60; x += 60) {
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 24);
      }
      ctx.stroke();
    }

    // 吊燈
    for (let wx = 200; wx < LEVEL; wx += 420) {
      const x = wx - cam;
      if (x < -120 || x > vw + 120) continue;
      ctx.strokeStyle = '#2a3150';
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, 46);
      ctx.stroke();
      const glow = ctx.createRadialGradient(x, 52, 2, x, 52, 90);
      glow.addColorStop(0, 'rgba(255,214,140,0.30)');
      glow.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 90, -40, 180, 190);
      ctx.fillStyle = '#ffd68c';
      ctx.beginPath();
      ctx.arc(x, 50, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 柱子
    for (let wx = 0; wx < LEVEL; wx += 280) {
      const x = wx - cam;
      if (x < -40 || x > vw + 40) continue;
      ctx.fillStyle = '#1b2238';
      ctx.fillRect(x - 14, Math.min(60, top), 28, FLOOR - Math.min(60, top));
      if (top >= 0) {
        ctx.fillStyle = '#232b47';
        ctx.fillRect(x - 18, 56, 36, 8);
      }
    }

    // 地板
    ctx.fillStyle = '#0d111d';
    ctx.fillRect(0, FLOOR, vw, VH - FLOOR);
    ctx.fillStyle = '#2b3355';
    ctx.fillRect(0, FLOOR, vw, 2);

    // 金幣
    for (let wx = 160; wx < VAULT_X - 60; wx += 150) {
      if (wx < shownX) continue;
      const x = wx - cam;
      if (x < -10 || x > vw + 10) continue;
      const bob = Math.sin(t * 3 + wx) * 2;
      ctx.fillStyle = '#f5c542';
      ctx.beginPath();
      ctx.ellipse(x, FLOOR - 10 + bob, 5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff1b8';
      ctx.fillRect(x - 1, FLOOR - 14 + bob, 2, 5);
    }

    // 金庫門
    const vx = VAULT_X + 40 - cam;
    if (vx > -120 && vx < vw + 120) drawVault(vx, s.status === 'done');

    // 警衛
    const alert = s.status === 'hiding' || s.status === 'caught';
    let nearest = null;
    let best = Infinity;
    for (const gx of GUARDS) {
      const d = Math.abs(gx - shownX);
      if (d < best) {
        best = d;
        nearest = gx;
      }
    }
    for (const gx of GUARDS) {
      const patrol = Math.sin(t * 0.4 + gx) * 40;
      const x = gx + patrol - cam;
      if (x < -200 || x > vw + 200) continue;
      const watching = alert && gx === nearest;
      drawGuard(x, gx, watching, thiefScreenX, s);
    }

    // 小偷
    drawThief(thiefScreenX, s);

    // 懷疑值高時畫面泛紅
    if (s.suspicion > 40) {
      const a = Math.min(0.45, ((s.suspicion - 40) / 60) * 0.45);
      const v = ctx.createRadialGradient(vw / 2, VH / 2, VH * 0.3, vw / 2, VH / 2, vw * 0.7);
      v.addColorStop(0, 'rgba(255,40,60,0)');
      v.addColorStop(1, `rgba(255,40,60,${a})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, top, vw, VH - top);
    }
    if (s.status === 'caught' && Math.floor(t * 6) % 2 === 0) {
      ctx.fillStyle = 'rgba(255,60,60,0.12)';
      ctx.fillRect(0, top, vw, VH - top);
    }
  }

  function drawVault(x, open) {
    ctx.fillStyle = '#1f2640';
    ctx.fillRect(x - 70, 70, 140, FLOOR - 70);
    ctx.fillStyle = open ? '#000' : '#5b6488';
    ctx.beginPath();
    ctx.arc(x, 170, 62, 0, Math.PI * 2);
    ctx.fill();
    if (open) {
      const glow = ctx.createRadialGradient(x, 170, 5, x, 170, 70);
      glow.addColorStop(0, 'rgba(255,210,90,0.9)');
      glow.addColorStop(1, 'rgba(255,210,90,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, 170, 70, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5b6488';
      ctx.beginPath();
      ctx.ellipse(x + 78, 170, 14, 62, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#8b94bb';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, 170, 46, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.translate(x, 170);
      ctx.rotate(t * 0.3);
      for (let i = 0; i < 3; i++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.fillStyle = '#c2c8e0';
        ctx.fillRect(-3, -40, 6, 30);
      }
      ctx.restore();
      ctx.fillStyle = '#c2c8e0';
      ctx.beginPath();
      ctx.arc(x, 170, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawGuard(x, seed, watching, thiefX, s) {
    const facing = watching ? Math.sign(thiefX - x) || -1 : Math.sin(t * 0.4 + seed) > 0 ? 1 : -1;
    // 手電筒光錐
    const handY = FLOOR - 52;
    let ang;
    if (watching) {
      ang = Math.atan2(FLOOR - 30 - handY, thiefX - x);
    } else {
      ang = (facing > 0 ? 0 : Math.PI) + (facing > 0 ? 1 : -1) * (0.35 + Math.sin(t * 1.3 + seed) * 0.2);
    }
    const len = watching ? Math.hypot(thiefX - x, 40) + 30 : 170;
    const spread = 0.22;
    ctx.fillStyle = watching
      ? s.status === 'caught'
        ? 'rgba(255,70,70,0.35)'
        : 'rgba(255,170,80,0.28)'
      : 'rgba(255,240,170,0.14)';
    ctx.beginPath();
    ctx.moveTo(x + facing * 10, handY);
    ctx.lineTo(x + facing * 10 + Math.cos(ang - spread) * len, handY + Math.sin(ang - spread) * len);
    ctx.lineTo(x + facing * 10 + Math.cos(ang + spread) * len, handY + Math.sin(ang + spread) * len);
    ctx.closePath();
    ctx.fill();

    // 身體
    ctx.fillStyle = '#2d3a63';
    ctx.fillRect(x - 11, FLOOR - 70, 22, 44);
    ctx.fillStyle = '#1c2442';
    ctx.fillRect(x - 10, FLOOR - 26, 8, 26);
    ctx.fillRect(x + 2, FLOOR - 26, 8, 26);
    ctx.fillStyle = '#e8c8a8';
    ctx.beginPath();
    ctx.arc(x, FLOOR - 80, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#16203d';
    ctx.fillRect(x - 12, FLOOR - 92, 24, 7);
    ctx.fillRect(x - 4 + facing * 6, FLOOR - 87, 12, 3);
    ctx.fillStyle = '#ffe9a0';
    ctx.fillRect(x + facing * 10 - 3, handY - 3, 6, 6);

    if (watching) {
      ctx.fillStyle = s.status === 'caught' ? '#ff4d5e' : '#ffb347';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(s.status === 'caught' ? '!' : '?', x, FLOOR - 104 + Math.sin(t * 8) * 2);
    }
  }

  function drawThief(x, s) {
    const crouch = s.status === 'hiding' || s.status === 'caught';
    const moving = s.status === 'sneaking';
    const h = crouch ? 0.72 : 1;
    const swing = moving ? Math.sin(s.walkPhase * 7) * 7 : 0;
    const base = FLOOR;
    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(x, base + 2, 18, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // 腿
    ctx.strokeStyle = '#11131c';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, base - 26 * h);
    ctx.lineTo(x + swing, base - 2);
    ctx.moveTo(x, base - 26 * h);
    ctx.lineTo(x - swing, base - 2);
    ctx.stroke();
    // 身體
    ctx.fillStyle = s.status === 'caught' ? '#5a1e26' : '#1a1d2b';
    ctx.beginPath();
    ctx.roundRect(x - 12, base - 62 * h, 24, 38 * h, 6);
    ctx.fill();
    // 背包
    ctx.fillStyle = '#6b4f2a';
    ctx.beginPath();
    ctx.roundRect(x - 22, base - 58 * h, 12, 24 * h, 4);
    ctx.fill();
    // 頭與面罩
    const hy = base - 72 * h;
    ctx.fillStyle = '#1a1d2b';
    ctx.beginPath();
    ctx.arc(x + 2, hy, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8c8a8';
    ctx.fillRect(x - 4, hy - 3, 16, 6);
    ctx.fillStyle = '#000';
    ctx.fillRect(x + 2, hy - 1, 3, 3);
    ctx.fillRect(x + 8, hy - 1, 3, 3);
    if (s.status === 'done') {
      ctx.fillStyle = '#f5c542';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('$', x - 16, hy - 16 + Math.sin(t * 6) * 3);
    }
  }

  return { draw, resize };
}
