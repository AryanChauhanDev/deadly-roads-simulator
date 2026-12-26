/** Settings > Save Data: waiting update, downloaded files, and save backup. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { detectPlatformCapabilities } from '../../platform/capabilities.ts';
import {
  formatBytes,
  readStorageReport,
  removeAssetCache,
  requestPersistentStorage,
  type StorageReport,
  type StorageScope,
} from '../../storage/assetCaches.ts';
import type { IndexedDbStore } from '../../storage/IndexedDbStore.ts';
import { SaveBackupCard } from './SaveBackupCard.tsx';
import { UpdateCard } from './UpdateCard.tsx';

export interface StoragePanelProps {
  /** Saves the running game, before an export or an update. */
  onSaveNow?: () => void | Promise<void>;
  /** For tests; the browser's own objects otherwise. */
  scope?: StorageScope;
  store?: IndexedDbStore;
  navigate?: (address: string) => void;
}

export const StoragePanel: React.FC<StoragePanelProps> = ({ onSaveNow, scope = globalThis, store, navigate }) => {
  const [report, setReport] = useState<StorageReport | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [persistRefused, setPersistRefused] = useState(false);
  const [can] = useState(() => detectPlatformCapabilities(scope));
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    const next = await readStorageReport(scope);
    if (alive.current) setReport(next);
  }, [scope]);

  useEffect(() => {
    alive.current = true;
    void refresh();
    return () => {
      alive.current = false;
    };
  }, [refresh]);

  return (
    <>
      <UpdateCard onSaveNow={onSaveNow} />
      <SaveBackupCard onSaveNow={onSaveNow} store={store} navigate={navigate} />
      <section className="dr-card" data-testid="storage-panel">
        <div className="dr-menu-section-label">Storage on This Device</div>
        <div className="dr-setting-desc" data-testid="storage-usage">
          {!report
            ? 'Measuring…'
            : report.usageBytes !== null && report.quotaBytes !== null
              ? `The browser reports ${formatBytes(report.usageBytes)} of ${formatBytes(report.quotaBytes)} used (its own estimate).`
              : 'This browser does not report storage use.'}
        </div>

        {report && !(report.caches && can.serviceWorker) && (
          <div className="dr-setting-desc">This browser cannot keep game files for offline play here.</div>
        )}
        {report?.caches?.map((cache) => (
          <div className="dr-toggle-row" key={cache.id} data-testid={`storage-cache-${cache.id}`}>
            <div>
              <div className="dr-setting-label">{cache.label}</div>
              <div className="dr-setting-desc">
                {cache.files} {cache.files === 1 ? 'file' : 'files'} · {formatBytes(cache.bytes)}
              </div>
            </div>
            {cache.id !== 'game' && (
              <button
                type="button"
                className={`dr-btn dr-btn-sm ${confirmId === cache.id ? 'dr-btn-danger' : ''}`}
                data-testid={`storage-remove-${cache.id}`}
                disabled={cache.files === 0}
                onClick={async () => {
                  if (confirmId !== cache.id) {
                    setConfirmId(cache.id);
                    return;
                  }
                  setConfirmId(null);
                  await removeAssetCache(cache.id as Exclude<typeof cache.id, 'game'>, scope);
                  await refresh();
                }}
              >
                {confirmId === cache.id ? 'Confirm Remove?' : 'Remove'}
              </button>
            )}
          </div>
        ))}
        {report?.caches && (
          <div className="dr-setting-desc">
            Removed files are downloaded again when next used, so they are missing offline until then. Saves are
            stored separately and are not touched.
          </div>
        )}

        {report && can.storagePersistence && report.persisted !== null && (
          <div className="dr-toggle-row">
            <div>
              <div className="dr-setting-label">Keep Storage Permanently</div>
              <div className="dr-setting-desc">
                {report.persisted
                  ? 'Granted: the browser will not clear it on its own to free space.'
                  : persistRefused
                    ? 'The browser did not grant it. Some decide by themselves, for example after the game is installed.'
                    : 'Asks the browser not to clear saves and downloads when the device runs low on space.'}
              </div>
            </div>
            {!report.persisted && (
              <button
                type="button"
                className="dr-btn dr-btn-sm"
                data-testid="storage-persist"
                onClick={async () => {
                  const granted = await requestPersistentStorage(scope);
                  setPersistRefused(!granted);
                  if (granted) setReport({ ...report, persisted: true });
                }}
              >
                Keep Permanently
              </button>
            )}
          </div>
        )}
      </section>
    </>
  );
};
