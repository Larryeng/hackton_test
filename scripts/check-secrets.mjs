#!/usr/bin/env node
// 密鑰檢查：在 commit 前擋下 .env 檔與看起來像 API key 的字串。
// 用法：
//   node scripts/check-secrets.mjs          → 檢查 git 暫存區 (pre-commit hook 會自動跑)
//   node scripts/check-secrets.mjs --all    → 檢查整個專案的所有被追蹤/將被追蹤的檔案
import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const scanAll = process.argv.includes('--all');

function git(cmd) {
  try {
    return execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

if (git('rev-parse --is-inside-work-tree') === null) {
  console.log('[check-secrets] 這裡還不是 git repo，略過。');
  process.exit(0);
}

const list = scanAll
  ? git('ls-files --cached --others --exclude-standard -z')
  : git('diff --cached --name-only --diff-filter=ACMR -z');
const files = (list || '').split('\0').filter(Boolean);

const FORBIDDEN_FILE = /(^|\/)\.env(\.(?!example$)[^/]+)?$|\.pem$|\.key$/;
const SECRET_PATTERNS = [
  { name: '黑客松官方 AI API 金鑰 (vck-)', re: /\bvck-[A-Za-z0-9_\-]{12,}/ },
  { name: 'Anthropic API key', re: /sk-ant-[A-Za-z0-9_\-]{20,}/ },
  { name: 'OpenAI API key', re: /sk-(proj-)?[A-Za-z0-9]{32,}/ },
  { name: 'GitHub token', re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|github_pat_[A-Za-z0-9_]{40,}/ },
  { name: 'Google API key', re: /AIza[0-9A-Za-z_\-]{35}/ },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: '前端變數裡的密鑰 (VITE_*KEY/TOKEN/SECRET)', re: /VITE_[A-Z0-9_]*(KEY|TOKEN|SECRET)\s*=\s*\S+/ },
];

const problems = [];
for (const file of files) {
  if (FORBIDDEN_FILE.test(file)) {
    problems.push(`${file}：這個檔案不應該被上傳 (環境變數或私鑰檔)`);
    continue;
  }
  if (!existsSync(file) || file.startsWith('node_modules/') || file === 'scripts/check-secrets.mjs') continue;
  let text;
  try {
    const buf = readFileSync(file);
    if (buf.length > 2_000_000 || buf.includes(0)) continue; // 略過大型與二進位檔
    text = buf.toString('utf8');
  } catch {
    continue;
  }
  text.split(/\r?\n/).forEach((line, i) => {
    for (const { name, re } of SECRET_PATTERNS) {
      if (re.test(line)) problems.push(`${file}:${i + 1}：疑似 ${name}`);
    }
  });
}

if (problems.length) {
  console.error('\n✋ [check-secrets] 偵測到可能的密鑰，已阻止這次 commit：\n');
  for (const p of problems) console.error('  - ' + p);
  console.error('\n請把 key 移到 .env (已被 .gitignore 排除)，再用 git rm --cached <檔案> 取消追蹤。\n');
  process.exit(1);
}
console.log(`[check-secrets] 通過，檢查了 ${files.length} 個檔案。`);
