import { LEVEL_LAST_BOOTED_KEY, LEVEL_STORAGE_KEY } from '../world/LevelCatalog.ts';
import { validateAndMigrateSaveGame } from '../schemas/index.ts';
import type { IndexedDbStore } from './IndexedDbStore.ts';

/** Slot 1 is the original save, under its original key, so nothing has to move. */
export const SLOT_COUNT = 4;
const ACTIVE_KEY = 'dr-save-slot';
const levelKey = (slot: number) => `dr-slot-level:${slot}`;

export const slotKey = (slot: number) => (slot === 1 ? 'primary-save' : `save-slot-${slot}`);

export function activeSlot(): number {
  const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(ACTIVE_KEY);
  const slot = Number(raw);
  return Number.isInteger(slot) && slot >= 1 && slot <= SLOT_COUNT ? slot : 1;
}

export interface SlotSummary {
  slot: number;
  occupied: boolean;
  credits: number | null;
  savedAtIso: string | null;
}

export async function listSlots(store: IndexedDbStore): Promise<SlotSummary[]> {
  return Promise.all(
    Array.from({ length: SLOT_COUNT }, async (_, i) => {
      const slot = i + 1;
      const raw = await store.get<unknown>(slotKey(slot));
      const backup = await store.get<unknown>(`${slotKey(slot)}:backup`);
      const game = validateAndMigrateSaveGame(raw) ?? validateAndMigrateSaveGame(backup);
      return {
        slot,
        // Anything stored counts, even if damaged: a new game must not write over it.
        occupied: raw !== null || backup !== null,
        credits: game?.credits ?? null,
        savedAtIso: game?.savedAtIso ?? null,
      };
    }),
  );
}

export async function freeSlot(store: IndexedDbStore): Promise<number | null> {
  return (await listSlots(store)).find((s) => !s.occupied && s.slot !== activeSlot())?.slot ?? null;
}

/**
 * Points the next boot at another slot; reload the page afterwards. The region
 * is kept outside the save file, so it is stored and restored per slot here.
 */
/** A `?level=` left in the address would override the region of the slot being opened. */
export function slotSwitchAddress(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('level');
  url.hash = '';
  return url.toString();
}

export function switchToSlot(slot: number, currentLevelId: string): void {
  const storage = window.localStorage;
  storage.setItem(levelKey(activeSlot()), currentLevelId);
  const level = storage.getItem(levelKey(slot)) ?? 'himalayan-pass';
  storage.setItem(LEVEL_STORAGE_KEY, level);
  storage.setItem(LEVEL_LAST_BOOTED_KEY, level);
  storage.setItem(ACTIVE_KEY, String(slot));
}
