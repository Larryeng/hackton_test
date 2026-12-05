// npm install 時自動執行：把 git hooks 指向 .githooks/，讓每次 commit 前都跑密鑰檢查。
import { execSync } from 'node:child_process';
import { chmodSync } from 'node:fs';

try {
  chmodSync('.githooks/pre-commit', 0o755); // macOS/Linux 需要執行權限 (Windows 會忽略)
} catch {}

try {
  execSync('git rev-parse --is-inside-work-tree', { stdio: 'ignore' });
  execSync('git config core.hooksPath .githooks', { stdio: 'ignore' });
  console.log('[setup-hooks] 已啟用 pre-commit 密鑰檢查。');
} catch {
  console.log('[setup-hooks] 還不是 git repo；git init 之後再執行一次 npm install 即可啟用密鑰檢查。');
}
