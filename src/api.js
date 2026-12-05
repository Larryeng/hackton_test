// 呼叫自家伺服器的 /api。前端永遠不直接碰 API key。

export async function fetchHeistReport(stats) {
  try {
    const r = await fetch('api/heist-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(stats),
    });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } catch {
    return null;
  }
}

export async function fetchCommits(repo, sinceIso, author) {
  const q = new URLSearchParams({ repo, since: sinceIso });
  if (author) q.set('author', author);
  const r = await fetch(`api/github-commits?${q}`);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}
