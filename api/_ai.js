// 呼叫黑客松官方 AI API (OpenAI 相容格式)。
// 金鑰只從環境變數讀取：本機放在 .env，部署到大會平台時平台會自動注入，同一份程式碼不用改。
//
//   HAQUASO_AI_API_KEY   金鑰 (vck-...)，平台部署時自動注入
//   HAQUASO_AI_BASE_URL  預設 https://code.vito1317.com/v1
//   HAQUASO_AI_MODEL     預設 gemma-4

export function aiConfig() {
  return {
    key: process.env.HAQUASO_AI_API_KEY || process.env.OPENAI_API_KEY || '',
    base: (process.env.HAQUASO_AI_BASE_URL || process.env.OPENAI_BASE_URL || 'https://code.vito1317.com/v1').replace(/\/+$/, ''),
    model: process.env.HAQUASO_AI_MODEL || 'gemma-4',
  };
}

export async function callAI(prompt, { maxTokens = 400, timeoutMs = 30_000 } = {}) {
  const { key, base, model } = aiConfig();
  if (!key) throw new Error('沒有設定 HAQUASO_AI_API_KEY');

  // 官方規定每隊同時只能跑 1 個請求，平台忙碌時會排隊；等太久就放棄，改用內建模板
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const r = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: controller.signal,
    });
    if (r.status === 429) throw new Error('AI API 忙碌中 (429)');
    if (!r.ok) throw new Error(`AI API 回應 ${r.status}`);
    const data = await r.json();
    return (data.choices?.[0]?.message?.content || '').trim();
  } finally {
    clearTimeout(timer);
  }
}
