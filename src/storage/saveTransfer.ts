/**
 * Saves as files. An import is only staged here; SaveManager.load() applies it
 * at the next start, so a game that is still running cannot write over it. The
 * save it replaces is kept and can be restored the same way.
 */
import { SAVE_SCHEMA_VERSION, validateAndMigrateSaveGame, type SaveGameV1 } from '../schemas/index.ts';
import { APP_VERSION } from '../version.ts';
import { isLevelId, LEVEL_LAST_BOOTED_KEY, LEVEL_STORAGE_KEY } from '../world/LevelCatalog.ts';
import type { IndexedDbStore } from './IndexedDbStore.ts';
import { slotKey } from './saveSlots.ts';

const FORMAT = 'deadly-roads-save';
const FORMAT_VERSION = 1;
/** Real saves are a few kilobytes. */
export const SAVE_FILE_MAX_BYTES = 5 * 1024 * 1024;

const pendingKey = (saveKey: string) => `${saveKey}:import-pending`;
const previousKey = (saveKey: string) => `${saveKey}:before-import`;

/**
 * These records carry no date, so an old copy left in the database would beat a
 * newer one in the store's localStorage fallback. Remove it before writing.
 */
async function replace(store: IndexedDbStore, key: string, value: unknown): Promise<void> {
  await store.delete(key);
  await store.put(key, value);
}

const sameProgress = (a: unknown, b: SaveGameV1): boolean =>
  JSON.stringify({ ...(a as object), savedAtIso: '' }) === JSON.stringify({ ...b, savedAtIso: '' });

/** A save and the region it belongs to, which is stored outside the save. */
export interface SaveWithRegion {
  save: SaveGameV1;
  levelId: string;
}

export type ParsedSaveFile =
  | ({ ok: true } & SaveWithRegion)
  | { ok: false; reason: 'foreign' | 'damaged' | 'newer'; message: string };

interface Staged {
  save?: unknown;
  levelId?: string;
  previousLevelId?: string;
}

/** FNV-1a: finds a truncated or hand-altered file. It is not a signature. */
function checksum(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function serializeSaveFile(save: SaveGameV1, levelId: string): string {
  return JSON.stringify({
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    appVersion: APP_VERSION,
    exportedAtIso: new Date().toISOString(),
    levelId,
    checksum: checksum(JSON.stringify(save)),
    save,
  });
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The loader fills missing fields with a new game's values, which suits old
 * saves. A file must carry the progress itself, or an import would erase it.
 */
function carriesProgress(save: unknown): boolean {
  if (!isObject(save)) return false;
  const { credits, selectedVehicleId, playerPose, vehicleCustomizations, completedMissionIds, bestMissionRatings } =
    save;
  return (
    Number.isFinite(credits) &&
    typeof selectedVehicleId === 'string' &&
    isObject(playerPose) &&
    isObject(playerPose.worldPos) &&
    isObject(vehicleCustomizations) &&
    Object.values(vehicleCustomizations).every(isObject) &&
    Array.isArray(completedMissionIds) &&
    completedMissionIds.every((id) => typeof id === 'string') &&
    isObject(bestMissionRatings)
  );
}

export function parseSaveFile(text: string): ParsedSaveFile {
  const foreign = { ok: false, reason: 'foreign', message: 'This is not a Deadly Roads save file.' } as const;
  const damaged = {
    ok: false,
    reason: 'damaged',
    message: 'This save file is damaged or was altered. Nothing was changed.',
  } as const;
  const newer = {
    ok: false,
    reason: 'newer',
    message: 'This save was made by a newer version of the game. Update the game, then import it.',
  } as const;

  if (text.length > SAVE_FILE_MAX_BYTES) return foreign;
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    // Cut off part way through, it still starts like a save file.
    return text.trimStart().startsWith(`{"format":"${FORMAT}"`) ? damaged : foreign;
  }
  if (!isObject(file) || file.format !== FORMAT) return foreign;
  if (typeof file.formatVersion !== 'number') return damaged;
  if (file.formatVersion > FORMAT_VERSION) return newer;
  const { save, levelId } = file;
  const schema = isObject(save) ? save.schemaVersion : undefined;
  if (typeof schema === 'number' && schema > SAVE_SCHEMA_VERSION) return newer;
  if (file.checksum !== checksum(JSON.stringify(save) ?? '') || !carriesProgress(save)) return damaged;
  const valid = validateAndMigrateSaveGame(save);
  if (!valid || typeof levelId !== 'string') return damaged;
  if (!isLevelId(levelId)) return newer;
  return { ok: true, save: valid, levelId };
}

/** The stored save of a slot (or its backup) as a file, or null if there is none. */
export async function exportSave(
  store: IndexedDbStore,
  slot: number,
  levelId: string,
): Promise<{ fileName: string; text: string } | null> {
  const key = slotKey(slot);
  const save =
    validateAndMigrateSaveGame(await store.get<unknown>(key)) ??
    validateAndMigrateSaveGame(await store.get<unknown>(`${key}:backup`));
  if (!save) return null;
  return {
    fileName: `deadly-roads-save-slot${slot}-${new Date().toISOString().slice(0, 10)}.json`,
    text: serializeSaveFile(save, levelId),
  };
}

export async function stageSaveImport(
  store: IndexedDbStore,
  slot: number,
  incoming: SaveWithRegion,
  currentLevelId: string,
): Promise<void> {
  await replace(store, pendingKey(slotKey(slot)), {
    save: incoming.save,
    levelId: incoming.levelId,
    previousLevelId: currentLevelId,
  });
}

/** The save an import replaced, if there is one to go back to. */
export async function readUndoableImport(store: IndexedDbStore, slot: number): Promise<SaveWithRegion | null> {
  const previous = await store.get<Staged>(previousKey(slotKey(slot)));
  const save = validateAndMigrateSaveGame(previous?.save);
  return save ? { save, levelId: previous?.levelId ?? '' } : null;
}

/** Stages the replaced save again; returns its region, or null if there is none. */
export async function stageImportUndo(
  store: IndexedDbStore,
  slot: number,
  currentLevelId: string,
): Promise<string | null> {
  const previous = await readUndoableImport(store, slot);
  if (!previous) return null;
  const levelId = isLevelId(previous.levelId) ? previous.levelId : currentLevelId;
  await stageSaveImport(store, slot, { ...previous, levelId }, currentLevelId);
  return levelId;
}

/** Called by SaveManager before it reads the save. */
export async function applyPendingImport(
  store: IndexedDbStore,
  saveKey: string,
): Promise<'none' | 'applied' | 'rejected'> {
  const pending = await store.get<Staged>(pendingKey(saveKey));
  if (!pending) return 'none';
  const incoming = validateAndMigrateSaveGame(pending.save);
  if (!incoming) {
    await store.delete(pendingKey(saveKey));
    return 'rejected';
  }
  const current = await store.get<unknown>(saveKey);
  const here = validateAndMigrateSaveGame(current);
  const next: SaveGameV1 = {
    ...incoming,
    // Picture settings suit the device they were chosen on.
    ...(here && {
      selectedPreset: here.selectedPreset,
      mobileFpsMode: here.mobileFpsMode,
      frameGenerationMode: here.frameGenerationMode,
    }),
    // The newest date wins if the database and its fallback disagree.
    savedAtIso: new Date().toISOString(),
  };
  if (current === null) {
    await store.delete(previousKey(saveKey));
  } else if (!sameProgress(current, next)) {
    // The same progress means an earlier start applied it: keep the older copy.
    await replace(store, previousKey(saveKey), { save: current, levelId: pending.previousLevelId });
  }
  await store.put(saveKey, next);
  await store.delete(pendingKey(saveKey));
  return 'applied';
}

/**
 * The page address that starts the game in a save's region, after telling the
 * next start that the saved position belongs to that region.
 */
export function addressForRegion(levelId: string, href: string): string {
  window.localStorage.setItem(LEVEL_STORAGE_KEY, levelId);
  window.localStorage.setItem(LEVEL_LAST_BOOTED_KEY, levelId);
  const url = new URL(href);
  url.searchParams.set('level', levelId);
  // A changed fragment alone would not load the page again.
  url.hash = '';
  return url.toString();
}
