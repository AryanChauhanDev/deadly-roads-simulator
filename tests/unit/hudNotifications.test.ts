import { describe, expect, it } from 'vitest';
import { NoticeQueue, type Notice } from '../../src/ui/hudNotifications.ts';

const n = (key: string, level: Notice['level'], text = key, persistent = false): Notice => ({ key, level, text, persistent });
const keys = (list: Notice[]) => list.map((x) => x.key);

describe('HUD notices', () => {
  it('orders by priority and caps the stack', () => {
    const q = new NoticeQueue();
    const list = q.select([n('a', 'info'), n('b', 'critical'), n('c', 'caution'), n('d', 'warning')], 0, 3);
    expect(keys(list)).toEqual(['b', 'd', 'c']);
  });

  it('shows one of two notices with the same text', () => {
    const q = new NoticeQueue();
    expect(keys(q.select([n('x', 'warning', 'Rockfall ahead'), n('y', 'caution', 'Rockfall ahead')], 0, 3))).toEqual(['x']);
  });

  it('expires passing messages and holds them back during the cooldown', () => {
    const q = new NoticeQueue();
    const msg = [n('a', 'info')];
    expect(q.select(msg, 0, 3)).toHaveLength(1);
    expect(q.select(msg, 5_000, 3)).toHaveLength(0);
    expect(q.select([], 6_000, 3)).toHaveLength(0);
    expect(q.select(msg, 10_000, 3)).toHaveLength(0);
    expect(q.select(msg, 20_000, 3)).toHaveLength(1);
  });

  it('keeps a condition that is still true, such as being off the cliff', () => {
    const q = new NoticeQueue();
    const off = [n('cliff', 'critical', 'Off the edge', true)];
    q.select(off, 0, 3);
    expect(keys(q.select(off, 60_000, 3))).toEqual(['cliff']);
  });

  it('hides what the player turned off but never critical ones', () => {
    const q = new NoticeQueue();
    const all = [n('a', 'info'), n('b', 'warning'), n('c', 'critical')];
    expect(keys(q.select(all, 0, 3, 'warnings'))).toEqual(['c', 'b']);
    expect(keys(q.select(all, 0, 3, 'critical'))).toEqual(['c']);
  });
});
