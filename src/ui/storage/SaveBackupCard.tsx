/** Export the active save to a file, import one, or undo the last import. */
import React, { useEffect, useRef, useState } from 'react';
import { gameTabs } from '../../pwa/tabPresence.ts';
import { IndexedDbStore } from '../../storage/IndexedDbStore.ts';
import { activeSlot } from '../../storage/saveSlots.ts';
import {
  addressForRegion,
  exportSave,
  parseSaveFile,
  readUndoableImport,
  SAVE_FILE_MAX_BYTES,
  stageImportUndo,
  stageSaveImport,
  type SaveWithRegion,
} from '../../storage/saveTransfer.ts';
import { getLevelById, resolveSelectedLevel } from '../../world/LevelCatalog.ts';

export interface SaveBackupCardProps {
  onSaveNow?: () => void | Promise<void>;
  store?: IndexedDbStore;
  navigate?: (address: string) => void;
}

const describeSave = ({ save, levelId }: SaveWithRegion) =>
  `${save.credits} CR · ${save.completedMissionIds.length} contracts done · ` +
  `${getLevelById(levelId).name} · saved ${new Date(save.savedAtIso).toLocaleString()}`;

const download = (fileName: string, text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Some browsers start the download after click() returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

export const SaveBackupCard: React.FC<SaveBackupCardProps> = ({ onSaveNow, store, navigate }) => {
  const [ownStore] = useState(() => store ?? new IndexedDbStore());
  const [slot] = useState(activeSlot);
  const [chosen, setChosen] = useState<SaveWithRegion | null>(null);
  const [previous, setPrevious] = useState<SaveWithRegion | null>(null);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const go = navigate ?? ((address: string) => window.location.assign(address));

  useEffect(() => {
    let active = true;
    readUndoableImport(ownStore, slot)
      .then((found) => active && setPrevious(found))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [ownStore, slot]);

  /** Runs an action and tells the player when browser storage fails it. */
  const attempt = async (action: () => Promise<void>) => {
    setMessage(null);
    try {
      await action();
    } catch {
      setMessage('Not done: the save could not be read or written. Nothing was replaced.');
    }
  };

  const otherTabOpen = async () => {
    if (!(await gameTabs().otherTabsOpen())) return false;
    // Another running game would save over the imported one.
    setMessage('Close the other tabs of the game first.');
    return true;
  };

  const exportNow = () =>
    attempt(async () => {
      // Export the latest progress; if saving fails, the last stored save still exports.
      try {
        await onSaveNow?.();
      } catch {
        /* reported by the Save Now button */
      }
      const file = await exportSave(ownStore, slot, resolveSelectedLevel().id);
      if (!file) {
        setMessage('There is no save in this slot yet.');
        return;
      }
      download(file.fileName, file.text);
      setMessage(`Exported ${file.fileName}`);
    });

  const choose = (file: File) =>
    attempt(async () => {
      setChosen(null);
      if (file.size > SAVE_FILE_MAX_BYTES) {
        setMessage('This is not a Deadly Roads save file.');
        return;
      }
      const parsed = parseSaveFile(await file.text());
      if (parsed.ok) setChosen(parsed);
      else setMessage(parsed.message);
    });

  const importChosen = (incoming: SaveWithRegion) =>
    attempt(async () => {
      if (await otherTabOpen()) return;
      await stageSaveImport(ownStore, slot, incoming, resolveSelectedLevel().id);
      go(addressForRegion(incoming.levelId, window.location.href));
    });

  const undo = () =>
    attempt(async () => {
      if (!confirmUndo) {
        setConfirmUndo(true);
        return;
      }
      setConfirmUndo(false);
      if (await otherTabOpen()) return;
      const levelId = await stageImportUndo(ownStore, slot, resolveSelectedLevel().id);
      if (levelId) go(addressForRegion(levelId, window.location.href));
    });

  return (
    <section className="dr-card" data-testid="storage-backup">
      <div className="dr-menu-section-label">Save Backup (Slot {slot})</div>
      <div className="dr-toggle-row">
        <div>
          <div className="dr-setting-label">Export or Import a Save File</div>
          <div className="dr-setting-desc">
            An import replaces this slot and reloads; the replaced save is kept. Picture settings stay as set on
            this device.
          </div>
        </div>
        <div className="dr-settings-btn-row">
          <button type="button" className="dr-btn dr-btn-sm" data-testid="storage-export" onClick={exportNow}>
            Export
          </button>
          <button
            type="button"
            className="dr-btn dr-btn-sm"
            data-testid="storage-import"
            onClick={() => fileInput.current?.click()}
          >
            Import…
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            data-testid="storage-import-file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Cleared so that choosing the same file again is noticed.
              e.target.value = '';
              if (file) void choose(file);
            }}
          />
        </div>
      </div>

      {chosen && (
        <div className="dr-toggle-row">
          <div>
            <div className="dr-setting-label">Replace slot {slot} with this save?</div>
            <div className="dr-setting-desc">{describeSave(chosen)}</div>
          </div>
          <div className="dr-settings-btn-row">
            <button
              type="button"
              className="dr-btn dr-btn-danger dr-btn-sm"
              data-testid="storage-import-confirm"
              onClick={() => void importChosen(chosen)}
            >
              Replace and Reload
            </button>
            <button type="button" className="dr-btn dr-btn-sm" onClick={() => setChosen(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {previous && (
        <div className="dr-toggle-row">
          <div>
            <div className="dr-setting-label">Save Replaced by the Last Import</div>
            <div className="dr-setting-desc">{describeSave(previous)}</div>
          </div>
          <button
            type="button"
            className={`dr-btn dr-btn-sm ${confirmUndo ? 'dr-btn-danger' : ''}`}
            data-testid="storage-undo-import"
            onClick={() => void undo()}
          >
            {confirmUndo ? 'Confirm Restore?' : 'Restore'}
          </button>
        </div>
      )}

      {message && (
        <div className="dr-setting-desc" role="status" data-testid="storage-backup-message">
          {message}
        </div>
      )}
    </section>
  );
};
