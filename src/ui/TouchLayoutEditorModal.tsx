import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playUiSound } from '../audio/UiAudioSystem.ts';
import {
  clampTouchControlPos,
  createTouchLayoutPreset,
  detectTouchLayoutOverlaps,
  getTouchControlBoxPct,
  loadTouchLayoutConfig,
  saveTouchLayoutConfig,
  TOUCH_CONTROL_GROUP_IDS,
  TOUCH_OPACITY_MAX,
  TOUCH_OPACITY_MIN,
  TOUCH_SCALE_MAX,
  TOUCH_SCALE_MIN,
  type TouchControlGroupId,
  type TouchControlPlacement,
  type TouchLayoutCustomConfig,
  type TouchLayoutPresetId,
  type TouchOrientation,
} from './hudPreferences.ts';
import { t, useAppLanguage, type AppLanguage, type TranslationKey } from './i18n.ts';
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconHazard,
  IconSliders,
} from './Icons.tsx';
import { useModalFocusTrap } from './useModalFocusTrap.ts';
import './m13Overlays.css';

export interface TouchLayoutEditorModalProps {
  isOpen: boolean;
  initialOrientation?: TouchOrientation;
  language?: AppLanguage;
  onApply?: (config: TouchLayoutCustomConfig) => void;
  onClose: () => void;
}

const GROUP_LABEL_KEYS: Readonly<Record<TouchControlGroupId, TranslationKey>> = {
  wheel: 'touch.groupWheel',
  pedals: 'touch.groupPedals',
  gears: 'touch.groupGears',
  vehDrawer: 'touch.groupVehDrawer',
  cluster: 'touch.groupCluster',
};

const PRESET_OPTIONS: ReadonlyArray<{ id: TouchLayoutPresetId; labelKey: TranslationKey }> = [
  { id: 'standard', labelKey: 'touch.presetStandard' },
  { id: 'left_handed', labelKey: 'touch.presetLeftHanded' },
  { id: 'large_accessible', labelKey: 'touch.presetLargeAccessible' },
  { id: 'compact', labelKey: 'touch.presetCompact' },
];

function cloneConfig(cfg: TouchLayoutCustomConfig): TouchLayoutCustomConfig {
  return {
    version: 1,
    preset: cfg.preset,
    landscape: {
      wheel: { ...cfg.landscape.wheel },
      pedals: { ...cfg.landscape.pedals },
      gears: { ...cfg.landscape.gears },
      vehDrawer: { ...cfg.landscape.vehDrawer },
      cluster: { ...cfg.landscape.cluster },
    },
    portrait: {
      wheel: { ...cfg.portrait.wheel },
      pedals: { ...cfg.portrait.pedals },
      gears: { ...cfg.portrait.gears },
      vehDrawer: { ...cfg.portrait.vehDrawer },
      cluster: { ...cfg.portrait.cluster },
    },
  };
}

function snapValuePct(valPct: number, stepPct: number): number {
  if (stepPct <= 0) return valPct;
  return Math.round(valPct / stepPct) * stepPct;
}

export const TouchLayoutEditorModal: React.FC<TouchLayoutEditorModalProps> = ({
  isOpen,
  initialOrientation = 'landscape',
  language,
  onApply,
  onClose,
}) => {
  const [lang] = useAppLanguage(language);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    controlId: TouchControlGroupId;
    pointerId: number;
    snapshotBeforeDrag: TouchLayoutCustomConfig;
  } | null>(null);

  const [orientation, setOrientation] = useState<TouchOrientation>(initialOrientation);
  const [selectedId, setSelectedId] = useState<TouchControlGroupId>('wheel');
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [draft, setDraft] = useState<TouchLayoutCustomConfig>(() => loadTouchLayoutConfig());
  const [undoStack, setUndoStack] = useState<TouchLayoutCustomConfig[]>([]);
  const [redoStack, setRedoStack] = useState<TouchLayoutCustomConfig[]>([]);
  const [safeAreaHit, setSafeAreaHit] = useState<boolean>(false);

  // Reload persisted config fresh each time modal opens.
  useEffect(() => {
    if (!isOpen) return;
    setDraft(loadTouchLayoutConfig());
    setUndoStack([]);
    setRedoStack([]);
    setSafeAreaHit(false);
    setOrientation(initialOrientation);
  }, [isOpen, initialOrientation]);

  useModalFocusTrap(isOpen, modalRef);

  const commitChange = useCallback(
    (nextConfig: TouchLayoutCustomConfig, pushSnapshot?: TouchLayoutCustomConfig) => {
      setDraft((prev) => {
        const snapshot = cloneConfig(pushSnapshot ?? prev);
        setUndoStack((stack) => [...stack.slice(-39), snapshot]);
        setRedoStack([]);
        return nextConfig;
      });
    },
    [],
  );

  const updateControlPlacement = useCallback(
    (
      controlId: TouchControlGroupId,
      patch: Partial<TouchControlPlacement>,
      recordHistory: boolean,
    ) => {
      setDraft((prev) => {
        const cur = prev[orientation][controlId];
        const rawCandidate: TouchControlPlacement = {
          xPct: patch.xPct ?? cur.xPct,
          yPct: patch.yPct ?? cur.yPct,
          scale: patch.scale ?? cur.scale,
          opacity: patch.opacity ?? cur.opacity,
        };
        const clamped = clampTouchControlPos(rawCandidate, controlId, orientation);
        const wasClamped =
          Math.abs(clamped.xPct - rawCandidate.xPct) > 0.05 ||
          Math.abs(clamped.yPct - rawCandidate.yPct) > 0.05;
        setSafeAreaHit(wasClamped);

        const next = cloneConfig(prev);
        next.preset = 'custom';
        next[orientation][controlId] = clamped;
        if (recordHistory) {
          setUndoStack((stack) => [...stack.slice(-39), cloneConfig(prev)]);
          setRedoStack([]);
        }
        return next;
      });
    },
    [orientation],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setDraft((cur) => {
        setRedoStack((r) => [...r.slice(-39), cloneConfig(cur)]);
        return cloneConfig(previous);
      });
      playUiSound('back');
      return stack.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setDraft((cur) => {
        setUndoStack((u) => [...u.slice(-39), cloneConfig(cur)]);
        return cloneConfig(next);
      });
      playUiSound('click');
      return stack.slice(0, -1);
    });
  }, []);

  const handleNudge = useCallback(
    (dxPx: number, dyPx: number) => {
      const stageRect = stageRef.current?.getBoundingClientRect();
      const stageW = stageRect && stageRect.width > 40 ? stageRect.width : orientation === 'landscape' ? 600 : 290;
      const stageH = stageRect && stageRect.height > 40 ? stageRect.height : orientation === 'landscape' ? 338 : 516;
      const stepPx = snapToGrid ? 8 : 2;
      const dxPct = (Math.sign(dxPx) * stepPx / stageW) * 100;
      const dyPct = (Math.sign(dyPx) * stepPx / stageH) * 100;
      const cur = draft[orientation][selectedId];
      let nextX = cur.xPct + dxPct;
      let nextY = cur.yPct + dyPct;
      if (snapToGrid) {
        nextX = snapValuePct(nextX, (8 / stageW) * 100);
        nextY = snapValuePct(nextY, (8 / stageH) * 100);
      }
      updateControlPlacement(selectedId, { xPct: nextX, yPct: nextY }, true);
      playUiSound('focus');
    },
    [draft, orientation, selectedId, snapToGrid, updateControlPlacement],
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        playUiSound('back');
        onClose();
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        if (ev.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) return;
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        handleNudge(-1, 0);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        handleNudge(1, 0);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        handleNudge(0, -1);
      } else if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        handleNudge(0, 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, handleNudge, handleUndo, handleRedo]);

  const activeLayout = draft[orientation];
  const overlaps = useMemo(
    () => detectTouchLayoutOverlaps(activeLayout, orientation),
    [activeLayout, orientation],
  );
  const overlappingSet = useMemo(() => {
    const s = new Set<TouchControlGroupId>();
    for (const ov of overlaps) {
      s.add(ov.a);
      s.add(ov.b);
    }
    return s;
  }, [overlaps]);

  const handleSelectPreset = (presetId: TouchLayoutPresetId) => {
    commitChange(createTouchLayoutPreset(presetId));
    setSafeAreaHit(false);
    playUiSound('click');
  };

  const handleResetSelected = () => {
    const std = createTouchLayoutPreset('standard');
    const next = cloneConfig(draft);
    next.preset = 'custom';
    next[orientation][selectedId] = { ...std[orientation][selectedId] };
    commitChange(next);
    setSafeAreaHit(false);
    playUiSound('back');
  };

  const handleResetAll = () => {
    commitChange(createTouchLayoutPreset('standard'));
    setSafeAreaHit(false);
    playUiSound('back');
  };

  const handleApply = () => {
    const saved = saveTouchLayoutConfig(draft);
    onApply?.(saved);
    playUiSound('confirm');
    onClose();
  };

  const handleCancel = () => {
    playUiSound('back');
    onClose();
  };

  const onNodePointerDown = (
    controlId: TouchControlGroupId,
    ev: React.PointerEvent<HTMLButtonElement>,
  ) => {
    ev.stopPropagation();
    setSelectedId(controlId);
    dragRef.current = {
      controlId,
      pointerId: ev.pointerId,
      snapshotBeforeDrag: cloneConfig(draft),
    };
    if (typeof ev.currentTarget.setPointerCapture === 'function') {
      try {
        ev.currentTarget.setPointerCapture(ev.pointerId);
      } catch {
        /* jsdom safe */
      }
    }
  };

  const onNodePointerMove = (
    controlId: TouchControlGroupId,
    ev: React.PointerEvent<HTMLButtonElement>,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.controlId !== controlId || drag.pointerId !== ev.pointerId) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    let xPct = ((ev.clientX - rect.left) / rect.width) * 100;
    let yPct = ((ev.clientY - rect.top) / rect.height) * 100;
    if (snapToGrid) {
      xPct = snapValuePct(xPct, (8 / rect.width) * 100);
      yPct = snapValuePct(yPct, (8 / rect.height) * 100);
    }
    updateControlPlacement(controlId, { xPct, yPct }, false);
  };

  const onNodePointerUp = (
    controlId: TouchControlGroupId,
    ev: React.PointerEvent<HTMLButtonElement>,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.controlId !== controlId || drag.pointerId !== ev.pointerId) return;
    dragRef.current = null;
    const before = drag.snapshotBeforeDrag[orientation][controlId];
    const after = draft[orientation][controlId];
    if (Math.abs(before.xPct - after.xPct) > 0.01 || Math.abs(before.yPct - after.yPct) > 0.01) {
      setUndoStack((stack) => [...stack.slice(-39), drag.snapshotBeforeDrag]);
      setRedoStack([]);
    }
  };

  if (!isOpen) return null;

  const selectedPlacement = activeLayout[selectedId];
  const overlapSummary = overlaps
    .map((ov) => `${t(GROUP_LABEL_KEYS[ov.a], lang)} / ${t(GROUP_LABEL_KEYS[ov.b], lang)}`)
    .join(', ');

  return (
    <div
      className="dr-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="touch-layout-editor-title"
      data-testid="touch-layout-editor-modal"
    >
      <div className="dr-m13-modal" ref={modalRef}>
        <div className="dr-modal-header">
          <div className="dr-m13-header-left">
            <span className="dr-m13-header-icon" aria-hidden="true">
              <IconSliders size={18} />
            </span>
            <div>
              <h2 id="touch-layout-editor-title" className="dr-modal-title">
                {t('touch.title', lang)}
              </h2>
              <div className="dr-settings-subtitle">{t('touch.subtitle', lang)}</div>
            </div>
          </div>
          <div className="dr-m13-header-actions">
            <button
              type="button"
              className="dr-btn dr-btn-sm"
              data-testid="tle-undo"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
            >
              {t('touch.undo', lang)}
            </button>
            <button
              type="button"
              className="dr-btn dr-btn-sm"
              data-testid="tle-redo"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
            >
              {t('touch.redo', lang)}
            </button>
          </div>
        </div>

        <div className="dr-tle-shell">
          <div className="dr-tle-canvas-pane">
            <div className="dr-tle-stage-toolbar">
              <div className="dr-tle-chip-grid" role="group" aria-label="Orientation">
                <button
                  type="button"
                  className={`dr-btn dr-btn-sm ${orientation === 'landscape' ? 'dr-btn-primary' : ''}`}
                  data-testid="tle-orient-landscape"
                  aria-pressed={orientation === 'landscape'}
                  onClick={() => {
                    setOrientation('landscape');
                    playUiSound('click');
                  }}
                >
                  {t('touch.landscape', lang)}
                </button>
                <button
                  type="button"
                  className={`dr-btn dr-btn-sm ${orientation === 'portrait' ? 'dr-btn-primary' : ''}`}
                  data-testid="tle-orient-portrait"
                  aria-pressed={orientation === 'portrait'}
                  onClick={() => {
                    setOrientation('portrait');
                    playUiSound('click');
                  }}
                >
                  {t('touch.portrait', lang)}
                </button>
              </div>
              <button
                type="button"
                className={`dr-btn dr-btn-sm ${snapToGrid ? 'dr-btn-amber-outline' : ''}`}
                data-testid="tle-snap-toggle"
                aria-pressed={snapToGrid}
                onClick={() => {
                  setSnapToGrid((s) => !s);
                  playUiSound('click');
                }}
              >
                {t('touch.snapGrid', lang)}: {snapToGrid ? 'ON' : 'OFF'}
              </button>
            </div>

            <div
              ref={stageRef}
              className={`dr-tle-stage ${orientation === 'portrait' ? 'is-portrait' : ''} ${snapToGrid ? 'has-grid' : ''}`}
              data-testid="tle-preview-stage"
            >
              <div className="dr-tle-safe-frame" aria-hidden="true" />
              {TOUCH_CONTROL_GROUP_IDS.map((id) => {
                const placement = activeLayout[id];
                const box = getTouchControlBoxPct(id, placement, orientation);
                const isSelected = id === selectedId;
                const isOverlapping = overlappingSet.has(id);
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`tle-node-${id}`}
                    aria-label={t(GROUP_LABEL_KEYS[id], lang)}
                    aria-pressed={isSelected}
                    className={`dr-tle-control-node ${isSelected ? 'is-selected' : ''} ${isOverlapping ? 'is-overlapping' : ''}`}
                    style={{
                      left: `${placement.xPct}%`,
                      top: `${placement.yPct}%`,
                      width: `${box.width}%`,
                      height: `${box.height}%`,
                      opacity: placement.opacity,
                    }}
                    onClick={() => {
                      setSelectedId(id);
                      playUiSound('focus');
                    }}
                    onPointerDown={(ev) => onNodePointerDown(id, ev)}
                    onPointerMove={(ev) => onNodePointerMove(id, ev)}
                    onPointerUp={(ev) => onNodePointerUp(id, ev)}
                  >
                    <span>{t(GROUP_LABEL_KEYS[id], lang)}</span>
                    <span className="dr-tle-control-meta">
                      {Math.round(placement.scale * 100)}%
                    </span>
                  </button>
                );
              })}
            </div>

            {overlaps.length > 0 && (
              <div
                className="dr-tle-alert is-danger"
                role="alert"
                data-testid="tle-overlap-warning"
              >
                <IconHazard size={16} />
                <span>{t('touch.overlapWarning', lang, { pairs: overlapSummary })}</span>
              </div>
            )}
            {safeAreaHit && (
              <div className="dr-tle-alert" role="status" data-testid="tle-safe-area-warning">
                <span>{t('touch.safeAreaNotice', lang)}</span>
              </div>
            )}
          </div>

          <aside className="dr-tle-inspector">
            <div className="dr-tle-section">
              <div className="dr-tle-section-title">{t('touch.presets', lang)}</div>
              <div className="dr-tle-chip-grid">
                {PRESET_OPTIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`dr-btn dr-btn-sm ${draft.preset === p.id ? 'dr-btn-primary' : ''}`}
                    data-testid={`tle-preset-${p.id}`}
                    onClick={() => handleSelectPreset(p.id)}
                  >
                    {t(p.labelKey, lang)}
                  </button>
                ))}
              </div>
            </div>

            <div className="dr-tle-section">
              <div className="dr-tle-section-title">{t('touch.selectedControl', lang)}</div>
              <div className="dr-tle-chip-grid">
                {TOUCH_CONTROL_GROUP_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`dr-btn dr-btn-sm ${selectedId === id ? 'dr-btn-amber-outline' : ''}`}
                    data-testid={`tle-select-${id}`}
                    onClick={() => {
                      setSelectedId(id);
                      playUiSound('focus');
                    }}
                  >
                    {t(GROUP_LABEL_KEYS[id], lang)}
                  </button>
                ))}
              </div>

              <div className="dr-tle-slider-row">
                <label className="dr-tle-slider-head" htmlFor="tle-scale-range">
                  <span>{t('touch.size', lang)}</span>
                  <strong data-testid="tle-scale-value">
                    {Math.round(selectedPlacement.scale * 100)}%
                  </strong>
                </label>
                <input
                  id="tle-scale-range"
                  type="range"
                  min={Math.round(TOUCH_SCALE_MIN * 100)}
                  max={Math.round(TOUCH_SCALE_MAX * 100)}
                  step={1}
                  value={Math.round(selectedPlacement.scale * 100)}
                  data-testid="tle-scale-slider"
                  onChange={(ev) =>
                    updateControlPlacement(
                      selectedId,
                      { scale: Number(ev.target.value) / 100 },
                      true,
                    )
                  }
                />
              </div>

              <div className="dr-tle-slider-row">
                <label className="dr-tle-slider-head" htmlFor="tle-opacity-range">
                  <span>{t('touch.opacity', lang)}</span>
                  <strong data-testid="tle-opacity-value">
                    {Math.round(selectedPlacement.opacity * 100)}%
                  </strong>
                </label>
                <input
                  id="tle-opacity-range"
                  type="range"
                  min={Math.round(TOUCH_OPACITY_MIN * 100)}
                  max={Math.round(TOUCH_OPACITY_MAX * 100)}
                  step={1}
                  value={Math.round(selectedPlacement.opacity * 100)}
                  data-testid="tle-opacity-slider"
                  onChange={(ev) =>
                    updateControlPlacement(
                      selectedId,
                      { opacity: Number(ev.target.value) / 100 },
                      true,
                    )
                  }
                />
              </div>

              <div className="dr-map-stat-row">
                <span className="dr-map-stat-label">{t('touch.position', lang)}</span>
                <span className="dr-map-stat-value" data-testid="tle-pos-readout">
                  X {Math.round(selectedPlacement.xPct)}% · Y {Math.round(selectedPlacement.yPct)}%
                </span>
              </div>
            </div>

            <div className="dr-tle-section">
              <div className="dr-tle-section-title">{t('touch.nudge', lang)}</div>
              <div className="dr-tle-nudge-pad">
                <span />
                <button
                  type="button"
                  className="dr-btn dr-btn-sm"
                  data-testid="tle-nudge-up"
                  aria-label="Nudge up"
                  onClick={() => handleNudge(0, -1)}
                >
                  <IconChevronUp size={16} />
                </button>
                <span />
                <button
                  type="button"
                  className="dr-btn dr-btn-sm"
                  data-testid="tle-nudge-left"
                  aria-label="Nudge left"
                  onClick={() => handleNudge(-1, 0)}
                >
                  <IconChevronLeft size={16} />
                </button>
                <span />
                <button
                  type="button"
                  className="dr-btn dr-btn-sm"
                  data-testid="tle-nudge-right"
                  aria-label="Nudge right"
                  onClick={() => handleNudge(1, 0)}
                >
                  <IconChevronRight size={16} />
                </button>
                <span />
                <button
                  type="button"
                  className="dr-btn dr-btn-sm"
                  data-testid="tle-nudge-down"
                  aria-label="Nudge down"
                  onClick={() => handleNudge(0, 1)}
                >
                  <IconChevronDown size={16} />
                </button>
                <span />
              </div>
              <div className="dr-tle-chip-grid">
                <button
                  type="button"
                  className="dr-btn dr-btn-sm"
                  data-testid="tle-reset-selected"
                  onClick={handleResetSelected}
                >
                  {t('touch.resetSelected', lang)}
                </button>
                <button
                  type="button"
                  className="dr-btn dr-btn-sm dr-btn-danger"
                  data-testid="tle-reset-all"
                  onClick={handleResetAll}
                >
                  {t('touch.resetAll', lang)}
                </button>
              </div>
            </div>
          </aside>
        </div>

        <div className="dr-modal-footer">
          <button
            type="button"
            className="dr-btn"
            data-testid="tle-cancel"
            onClick={handleCancel}
          >
            {t('touch.cancel', lang)}
          </button>
          <button
            type="button"
            className="dr-btn dr-btn-primary"
            data-testid="tle-apply"
            onClick={handleApply}
          >
            {t('touch.apply', lang)}
          </button>
        </div>
      </div>
    </div>
  );
};
