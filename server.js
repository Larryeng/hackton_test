// 正式環境伺服器 (大會平台「隔離部署」用：npm start)
// - 提供 dist/ 裡建置好的網頁
// - 執行 api/ 裡的函式 (唯一會碰到金鑰的地方)
// - 監聽 0.0.0.0:$PORT，金鑰從環境變數讀取 (平台會自動注入 HAQUASO_AI_API_KEY)
// 只用 Node 內建模組，不需要額外套件。
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join, normalize, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, 'dist');

// 本機執行 npm start 時讀取 .env (不覆蓋平台已注入的變數)
const envFile = join(ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

const ROUTES = {
  'heist-report': () => import('./api/heist-report.js'),
  'github-commits': () => import('./api/github-commits.js'),
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

async function serveStatic(pathname, res) {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
  let file = join(DIST, rel);
  if (!file.startsWith(DIST)) {
    res.statusCode = 403;
    return res.end('forbidden');
  }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
  } catch {
    file = join(DIST, 'index.html'); // 找不到就回首頁
  }
  try {
    const data = await readFile(file);
    res.setHeader('Content-Type', MIME[extname(file)] || 'application/octet-stream');
    if (file.includes(`${join('dist', 'assets')}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.end(data);
  } catch {
    res.statusCode = 500;
    res.end('找不到 dist/，請先執行 npm run build');
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const m = url.pathname.match(/\/api\/([a-z0-9-]+)$/);
  if (m && ROUTES[m[1]]) {
    try {
      req.query = Object.fromEntries(url.searchParams);
      const mod = await ROUTES[m[1]]();
      return await mod.default(req, res);
    } catch (err) {
      console.error('[server]', err.message);
      res.statusCode = 500;
      return res.end(JSON.stringify({ error: 'server error' }));
    }
  }
  return serveStatic(url.pathname, res);
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, '0.0.0.0', () => {
  console.log(`專注小偷已啟動：http://localhost:${port}`);
  console.log(`AI 戰報：${process.env.HAQUASO_AI_API_KEY ? '使用官方 AI API' : '未設定 HAQUASO_AI_API_KEY，改用內建模板'}`);
});
