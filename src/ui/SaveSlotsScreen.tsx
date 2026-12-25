import React, { useEffect, useState } from 'react';
import { IndexedDbStore } from '../storage/IndexedDbStore.ts';
import { activeSlot, freeSlot, listSlots, type SlotSummary } from '../storage/saveSlots.ts';

/** New Game and Load Game. Nothing here overwrites or deletes a save. */
export const SaveSlotsScreen: React.FC<{ onSwitch: (slot: number) => Promise<void> }> = ({ onSwitch }) => {
  const [slots, setSlots] = useState<SlotSummary[]>([]);
  const [newSlot, setNewSlot] = useState<number | null>(null);
  const [pending, setPending] = useState<{ slot: number; isNew: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = activeSlot();

  useEffect(() => {
    const store = new IndexedDbStore();
    void Promise.all([listSlots(store), freeSlot(store)])
      .then(([list, free]) => {
        setSlots(list);
        setNewSlot(free);
      })
      .catch(() => setError('Your saves could not be read. Nothing was changed.'))
      .finally(() => void store.close());
  }, []);

  if (pending) {
    return (
      <div role="alertdialog" aria-label="Confirm">
        <p>
          {pending.isNew ? `Start a new game in slot ${pending.slot}?` : `Load slot ${pending.slot}?`} Your game in
          slot {current} is saved first and stays there.
        </p>
        <button type="button" className="dr-mm-item" data-testid="btn-slot-confirm"
          onClick={() => {
            void onSwitch(pending.slot).catch(() => {
              setPending(null);
              setError('The current game could not be saved, so nothing was changed.');
            });
          }}>
          {pending.isNew ? 'Start new game' : 'Load game'}
        </button>
        <button type="button" className="dr-mm-item" onClick={() => setPending(null)} autoFocus>Cancel</button>
      </div>
    );
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="dr-mm-item is-primary" data-testid="btn-new-game" disabled={newSlot === null}
        onClick={() => newSlot !== null && setPending({ slot: newSlot, isNew: true })}>
        New Game
      </button>
      {slots.length > 0 && newSlot === null && <p>All save slots are in use.</p>}
      {slots.filter((s) => s.occupied || s.slot === current).map((s) => (
        <button key={s.slot} type="button" className="dr-mm-item" data-testid={`btn-load-slot-${s.slot}`}
          disabled={s.slot === current} onClick={() => setPending({ slot: s.slot, isNew: false })}>
          Slot {s.slot}
          <small>
            {s.slot === current ? 'Playing now' : s.credits === null ? 'Damaged save' : `${s.credits.toLocaleString()} CR`}
            {s.savedAtIso ? ` · ${new Date(s.savedAtIso).toLocaleDateString()}` : ''}
          </small>
        </button>
      ))}
    </>
  );
};
