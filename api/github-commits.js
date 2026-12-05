// GET /api/github-commits?repo=owner/name&since=ISO時間
// 回傳這段專注期間內 repo 新增的 commit 數。每個 commit 在遊戲裡換成一支「開鎖器」。
// GITHUB_TOKEN 只在伺服器端使用；公開 repo 沒有 token 也能查 (速率上限較低)。
import { sendJson, getQuery, rateLimited } from './_lib.js';

const REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'GET only' });
  if (rateLimited(req, 30)) return sendJson(res, 429, { error: 'too many requests' });

  const { repo = '', since = '', author = '' } = getQuery(req);
  if (!REPO_RE.test(repo)) return sendJson(res, 400, { error: 'repo 格式要是 owner/name' });
  const sinceDate = new Date(since);
  if (Number.isNaN(sinceDate.getTime())) return sendJson(res, 400, { error: 'since 不是合法時間' });

  const params = new URLSearchParams({ since: sinceDate.toISOString(), per_page: '100' });
  if (/^[A-Za-z0-9-]{1,39}$/.test(author)) params.set('author', author);

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'focus-thief-game',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/commits?${params}`, { headers });
    if (r.status === 404) return sendJson(res, 404, { error: '找不到 repo (私人 repo 需要在 .env 設定 GITHUB_TOKEN)' });
    if (r.status === 409) return sendJson(res, 200, { count: 0, commits: [] }); // 空 repo
    if (!r.ok) return sendJson(res, 502, { error: `GitHub 回應 ${r.status}` });
    const list = await r.json();
    const commits = list.slice(0, 20).map((c) => ({
      sha: c.sha.slice(0, 7),
      message: (c.commit?.message || '').split('\n')[0].slice(0, 80),
    }));
    return sendJson(res, 200, { count: list.length, commits });
  } catch (err) {
    console.error('[github-commits]', err.message);
    return sendJson(res, 502, { error: '連不到 GitHub' });
  }
}
