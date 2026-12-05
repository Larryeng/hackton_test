import { defineConfig, loadEnv } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// 本機開發時，讓 /api/* 直接執行 api/ 資料夾裡的函式 (和部署到 Vercel 時行為一致)。
// 金鑰從 .env 讀進 process.env，只存在伺服器端，不會被打包進前端。
function localApi() {
  return {
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        const match = url.pathname.match(/^\/api\/([a-z0-9-]+)$/);
        if (!match) return next();
        const file = resolve('api', `${match[1]}.js`);
        if (!existsSync(file)) return next();
        try {
          req.query = Object.fromEntries(url.searchParams);
          const mod = await import(pathToFileURL(file).href + `?t=${Date.now()}`);
          await mod.default(req, res);
        } catch (err) {
          console.error('[local-api]', err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: 'server error' }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // 第三個參數 '' 代表載入所有變數 (不只 VITE_ 開頭)，但只放進 Node 的 process.env，前端看不到
  const env = loadEnv(mode === 'https' ? 'development' : mode, process.cwd(), '');
  for (const [k, v] of Object.entries(env)) {
    if (process.env[k] === undefined) process.env[k] = v;
  }
  return {
    base: './', // 大會平台的網站預覽需要相對路徑
    plugins: [localApi(), ...(mode === 'https' ? [basicSsl()] : [])],
    server: { port: 5173 },
  };
});
