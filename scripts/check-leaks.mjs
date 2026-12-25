// Fails when a generated report, local path or credential is about to be committed.
// Usage: node scripts/check-leaks.mjs [--staged]
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const BLOCKED_PATH = /(^|\/)(\.vitest|test-results|playwright-report|coverage)\/|^tests\/artifacts\/|(^|\/)\.env(\.(?!example$)[\w.-]+)?$|\.(pem|key|p12|pfx)$/;
const CONTENT = [
  ['local home folder path', /(\/Users\/|\/home\/(?!runner\b)|[A-Z]:\\Users\\)[A-Za-z0-9_.-]+/],
  ['access token', /gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{40,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35}|sk-[A-Za-z0-9_-]{40,}/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

export function findLeaks(path, content) {
  if (BLOCKED_PATH.test(path)) return ['generated or local-only file'];
  return CONTENT.filter(([, re]) => re.test(content)).map(([name]) => name);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const staged = process.argv.includes('--staged');
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  const list = staged ? git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z') : git('ls-files', '-z');
  let failed = 0;
  for (const path of list.split('\0').filter(Boolean)) {
    // Read from the index, so what is checked is what gets committed.
    for (const leak of findLeaks(path, git('show', `:${path}`))) {
      console.error(`${path}: ${leak}`); // never print the matched value
      failed++;
    }
  }
  if (failed) process.exit(1);
}
