import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { TravelResult } from '../game/regionTransition.ts';
import type { LevelSpec } from '../schemas/index.ts';
import { getExtremeMapNumber } from '../world/LevelCatalog.ts';
import { generateLevelRoadGraph } from '../world/LevelRouteGenerator.ts';
import { useModalFocusTrap } from './useModalFocusTrap.ts';

export interface RegionTravelDialogProps {
  /** True after finishing a region; false for a region picked from the menu. */
  completed: boolean;
  current: LevelSpec;
  destination: LevelSpec;
  contractInProgress: boolean;
  onTravel: () => Promise<TravelResult>;
  onStay: () => void;
  onWorldMap: () => void;
}

const DIFFICULTY = ['', 'Gentle', 'Moderate', 'Hard', 'Severe', 'Extreme'];
const regionLabel = (level: LevelSpec) =>
  `#${String(getExtremeMapNumber(level.id)).padStart(3, '0')} ${level.name}`;

export const RegionTravelDialog: React.FC<RegionTravelDialogProps> = ({
  completed,
  current,
  destination,
  contractInProgress,
  onTravel,
  onStay,
  onWorldMap,
}) => {
  const [step, setStep] = useState<'decide' | 'details' | 'confirm'>(
    completed ? 'decide' : 'confirm',
  );
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocusTrap(true, dialogRef);

  const route = useMemo(() => {
    const graph = generateLevelRoadGraph(destination);
    const heights = graph.nodes.map((n) => n.elevationM);
    return {
      km: (graph.totalMainLengthM / 1000).toFixed(1),
      low: Math.round(Math.min(...heights)),
      high: Math.round(Math.max(...heights)),
    };
  }, [destination]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.code !== 'Escape') return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (!busy) onStay();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [busy, onStay]);

  const confirm = async () => {
    setBusy(true);
    setSaveFailed(false);
    // On success the page is already navigating, so the button stays busy.
    if ((await onTravel()) === 'save-failed') {
      setSaveFailed(true);
      setBusy(false);
    }
  };

  const title =
    step === 'confirm' ? 'Confirm Travel' : step === 'details' ? 'Destination' : 'Region Completed';

  return (
    <div
      className="dr-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="region-travel-title"
      data-testid="region-travel-dialog"
      ref={dialogRef}
    >
      <div className="dr-modal dr-modal-sm">
        <header className="dr-modal-header">
          <h2 className="dr-modal-title" id="region-travel-title">
            {title}
          </h2>
        </header>

        <div className="dr-modal-body">
          <div className="dr-kv-grid">
            <div className="dr-kv-cell">
              <div className="dr-hud-metric-label">Current Region</div>
              <strong>{regionLabel(current)}</strong>
            </div>
            <div className="dr-kv-cell is-selected">
              <div className="dr-hud-metric-label">
                {completed ? 'Available Destination' : 'Destination'}
              </div>
              <strong>{regionLabel(destination)}</strong>
            </div>
          </div>

          {step === 'decide' && (
            <>
              <p style={{ margin: 0 }}>
                You decide when to leave. Nothing changes until you confirm travel.
              </p>
              <div className="dr-region-actions">
                <button
                  type="button"
                  className="dr-btn dr-btn-primary"
                  data-testid="region-continue"
                  onClick={() => setStep('confirm')}
                >
                  Continue to Next Region
                </button>
                <button type="button" className="dr-btn" data-testid="region-stay" onClick={onStay}>
                  Stay in Current Region
                </button>
                <button
                  type="button"
                  className="dr-btn"
                  data-testid="region-view"
                  onClick={() => setStep('details')}
                >
                  View Destination
                </button>
                <button
                  type="button"
                  className="dr-btn"
                  data-testid="region-world-map"
                  onClick={onWorldMap}
                >
                  Return to World Map
                </button>
              </div>
            </>
          )}

          {step !== 'decide' && (
            <>
              <p style={{ margin: 0 }}>{destination.environment}</p>
              {step === 'details' && <p style={{ margin: 0 }}>{destination.description}</p>}
              <div className="dr-kv-grid dr-mono">
                <div className="dr-kv-cell">
                  Route: <strong>{route.km} km</strong>
                </div>
                <div className="dr-kv-cell">
                  Altitude: <strong>{route.low}–{route.high} m</strong>
                </div>
                <div className="dr-kv-cell">
                  Season: <strong>{destination.season}, {destination.weather}</strong>
                </div>
                <div className="dr-kv-cell">
                  Difficulty: <strong>{DIFFICULTY[destination.difficulty]}</strong>
                </div>
              </div>
              <p style={{ margin: 0 }}>
                Loading: the game restarts and builds this region on your device. It needs no region
                download. Your vehicle, credits and contracts are saved first.
                {contractInProgress &&
                  ' Your contract is still running and continues at the same point on the new route.'}
              </p>
            </>
          )}

          {saveFailed && (
            <p role="alert" style={{ margin: 0, color: 'var(--dr-color-danger)' }}>
              Your progress was not saved, so travel was stopped. You are still in {current.name}.
              Free some browser storage and try again.
            </p>
          )}
        </div>

        {step !== 'decide' && (
          <footer className="dr-modal-footer">
            <button
              type="button"
              className="dr-btn"
              data-testid="region-cancel"
              disabled={busy}
              onClick={() => (completed ? setStep('decide') : onStay())}
            >
              {step === 'details' ? 'Back' : 'Cancel'}
            </button>
            {step === 'confirm' && (
              <button
                type="button"
                className="dr-btn dr-btn-primary"
                data-testid="region-confirm"
                disabled={busy}
                onClick={() => void confirm()}
              >
                {busy ? 'Saving…' : `Save and travel to ${destination.name}`}
              </button>
            )}
          </footer>
        )}
      </div>
    </div>
  );
};
