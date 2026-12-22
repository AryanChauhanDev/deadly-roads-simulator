import React from 'react';
import type { DeadlyRoadsDebugSnapshot, WeatherId } from '../schemas/index.ts';

export interface DevInspectorDrawerProps {
  isOpen: boolean;
  snapshot: DeadlyRoadsDebugSnapshot;
  onTriggerRockfall: (zoneId: string) => void;
  onTriggerDisaster?: (kind: 'rockslide' | 'avalanche' | 'mudslide' | 'tremor') => void;
  onClearAllRockfalls: () => void;
  onSetWeather: (weather: WeatherId) => void;
  onSetTimeOfDay: (hours: number) => void;
  onClose: () => void;
}

const WEATHERS: readonly WeatherId[] = ['clear', 'fog', 'rain', 'storm'];

export const DevInspectorDrawer: React.FC<DevInspectorDrawerProps> = ({
  isOpen,
  snapshot,
  onTriggerRockfall,
  onTriggerDisaster,
  onClearAllRockfalls,
  onSetWeather,
  onSetTimeOfDay,
  onClose,
}) => {
  if (!isOpen) return null;

  const { performance: perf, aiVehicles, pedestrians, wildlife, rockfalls, weather } = snapshot;

  return (
    <aside
      className="dr-inspector-drawer"
      aria-label="AI and Engine Inspector"
      data-testid="dev-inspector-drawer"
    >
      <header className="dr-modal-header" style={{ padding: '11px 14px' }}>
        <div>
          <div className="dr-hud-metric-label" style={{ color: 'var(--dr-amber)' }}>
            F9 Telemetry &amp; Living World
          </div>
          <h3 className="dr-modal-title" style={{ fontSize: '0.96em' }}>
            DEV INSPECTOR
          </h3>
        </div>
        <button
          type="button"
          className="dr-btn dr-btn-sm"
          data-testid="inspector-close-btn"
          onClick={onClose}
        >
          Close
        </button>
      </header>

      <div className="dr-inspector-body">
        {/* Performance Telemetry */}
        <section>
          <div className="dr-menu-section-label">Performance Telemetry</div>
          <div className="dr-kv-grid dr-mono">
            <div className="dr-kv-cell">
              Backend: <strong>{perf.rendererBackend === 'webgpu' ? 'WebGPU' : 'WebGL2'}</strong>
            </div>
            <div className="dr-kv-cell">
              FPS: <strong>{perf.fps.toFixed(1)}</strong>
            </div>
            <div className="dr-kv-cell">
              Frame: <strong>{perf.frameMs.toFixed(2)} ms</strong>
            </div>
            {perf.framePacing && (
              <>
                <div className="dr-kv-cell">Frame budget: <strong>{perf.framePacing.targetMs.toFixed(2)} ms</strong></div>
                <div className="dr-kv-cell">P95 / P99: <strong>{perf.framePacing.p95Ms} / {perf.framePacing.p99Ms} ms</strong></div>
                <div className="dr-kv-cell">Worst frame: <strong>{perf.framePacing.worstMs} ms</strong></div>
                <div className="dr-kv-cell">Over budget / sampled: <strong>{perf.framePacing.overBudgetFrames} / {perf.framePacing.sampleCount}</strong></div>
                <div className="dr-kv-cell">Hitches &gt; 50 ms: <strong>{perf.framePacing.hitchFrames}</strong></div>
              </>
            )}
            <div className="dr-kv-cell">
              Physics: <strong>{perf.physicsStepMs.toFixed(2)} ms</strong>
            </div>
            <div className="dr-kv-cell">
              Draw Calls: <strong>{perf.drawCalls}</strong>
            </div>
            <div className="dr-kv-cell">
              Vertices: <strong>{perf.activeVertices.toLocaleString()}</strong>
            </div>
            <div className="dr-kv-cell">
              Active Chunks: <strong>{perf.activeChunks}</strong>
            </div>
            <div className="dr-kv-cell">
              DPR: <strong>{perf.dpr.toFixed(2)}</strong>
            </div>
            <div className="dr-kv-cell" style={{ gridColumn: '1 / -1' }}>
              JS Heap:{' '}
              <strong>
                {perf.jsHeapUsedMb != null ? `${perf.jsHeapUsedMb.toFixed(1)} MB` : 'N/A'}
              </strong>
            </div>
          </div>
        </section>

        {/* Interactive Hazard & Environment Triggers */}
        <section>
          <div className="dr-menu-section-label">Rockfall &amp; Environment Controls</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button
              type="button"
              className="dr-btn dr-btn-amber-outline dr-btn-sm"
              data-testid="inspector-trigger-bypass-rockfall"
              onClick={() => onTriggerRockfall('rockfall-bypass-zone')}
            >
              Trigger Bypass Rockfall (rockfall-bypass-zone)
            </button>
            <button
              type="button"
              className="dr-btn dr-btn-danger dr-btn-sm"
              data-testid="inspector-trigger-deadend-rockfall"
              onClick={() => onTriggerRockfall('rockfall-deadend-zone')}
            >
              Trigger Dead-End Rockfall (rockfall-deadend-zone)
            </button>
            <button
              type="button"
              className="dr-btn dr-btn-sm"
              data-testid="inspector-clear-rockfalls"
              onClick={onClearAllRockfalls}
            >
              Clear All Rockfalls
            </button>
            {onTriggerDisaster && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 2 }}>
                <button
                  type="button"
                  className="dr-btn dr-btn-amber-outline dr-btn-sm"
                  data-testid="inspector-trigger-rockslide"
                  onClick={() => onTriggerDisaster('rockslide')}
                >
                  Rockslide
                </button>
                <button
                  type="button"
                  className="dr-btn dr-btn-amber-outline dr-btn-sm"
                  data-testid="inspector-trigger-avalanche"
                  onClick={() => onTriggerDisaster('avalanche')}
                >
                  Avalanche
                </button>
                <button
                  type="button"
                  className="dr-btn dr-btn-amber-outline dr-btn-sm"
                  data-testid="inspector-trigger-mudslide"
                  onClick={() => onTriggerDisaster('mudslide')}
                >
                  Mudslide
                </button>
                <button
                  type="button"
                  className="dr-btn dr-btn-amber-outline dr-btn-sm"
                  data-testid="inspector-trigger-tremor"
                  onClick={() => onTriggerDisaster('tremor')}
                >
                  Tremor
                </button>
              </div>
            )}
          </div>

          <div style={{ marginTop: 8 }}>
            <div className="dr-hud-metric-label" style={{ marginBottom: 4 }}>
              Set Weather (Current: {weather.id})
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {WEATHERS.map((w) => (
                <button
                  key={w}
                  type="button"
                  className={`dr-btn dr-btn-sm ${weather.id === w ? 'dr-btn-primary' : ''}`}
                  data-testid={`inspector-weather-${w}`}
                  onClick={() => onSetWeather(w)}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 8 }}>
            <div className="dr-hud-metric-label" style={{ marginBottom: 4 }}>
              Set Time (Current: {weather.timeOfDayHours.toFixed(1)}h)
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="dr-btn dr-btn-sm"
                data-testid="inspector-time-day"
                onClick={() => onSetTimeOfDay(10.0)}
              >
                Day (10:00)
              </button>
              <button
                type="button"
                className="dr-btn dr-btn-sm"
                data-testid="inspector-time-dusk"
                onClick={() => onSetTimeOfDay(18.5)}
              >
                Dusk (18:30)
              </button>
              <button
                type="button"
                className="dr-btn dr-btn-sm"
                data-testid="inspector-time-night"
                onClick={() => onSetTimeOfDay(23.0)}
              >
                Night (23:00)
              </button>
            </div>
          </div>
        </section>

        {/* Living World Counts */}
        <section>
          <div className="dr-menu-section-label">Living World Entities</div>
          <div className="dr-kv-grid dr-mono">
            <div className="dr-kv-cell">
              AI Vehicles: <strong>{aiVehicles.length}</strong>
            </div>
            <div className="dr-kv-cell">
              Pedestrians: <strong data-testid="inspector-pedestrian-count">{pedestrians.length}</strong>
            </div>
            <div className="dr-kv-cell">
              Wildlife: <strong data-testid="inspector-wildlife-count">{wildlife.length}</strong>
            </div>
            <div className="dr-kv-cell">
              Rockfalls: <strong data-testid="inspector-rockfall-count">{rockfalls.length}</strong>
            </div>
          </div>
        </section>

        {/* Rockfall States */}
        <section>
          <div className="dr-menu-section-label">Rockfall Zones ({rockfalls.length})</div>
          {rockfalls.length === 0 ? (
            <div style={{ color: 'var(--dr-text-dim)' }}>No active rockfall zones reported.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {rockfalls.map((rf) => (
                <div key={rf.id} className="dr-ai-row dr-mono" data-testid={`inspector-rockfall-${rf.id}`}>
                  <div className="dr-row-between">
                    <strong>{rf.id}</strong>
                    <span
                      className={`dr-badge ${
                        rf.status === 'blocking' || rf.status === 'falling'
                          ? 'dr-badge-danger'
                          : rf.status === 'cleared'
                            ? 'dr-badge-success'
                            : ''
                      }`}
                    >
                      {rf.status}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.88em', color: 'var(--dr-text-muted)' }}>
                    seg: {rf.segmentId} · blocked: {rf.elapsedSinceBlockingS.toFixed(1)}s · boulders:{' '}
                    {rf.boulderPositions.length} {rf.work && `· Crane ${rf.work.phase} · ${rf.work.removed} clear`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* AI Vehicle List */}
        <section>
          <div className="dr-menu-section-label">AI Traffic Agents ({aiVehicles.length})</div>
          {aiVehicles.length === 0 ? (
            <div style={{ color: 'var(--dr-text-dim)' }}>No AI vehicles active.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {aiVehicles.map((ai) => (
                <div key={ai.id} className="dr-ai-row dr-mono" data-testid={`inspector-ai-${ai.id}`}>
                  <div className="dr-row-between">
                    <strong>
                      {ai.id} ({ai.role})
                    </strong>
                    <span className="dr-badge dr-badge-amber">{ai.state}</span>
                  </div>
                  <div style={{ fontSize: '0.86em', color: 'var(--dr-text-muted)' }}>
                    seg: {ai.segmentId} · {ai.speedKmh.toFixed(1)} km/h · bay:{' '}
                    {ai.targetBayId ?? 'none'} · alt: {ai.hasAlternateRoute ? 'yes' : 'no'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};
