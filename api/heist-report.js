// POST /api/heist-report
// 根據這次的專注數據，產生一段小偷行動戰報。
// 有設定 HAQUASO_AI_API_KEY (黑客松官方 AI API) 就用 AI 寫；沒有就用內建模板，遊戲照樣能玩。
import { sendJson, readJson, rateLimited } from './_lib.js';
import { callAI, aiConfig } from './_ai.js';

const clampInt = (v, min, max) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));

function templateReport(s) {
  const mins = Math.round(s.focusedSec / 60);
  if (!s.success) {
    return `今晚的行動在第 ${mins} 分鐘喊停。小偷縮在通風管裡等警衛走遠，最後空手溜回藏身處。被發現 ${s.caught} 次不算什麼，金庫還在，明晚再來。`;
  }
  const lines = [
    `小偷貼著牆緩緩前進，整整 ${mins} 分鐘沒有一點聲響。`,
    s.caught === 0
      ? '警衛的手電筒一次都沒有掃到他，乾淨俐落。'
      : `途中被手電筒照到 ${s.caught} 次，他屏住呼吸，等光線移開才繼續動。`,
    s.commits > 0 ? `靠著 ${s.commits} 支新打造的開鎖器，金庫門比預期更快打開。` : '',
    `最後帶著 ${s.loot} 枚金幣消失在夜色裡。`,
  ];
  return lines.filter(Boolean).join('');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST only' });
  if (rateLimited(req, 10)) return sendJson(res, 429, { error: 'too many requests' });

  let body;
  try {
    body = await readJson(req);
  } catch {
    return sendJson(res, 400, { error: 'bad json' });
  }

  // 只接受數字，避免有人把 prompt 塞進來
  const stats = {
    success: Boolean(body.success),
    focusedSec: clampInt(body.focusedSec, 0, 6 * 3600),
    elapsedSec: clampInt(body.elapsedSec, 0, 8 * 3600),
    caught: clampInt(body.caught, 0, 999),
    phoneSec: clampInt(body.phoneSec, 0, 8 * 3600),
    awaySec: clampInt(body.awaySec, 0, 8 * 3600),
    noiseSec: clampInt(body.noiseSec, 0, 8 * 3600),
    loot: clampInt(body.loot, 0, 100000),
    commits: clampInt(body.commits, 0, 999),
  };

  if (!aiConfig().key) return sendJson(res, 200, { source: 'template', text: templateReport(stats) });

  const prompt = `你是一款叫「專注小偷」的遊戲的旁白。玩家在現實中專心工作，遊戲裡的小偷就潛入金庫；玩家分心(滑手機、離開座位、太吵)，警衛就會起疑。
請根據以下數據，用繁體中文寫一段 80 到 120 字的行動戰報，語氣像黑色電影旁白，幽默但不嘲諷玩家，不要用 emoji，不要列點，不要重複列出數字清單。
- 行動結果：${stats.success ? '成功打開金庫' : '中途撤退'}
- 專注時間：${Math.round(stats.focusedSec / 60)} 分鐘 (總經過 ${Math.round(stats.elapsedSec / 60)} 分鐘)
- 被警衛發現：${stats.caught} 次
- 看手機累計：${stats.phoneSec} 秒；離開座位：${stats.awaySec} 秒；製造噪音：${stats.noiseSec} 秒
- 帶走金幣：${stats.loot} 枚
- 寫程式 commit 換來的開鎖器：${stats.commits} 支`;

  try {
    const text = (await callAI(prompt)).replace(/[*#>`]/g, '').trim(); // 去掉模型偶爾加上的 Markdown 符號
    if (!text) throw new Error('empty');
    return sendJson(res, 200, { source: 'ai', text });
  } catch (err) {
    console.error('[heist-report]', err.message); // 不印出 key
    return sendJson(res, 200, { source: 'template', text: templateReport(stats) });
  }
}
