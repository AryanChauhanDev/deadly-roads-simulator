export type NoticeLevel = 'info' | 'caution' | 'warning' | 'critical';
export type NoticeFilter = 'all' | 'warnings' | 'critical';

export interface Notice {
  /** Stable per source, so a changing distance does not count as a new message. */
  key: string;
  level: NoticeLevel;
  text: string;
  /** Stays for as long as it is supplied: an ongoing danger, not a passing message. */
  persistent?: boolean;
}

const RANK: Record<NoticeLevel, number> = { info: 0, caution: 1, warning: 2, critical: 3 };
const TTL_MS: Record<NoticeLevel, number> = { info: 4000, caution: 6000, warning: 8000, critical: 10_000 };
const COOLDOWN_MS = 12_000;
const MIN_RANK: Record<NoticeFilter, number> = { all: 0, warnings: 2, critical: 3 };

export class NoticeQueue {
  private readonly firstShownMs = new Map<string, number>();

  select<T extends Notice>(notices: readonly T[], nowMs: number, max: number, filter: NoticeFilter = 'all'): T[] {
    const texts = new Set<string>();
    return [...notices]
      .sort((a, b) => RANK[b.level] - RANK[a.level])
      .filter((notice) => {
        if (RANK[notice.level] < MIN_RANK[filter] || texts.has(notice.text)) return false;
        texts.add(notice.text);
        if (notice.persistent) return true;
        // A worsening level counts as news and is shown again.
        const id = `${notice.key}:${notice.level}`;
        let since = this.firstShownMs.get(id);
        if (since === undefined || nowMs - since >= TTL_MS[notice.level] + COOLDOWN_MS) {
          this.firstShownMs.set(id, (since = nowMs));
        }
        return nowMs - since < TTL_MS[notice.level];
      })
      .slice(0, max);
  }
}
