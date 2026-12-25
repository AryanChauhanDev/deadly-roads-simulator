import { useEffect, useRef } from 'react';
import { playUiSound } from '../audio/UiAudioSystem.ts';
import { IconHazard } from './Icons.tsx';
import { NoticeQueue, type Notice } from './hudNotifications.ts';
import type { HudPreferences } from './hudPreferences.ts';

export interface HudNotice extends Notice {
  testId: string;
  detail?: string;
  action?: { label: string; testId: string; onClick: () => void };
}

const MAX_NOTICES = 3;

/** Compact left-hand stack under the objective card; the middle of the road stays clear. */
export function HudNotices({ notices, prefs, cab }: { notices: HudNotice[]; prefs: HudPreferences; cab: boolean }) {
  const queue = useRef(new NoticeQueue());
  const heard = useRef<string[]>([]);
  const shown = queue.current.select(notices, performance.now(), MAX_NOTICES, prefs.noticeFilter);
  const urgent = shown.filter((n) => n.level === 'warning' || n.level === 'critical');
  const signature = urgent.map((n) => `${n.key}:${n.level}`).join('|');

  useEffect(() => {
    const keys = signature ? signature.split('|') : [];
    const fresh = keys.filter((key) => !heard.current.includes(key));
    heard.current = keys;
    if (fresh.length === 0) return;
    playUiSound('warning');
    if (prefs.noticeHaptics && fresh.some((key) => key.endsWith(':critical'))) navigator.vibrate?.(120);
  }, [signature, prefs.noticeHaptics]);

  return (
    <div
      className={`dr-notices${cab ? ' is-cab' : ''}`}
      style={{ zoom: prefs.noticeScale, opacity: prefs.noticeOpacity }}
      data-testid="hud-notices"
      aria-live="polite"
    >
      {shown.map((n) => (
        <div key={n.key} className={`dr-note is-${n.level}`} data-testid={n.testId} role={n.level === 'critical' ? 'alert' : 'status'}>
          {n.level !== 'info' && <IconHazard size={12} />}
          <span className="dr-note-text">
            {n.text}
            {n.detail && <small> · {n.detail}</small>}
          </span>
          {n.action && (
            <button type="button" className="dr-note-action" data-testid={n.action.testId} onClick={n.action.onClick}>
              {n.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
