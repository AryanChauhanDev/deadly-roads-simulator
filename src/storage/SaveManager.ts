import {
  SAVE_SCHEMA_VERSION,
  createDefaultSaveGame,
  validateAndMigrateSaveGame,
  type SaveGameV1,
} from '../schemas/index.ts';
import { IndexedDbStore } from './IndexedDbStore.ts';
import { activeSlot, slotKey } from './saveSlots.ts';
import { applyPendingImport } from './saveTransfer.ts';
import { detectInitialPreset, isMobileDevice, probeRendererName } from '../engine/adaptiveQuality.ts';

export const PRIMARY_SAVE_KEY = 'primary-save';
const BACKUP_INTERVAL_MS = 5 * 60_000;

/** True once per phone, and marks it as handled. */
function firstMobileLoad(): boolean {
  try {
    if (typeof navigator === 'undefined'
      || !isMobileDevice({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints })
      || window.localStorage.getItem('dr-mobile-preset-v1') === '1') return false;
    window.localStorage.setItem('dr-mobile-preset-v1', '1');
    return true;
  } catch {
    return false; // storage unavailable
  }
}

export class SaveManager {
  private readonly store: IndexedDbStore;
  private readonly saveKey: string;
  private readonly backupKey: string;
  private lastBackupMs = -Infinity;
  /** What the player should know about the last load, if anything went wrong. */
  public loadNotice: string | null = null;

  constructor(store: IndexedDbStore = new IndexedDbStore(), saveKey = slotKey(activeSlot())) {
    this.store = store;
    this.saveKey = saveKey;
    this.backupKey = `${saveKey}:backup`;
  }

  public async load(): Promise<SaveGameV1> {
    this.loadNotice = null;
    // Storage that cannot take the import must not stop the game from starting.
    const imported = await applyPendingImport(this.store, this.saveKey).catch(() => 'unwritten' as const);
    if (imported === 'unwritten') {
      this.loadNotice = 'The save was not imported: browser storage is full or blocked.';
    } else if (imported === 'applied') {
      this.loadNotice = 'Save imported. The one it replaced can be restored in Settings.';
    } else if (imported === 'rejected') {
      this.loadNotice = 'The imported save could not be read. Your previous save was kept.';
    }
    const raw = await this.store.get<unknown>(this.saveKey);
    const version = (raw as { schemaVersion?: unknown } | null)?.schemaVersion;
    if (typeof version === 'number' && version > SAVE_SCHEMA_VERSION) {
      // Starting a new game here would overwrite progress this build cannot read.
      throw new Error(
        'Your save was made by a newer version of the game. Reload to update the game; the save was not changed.',
      );
    }
    let migrated = validateAndMigrateSaveGame(raw);
    if (!migrated) {
      if (raw !== null) await this.store.put(`${this.saveKey}:quarantine`, raw);
      migrated = validateAndMigrateSaveGame(await this.store.get<unknown>(this.backupKey));
      if (migrated) this.loadNotice = 'Your save was damaged. An earlier backup was restored.';
      else if (raw !== null) {
        this.loadNotice = 'Your save was damaged and had no backup. A new game was started.';
      }
    }
    if (migrated) {
      // One-time mobile rescue: saves created before mobile detection may persist High/Ultra/Cinematic on a
      // phone (very low FPS). Only the first load may downgrade; later choices are the player's.
      if (firstMobileLoad() && ['High', 'Ultra', 'Cinematic'].includes(migrated.selectedPreset)) {
        migrated.selectedPreset = 'Low';
      }
      return migrated;
    }
    firstMobileLoad(); // a new save starts on the detected tier, so there is nothing to rescue later
    const fresh = createDefaultSaveGame();
    // First run: integrated-GPU/Safari starts at the smooth tier, not High.
    if (typeof navigator !== 'undefined') {
      fresh.selectedPreset = detectInitialPreset({
        userAgent: navigator.userAgent,
        renderer: probeRendererName(),
        hardwareConcurrency: navigator.hardwareConcurrency,
        deviceMemoryGb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
      });
    }
    return fresh;
  }

  public async save(state: SaveGameV1): Promise<SaveGameV1> {
    const stamped: SaveGameV1 = {
      ...state,
      schemaVersion: 1,
      savedAtIso: new Date().toISOString(),
    };
    if (!validateAndMigrateSaveGame(stamped)) {
      throw new Error('Refused to store an invalid game state');
    }
    await this.rotateBackup();
    await this.store.put(this.saveKey, stamped);
    return stamped;
  }

  public async reset(): Promise<SaveGameV1> {
    const fresh = createDefaultSaveGame();
    await this.store.put(this.saveKey, fresh);
    await this.store.delete(this.backupKey);
    return fresh;
  }

  /** Keeps the stored save as the backup, at session start and then every few minutes. */
  private async rotateBackup(): Promise<void> {
    if (Date.now() - this.lastBackupMs < BACKUP_INTERVAL_MS) return;
    try {
      const previous = await this.store.get<unknown>(this.saveKey);
      if (validateAndMigrateSaveGame(previous)) await this.store.put(this.backupKey, previous);
      this.lastBackupMs = Date.now();
    } catch {
      // A missing backup must not stop the real save; the next save tries again.
    }
  }

  public async dispose(): Promise<void> {
    await this.store.close();
  }
}
