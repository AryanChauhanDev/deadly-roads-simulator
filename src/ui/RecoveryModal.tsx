import React from 'react';
import type { ImmobilizedReason, RecoveryStatus } from '../physics/RecoverySystem.ts';
import type { EconomyConfigSpec } from '../schemas/index.ts';

export interface RecoveryModalProps {
  isOpen: boolean;
  recoveryStatus: RecoveryStatus;
  credits: number;
  economy: EconomyConfigSpec;
  onWinchRecover: () => void;
  onTowRecover: () => void;
  onClose?: () => void;
}

const REASON_LABELS: Record<ImmobilizedReason, { title: string; detail: string }> = {
  overturned: {
    title: 'Overturned',
    detail: 'Vehicle rolled beyond recovery angle. Heavy winch or tow dispatch required.',
  },
  off_road_cliff: {
    title: 'Off-Road Cliff Fall',
    detail: 'Vehicle left the cliff shelf and is stranded off the road corridor.',
  },
  engine_destroyed: {
    title: 'Engine Destroyed',
    detail: 'Catastrophic powertrain failure. Tow back to Baltal Garage for repair.',
  },
  out_of_fuel: {
    title: 'Out of Fuel',
    detail: 'Diesel tank empty at altitude. Emergency tow or winch refuel dispatch required.',
  },
};

export const RecoveryModal: React.FC<RecoveryModalProps> = ({
  isOpen,
  recoveryStatus,
  credits,
  economy,
  onWinchRecover,
  onTowRecover,
  onClose,
}) => {
  if (!isOpen) return null;

  const reasonInfo = recoveryStatus.reason
    ? REASON_LABELS[recoveryStatus.reason]
    : {
        title: 'Manual Recovery Requested',
        detail: 'Select Winch to pull onto the nearest road centerline or Tow to Baltal Base Garage.',
      };



  return (
    <div
      className="dr-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Vehicle Recovery Dispatch"
      data-testid="recovery-modal"
    >
      <div className="dr-modal dr-modal-sm">
        <header className="dr-modal-header">
          <div>
            <div
              className="dr-hud-metric-label"
              style={{
                color: recoveryStatus.immobilized ? '#fca5a5' : 'var(--dr-amber-bright)',
              }}
            >
              {recoveryStatus.immobilized ? 'Vehicle Immobilized' : 'Recovery Dispatch'}
            </div>
            <h2 className="dr-modal-title" data-testid="recovery-reason-title">
              {reasonInfo.title}
            </h2>
          </div>
          <span className="dr-badge dr-badge-amber dr-mono">{credits.toLocaleString()} CR</span>
        </header>

        <div className="dr-modal-body">
          <p style={{ margin: 0, fontSize: '0.86em', color: 'var(--dr-text-muted)', lineHeight: 1.45 }}>
            {reasonInfo.detail}
          </p>

          {recoveryStatus.responder && <strong>{recoveryStatus.responder}</strong>}
          <div className="dr-card">
            <div className="dr-row-between">
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92em' }}>Winch to Nearest Road</div>
                <div style={{ fontSize: '0.76em', color: 'var(--dr-text-muted)' }}>
                  Upright and pull back to the closest safe centerline on this segment
                </div>
              </div>
              <button
                type="button"
                className="dr-btn dr-btn-amber-outline"
                data-testid="recovery-winch-btn"
                onClick={onWinchRecover}
              >
                Winch ({economy.winchRecoveryFee} CR)
              </button>
            </div>
          </div>

          <div className="dr-card">
            <div className="dr-row-between">
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92em' }}>Tow to Baltal Garage</div>
                <div style={{ fontSize: '0.76em', color: 'var(--dr-text-muted)' }}>
                  Return vehicle to Baltal Valley Depot &amp; Workshop
                </div>
              </div>
              <button
                type="button"
                className="dr-btn dr-btn-primary"
                data-testid="recovery-tow-btn"
                onClick={onTowRecover}
              >
                Tow ({economy.towRecoveryFee} CR)
              </button>
            </div>
          </div>

          {credits < economy.winchRecoveryFee && (
            <div style={{ fontSize: '0.75em', color: 'var(--dr-amber-bright)' }}>
              Note: Emergency dispatch proceeds on credit debt if your balance is below the fee.
            </div>
          )}
        </div>

        {onClose && (
          <footer className="dr-modal-footer">
            <button
              type="button"
              className="dr-btn dr-btn-sm"
              data-testid="recovery-cancel-btn"
              onClick={onClose}
            >
              {recoveryStatus.immobilized ? 'View vehicle · R to reopen' : 'Cancel'}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};
