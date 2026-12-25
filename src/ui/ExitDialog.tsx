import { useEffect, useRef, useState } from 'react';
import { useModalFocusTrap } from './useModalFocusTrap.ts';

/**
 * Save-then-leave. A browser only lets a page close a window it opened itself (or an installed app),
 * so when closing is refused we say the progress is saved and the tab can be closed.
 */
export function ExitDialog({ onSave, onCancel }: { onSave: () => Promise<unknown>; onCancel: () => void }) {
  const [state, setState] = useState<'ask' | 'saving' | 'failed' | 'done'>('ask');
  const ref = useRef<HTMLDivElement>(null);
  useModalFocusTrap(true, ref);
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.code !== 'Escape') return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      onCancel();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [onCancel]);

  const leave = async () => {
    setState('saving');
    try {
      await onSave();
    } catch {
      setState('failed');
      return;
    }
    setState('done');
    window.close();
  };

  return (
    <div className="dr-exit" role="alertdialog" aria-modal="true" aria-label="Exit game" data-testid="exit-dialog" ref={ref}>
      <h2>{state === 'done' ? 'Progress saved' : 'Exit game?'}</h2>
      <p>
        {state === 'done'
          ? 'You can close this tab now.'
          : state === 'failed'
            ? 'Saving failed: browser storage is full or blocked. Your last save is unchanged.'
            : 'Your progress is saved first.'}
      </p>
      <div>
        {state !== 'done' && (
          <button type="button" className="dr-btn dr-btn-primary" data-testid="exit-confirm" disabled={state === 'saving'} onClick={() => void leave()}>
            {state === 'saving' ? 'Saving…' : state === 'failed' ? 'Try again' : 'Save and exit'}
          </button>
        )}
        <button type="button" className="dr-btn" data-testid="exit-cancel" autoFocus onClick={onCancel}>
          {state === 'done' ? 'Back to menu' : 'Stay'}
        </button>
      </div>
    </div>
  );
}
