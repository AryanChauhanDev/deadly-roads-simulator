import { describe, expect, it } from 'vitest';
// @ts-expect-error plain script, no types
import { findLeaks } from '../../scripts/check-leaks.mjs';

// Samples are assembled at run time so this file does not trip the check itself.
const home = ['', 'Users', 'someone', 'project'].join('/');

describe('leak check', () => {
  it('rejects generated reports and env files by path', () => {
    expect(findLeaks('.vitest/json/output.json', '{}')).toEqual(['generated or local-only file']);
    expect(findLeaks('.env.local', '')).toEqual(['generated or local-only file']);
    expect(findLeaks('playwright-report/index.html', '')).toEqual(['generated or local-only file']);
  });

  it('rejects local home paths, tokens and private keys in content', () => {
    expect(findLeaks('docs/a.md', `see ${home}`)).toEqual(['local home folder path']);
    expect(findLeaks('src/a.ts', 'ghp_' + 'a'.repeat(36))).toEqual(['access token']);
    expect(findLeaks('src/a.ts', '-----BEGIN RSA ' + 'PRIVATE KEY-----')).toEqual(['private key']);
  });

  it('passes ordinary source', () => {
    expect(findLeaks('src/a.ts', "const url = '/api/users/list';")).toEqual([]);
    expect(findLeaks('.env.example', 'KEY=')).toEqual([]);
  });
});
