/** Shown only while a new version is waiting for the player. */
import React, { useEffect, useState } from 'react';
import {
  applySwUpdate,
  getSwUpdateState,
  subscribeSwUpdate,
  type SwUpdateBlock,
} from '../../pwa/registerServiceWorker.ts';

const BLOCKED: Record<SwUpdateBlock | 'save-failed', string> = {
  'no-update': 'There is no update to apply.',
  driving: 'Pause or return to the main menu first.',
  'other-tab-driving': 'Another tab of the game is in a drive. Pause it first.',
  'save-failed': 'The game could not be saved, so nothing was changed.',
};

export const UpdateCard: React.FC<{ onSaveNow?: () => void | Promise<void> }> = ({ onSaveNow }) => {
  const [state, setState] = useState(getSwUpdateState);
  const [blocked, setBlocked] = useState<string | null>(null);

  useEffect(() => subscribeSwUpdate(() => setState(getSwUpdateState())), []);

  if (state === 'none') return null;
  return (
    <section className="dr-card" data-testid="storage-update">
      <div className="dr-menu-section-label">Game Update</div>
      <div className="dr-toggle-row">
        <div>
          <div className="dr-setting-label">A new version is ready</div>
          <div className="dr-setting-desc">
            {blocked ?? 'Your game is saved, then the page reloads. Otherwise it takes over at the next start.'}
          </div>
        </div>
        <button
          type="button"
          className="dr-btn dr-btn-primary dr-btn-sm"
          data-testid="storage-apply-update"
          onClick={async () => {
            const result = await applySwUpdate(async () => onSaveNow?.());
            setBlocked(result.applied ? 'Updating…' : BLOCKED[result.reason]);
          }}
        >
          Update Now
        </button>
      </div>
    </section>
  );
};
