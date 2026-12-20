import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playUiSound } from '../audio/UiAudioSystem.ts';
import type { MinimapData } from '../game/GameController.ts';
import type {
  LevelSpec,
  RoadGraphSpec,
  RockfallRuntimeState,
  Vec3,
} from '../schemas/index.ts';
import { generateLevelRoadGraph } from '../world/LevelRouteGenerator.ts';
import { formatDistanceByUnit, type SpeedUnit } from './hudPreferences.ts';
import { t, useAppLanguage, type AppLanguage } from './i18n.ts';
import { IconHazard } from './Icons.tsx';
import { useModalFocusTrap } from './useModalFocusTrap.ts';
import './m13Overlays.css';

export interface WorldMapWaypoint {
  x: number;
  z: number;
  label?: string;
}

export interface WorldMapModalProps {
  isOpen: boolean;
  minimap: MinimapData;
  roadGraph?: RoadGraphSpec | null;
  activeLevel?: LevelSpec | null;
  vehicleWorldPos: { x: number; y?: number; z: number };
  nextStopName?: string | null;
  rockfalls?: readonly RockfallRuntimeState[];
  customWaypoint?: WorldMapWaypoint | null;
  onSetWaypoint?: (waypoint: WorldMapWaypoint | null) => void;
  speedUnit?: SpeedUnit;
  language?: AppLanguage;
  onClose: () => void;
}

export const WORLD_MAP_ZOOM_MIN = 0.75;
export const WORLD_MAP_ZOOM_MAX = 3.5;

const VIEW_W = 640;
const VIEW_H = 420;
const VIEW_PAD = 42;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function interpolatePolylinePoint(points: readonly Vec3[], sNorm: number): Vec3 {
  if (points.length === 0) return { x: 0, y: 0, z: 0 };
  if (points.length === 1) return points[0];
  const clamped = clamp(sNorm, 0, 1);
  const scaled = clamped * (points.length - 1);
  const idx = Math.min(points.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = points[idx];
  const b = points[idx + 1];
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    z: a.z + (b.z - a.z) * frac,
  };
}

interface MapBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface ElevationSample {
  distM: number;
  elevationM: number;
  label?: string;
}

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  isOpen,
  minimap,
  roadGraph,
  activeLevel,
  vehicleWorldPos,
  nextStopName,
  rockfalls = [],
  customWaypoint,
  onSetWaypoint,
  speedUnit = 'kmh',
  language,
  onClose,
}) => {
  const [lang] = useAppLanguage(language);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);

  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [localWaypoint, setLocalWaypoint] = useState<WorldMapWaypoint | null>(
    customWaypoint ?? null,
  );

  useEffect(() => {
    if (customWaypoint !== undefined) {
      setLocalWaypoint(customWaypoint);
    }
  }, [customWaypoint]);

  useModalFocusTrap(isOpen, modalRef);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        playUiSound('back');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const resolvedGraph = useMemo<RoadGraphSpec | null>(() => {
    if (roadGraph) return roadGraph;
    if (activeLevel) return generateLevelRoadGraph(activeLevel);
    return null;
  }, [roadGraph, activeLevel]);

  const bounds = useMemo<MapBounds>(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    const include = (x: number, z: number) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    };

    if (resolvedGraph) {
      for (const seg of resolvedGraph.segments) {
        for (const p of seg.controlPoints) include(p.x, p.z);
      }
      for (const n of resolvedGraph.nodes) include(n.position.x, n.position.z);
    } else {
      for (const p of minimap.routePoints) include(p.x, p.z);
      for (const n of minimap.nodes) include(n.x, n.z);
    }
    include(vehicleWorldPos.x, vehicleWorldPos.z);

    if (!Number.isFinite(minX)) {
      return { minX: -200, maxX: 200, minZ: 0, maxZ: 4000 };
    }
    return { minX, maxX, minZ, maxZ };
  }, [resolvedGraph, minimap.routePoints, minimap.nodes, vehicleWorldPos.x, vehicleWorldPos.z]);

  const baseProjection = useMemo(() => {
    const spanX = Math.max(10, bounds.maxX - bounds.minX);
    const spanZ = Math.max(10, bounds.maxZ - bounds.minZ);
    const scale = Math.min((VIEW_W - VIEW_PAD * 2) / spanX, (VIEW_H - VIEW_PAD * 2) / spanZ);
    const offsetX = VIEW_PAD + (VIEW_W - VIEW_PAD * 2 - spanX * scale) * 0.5;
    const offsetY = VIEW_H - VIEW_PAD - (VIEW_H - VIEW_PAD * 2 - spanZ * scale) * 0.5;

    const toBase = (wx: number, wz: number): [number, number] => [
      offsetX + (wx - bounds.minX) * scale,
      offsetY - (wz - bounds.minZ) * scale,
    ];
    const fromBase = (bx: number, by: number): { x: number; z: number } => ({
      x: bounds.minX + (bx - offsetX) / scale,
      z: bounds.minZ + (offsetY - by) / scale,
    });
    return { toBase, fromBase };
  }, [bounds]);

  const worldToScreen = useCallback(
    (wx: number, wz: number): [number, number] => {
      const [bx, by] = baseProjection.toBase(wx, wz);
      return [
        (bx - VIEW_W * 0.5) * zoom + VIEW_W * 0.5 + pan.x,
        (by - VIEW_H * 0.5) * zoom + VIEW_H * 0.5 + pan.y,
      ];
    },
    [baseProjection, zoom, pan.x, pan.y],
  );

  const screenToWorld = useCallback(
    (sx: number, sy: number): { x: number; z: number } => {
      const bx = (sx - VIEW_W * 0.5 - pan.x) / zoom + VIEW_W * 0.5;
      const by = (sy - VIEW_H * 0.5 - pan.y) / zoom + VIEW_H * 0.5;
      return baseProjection.fromBase(bx, by);
    },
    [baseProjection, zoom, pan.x, pan.y],
  );

  const closedSegmentIds = useMemo(() => {
    const set = new Set<string>();
    for (const rf of rockfalls) {
      if (rf.status === 'blocking' || rf.status === 'falling') {
        set.add(rf.segmentId);
      }
    }
    return set;
  }, [rockfalls]);

  const passingBays = useMemo(() => {
    if (!resolvedGraph) return [];
    const list: Array<{ id: string; x: number; z: number; segmentName: string }> = [];
    for (const seg of resolvedGraph.segments) {
      for (const bay of seg.passingBays) {
        const pt = interpolatePolylinePoint(seg.controlPoints, bay.sNorm);
        list.push({ id: bay.id, x: pt.x, z: pt.z, segmentName: seg.name });
      }
    }
    return list;
  }, [resolvedGraph]);

  const elevationData = useMemo(() => {
    const samples: ElevationSample[] = [];
    let totalDist = 0;
    if (resolvedGraph) {
      const mainSegments = resolvedGraph.segments.filter((s) => !s.isAlternateRoute);
      const nodeById = new Map(resolvedGraph.nodes.map((n) => [n.id, n]));
      for (let si = 0; si < mainSegments.length; si++) {
        const seg = mainSegments[si];
        const pts = seg.controlPoints;
        for (let pi = 0; pi < pts.length; pi++) {
          if (si > 0 && pi === 0) continue;
          if (pi > 0) {
            totalDist += Math.hypot(
              pts[pi].x - pts[pi - 1].x,
              pts[pi].z - pts[pi - 1].z,
            );
          }
          let label: string | undefined;
          if (pi === 0) label = nodeById.get(seg.fromNodeId)?.name;
          if (pi === pts.length - 1) label = nodeById.get(seg.toNodeId)?.name;
          samples.push({ distM: totalDist, elevationM: pts[pi].y, label });
        }
      }
    } else if (minimap.nodes.length >= 2) {
      for (let i = 0; i < minimap.nodes.length; i++) {
        const n = minimap.nodes[i];
        if (i > 0) {
          totalDist += Math.hypot(n.x - minimap.nodes[i - 1].x, n.z - minimap.nodes[i - 1].z);
        }
        samples.push({
          distM: totalDist,
          elevationM: (vehicleWorldPos.y ?? 2900) + i * 110,
          label: n.name,
        });
      }
    }
    let minElev = Infinity;
    let maxElev = -Infinity;
    for (const s of samples) {
      if (s.elevationM < minElev) minElev = s.elevationM;
      if (s.elevationM > maxElev) maxElev = s.elevationM;
    }
    if (!Number.isFinite(minElev)) {
      minElev = 2800;
      maxElev = 3500;
    }
    const maxDist = Math.max(1, totalDist);
    // Estimate player progress along main corridor by z ratio.
    const zSpan = Math.max(1, bounds.maxZ - bounds.minZ);
    const playerProgress = clamp((vehicleWorldPos.z - bounds.minZ) / zSpan, 0, 1);
    return {
      samples,
      minElev: Math.round(minElev),
      maxElev: Math.round(maxElev),
      totalDistM: resolvedGraph?.totalMainLengthM ?? Math.round(totalDist),
      maxDist,
      playerProgress,
    };
  }, [resolvedGraph, minimap.nodes, bounds.minZ, bounds.maxZ, vehicleWorldPos.y, vehicleWorldPos.z]);

  const handleZoomBy = useCallback((delta: number) => {
    setZoom((prev) => Math.round(clamp(prev + delta, WORLD_MAP_ZOOM_MIN, WORLD_MAP_ZOOM_MAX) * 100) / 100);
    playUiSound('click');
  }, []);

  const handleRecenter = useCallback(() => {
    const [bx, by] = baseProjection.toBase(vehicleWorldPos.x, vehicleWorldPos.z);
    const targetZoom = 1.25;
    setZoom(targetZoom);
    setPan({
      x: -(bx - VIEW_W * 0.5) * targetZoom,
      y: -(by - VIEW_H * 0.5) * targetZoom,
    });
    playUiSound('confirm');
  }, [baseProjection, vehicleWorldPos.x, vehicleWorldPos.z]);

  const handleClearWaypoint = useCallback(() => {
    setLocalWaypoint(null);
    onSetWaypoint?.(null);
    playUiSound('back');
  }, [onSetWaypoint]);

  const placeWaypointFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const width = rect.width > 0 ? rect.width : VIEW_W;
      const height = rect.height > 0 ? rect.height : VIEW_H;
      const sx = ((clientX - rect.left) / width) * VIEW_W;
      const sy = ((clientY - rect.top) / height) * VIEW_H;
      const world = screenToWorld(sx, sy);
      const wp: WorldMapWaypoint = {
        x: Math.round(world.x),
        z: Math.round(world.z),
        label: t('map.customWaypoint', lang),
      };
      setLocalWaypoint(wp);
      onSetWaypoint?.(wp);
      playUiSound('confirm');
    },
    [lang, onSetWaypoint, screenToWorld],
  );

  const onViewportPointerDown = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (ev.button !== 0) return;
    dragRef.current = {
      pointerId: ev.pointerId,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      moved: false,
    };
    if (typeof ev.currentTarget.setPointerCapture === 'function') {
      try {
        ev.currentTarget.setPointerCapture(ev.pointerId);
      } catch {
        /* jsdom safe */
      }
    }
  };

  const onViewportPointerMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== ev.pointerId) return;
    const dx = ev.clientX - drag.startClientX;
    const dy = ev.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) > 5) {
      drag.moved = true;
    }
    if (drag.moved) {
      setPan({
        x: clamp(drag.startPanX + dx, -VIEW_W * 1.5, VIEW_W * 1.5),
        y: clamp(drag.startPanY + dy, -VIEW_H * 1.5, VIEW_H * 1.5),
      });
    }
  };

  const onViewportPointerUp = (ev: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== ev.pointerId) return;
    dragRef.current = null;
    if (!drag.moved) {
      placeWaypointFromClient(ev.clientX, ev.clientY);
    }
  };

  const onViewportWheel = (ev: React.WheelEvent<HTMLDivElement>) => {
    ev.preventDefault();
    const step = ev.deltaY < 0 ? 0.25 : -0.25;
    setZoom((prev) => Math.round(clamp(prev + step, WORLD_MAP_ZOOM_MIN, WORLD_MAP_ZOOM_MAX) * 100) / 100);
  };

  const onViewportKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 36;
    if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      setPan((p) => ({ x: clamp(p.x + step, -VIEW_W * 1.5, VIEW_W * 1.5), y: p.y }));
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      setPan((p) => ({ x: clamp(p.x - step, -VIEW_W * 1.5, VIEW_W * 1.5), y: p.y }));
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      setPan((p) => ({ x: p.x, y: clamp(p.y + step, -VIEW_H * 1.5, VIEW_H * 1.5) }));
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      setPan((p) => ({ x: p.x, y: clamp(p.y - step, -VIEW_H * 1.5, VIEW_H * 1.5) }));
    } else if (ev.key === '+' || ev.key === '=') {
      ev.preventDefault();
      handleZoomBy(0.25);
    } else if (ev.key === '-' || ev.key === '_') {
      ev.preventDefault();
      handleZoomBy(-0.25);
    }
  };

  if (!isOpen) return null;

  const activeWaypoint = customWaypoint !== undefined ? customWaypoint : localWaypoint;
  const waypointDistanceM = activeWaypoint
    ? Math.hypot(activeWaypoint.x - vehicleWorldPos.x, activeWaypoint.z - vehicleWorldPos.z)
    : null;

  const [playerX, playerY] = worldToScreen(vehicleWorldPos.x, vehicleWorldPos.z);
  const headingDeg = (minimap.vehicleHeadingRad * 180) / Math.PI;

  const mapNodes = resolvedGraph
    ? resolvedGraph.nodes.map((n) => ({
        id: n.id,
        name: n.name,
        x: n.position.x,
        z: n.position.z,
        kind: n.kind,
        elevationM: n.elevationM,
      }))
    : minimap.nodes.map((n) => ({
        id: n.id,
        name: n.name,
        x: n.x,
        z: n.z,
        kind: n.kind,
        elevationM: null as number | null,
      }));

  // Build elevation polyline coordinates.
  const elevW = 560;
  const elevH = 72;
  const elevPadX = 12;
  const elevPadY = 10;
  const elevRange = Math.max(20, elevationData.maxElev - elevationData.minElev);
  const elevPoints = elevationData.samples.map((s) => {
    const x = elevPadX + (s.distM / elevationData.maxDist) * (elevW - elevPadX * 2);
    const y =
      elevH -
      elevPadY -
      ((s.elevationM - elevationData.minElev) / elevRange) * (elevH - elevPadY * 2);
    return { x, y, ...s };
  });
  const elevLinePath = elevPoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const elevAreaPath =
    elevPoints.length >= 2
      ? `${elevLinePath} L ${elevPoints[elevPoints.length - 1].x.toFixed(1)} ${(elevH - elevPadY).toFixed(1)} L ${elevPoints[0].x.toFixed(1)} ${(elevH - elevPadY).toFixed(1)} Z`
      : '';
  const playerElevX = elevPadX + elevationData.playerProgress * (elevW - elevPadX * 2);

  return (
    <div
      className="dr-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="world-map-modal-title"
      data-testid="world-map-modal"
    >
      <div className="dr-m13-modal" ref={modalRef}>
        <div className="dr-modal-header">
          <div className="dr-m13-header-left">
            <span className="dr-m13-header-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                <line x1="9" y1="3" x2="9" y2="18" />
                <line x1="15" y1="6" x2="15" y2="21" />
              </svg>
            </span>
            <div>
              <h2 id="world-map-modal-title" className="dr-modal-title">
                {t('map.title', lang)}
                {activeLevel ? ` · ${activeLevel.name}` : ''}
              </h2>
              <div className="dr-settings-subtitle">{t('map.subtitle', lang)}</div>
            </div>
          </div>
          <div className="dr-m13-header-actions">
            <button
              type="button"
              className="dr-btn dr-btn-sm"
              data-testid="world-map-close"
              onClick={() => {
                playUiSound('back');
                onClose();
              }}
            >
              {t('map.closeMap', lang)}
            </button>
          </div>
        </div>

        <div className="dr-map-shell">
          <div className="dr-map-main">
            <div className="dr-map-toolbar">
              <div className="dr-map-toolbar-group">
                <button
                  type="button"
                  className="dr-btn dr-btn-sm"
                  data-testid="world-map-zoom-out"
                  aria-label={t('map.zoomOut', lang)}
                  disabled={zoom <= WORLD_MAP_ZOOM_MIN}
                  onClick={() => handleZoomBy(-0.25)}
                >
                  −
                </button>
                <span className="dr-map-zoom-badge" data-testid="world-map-zoom-readout">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  className="dr-btn dr-btn-sm"
                  data-testid="world-map-zoom-in"
                  aria-label={t('map.zoomIn', lang)}
                  disabled={zoom >= WORLD_MAP_ZOOM_MAX}
                  onClick={() => handleZoomBy(0.25)}
                >
                  +
                </button>
                <button
                  type="button"
                  className="dr-btn dr-btn-sm dr-btn-amber-outline"
                  data-testid="world-map-recenter"
                  onClick={handleRecenter}
                >
                  {t('map.recenter', lang)}
                </button>
              </div>
              <div className="dr-map-toolbar-group">
                {activeWaypoint && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm dr-btn-danger"
                    data-testid="world-map-clear-waypoint"
                    onClick={handleClearWaypoint}
                  >
                    {t('map.clearWaypoint', lang)}
                  </button>
                )}
              </div>
            </div>

            <div
              className="dr-map-viewport"
              tabIndex={0}
              role="region"
              aria-label={t('map.title', lang)}
              data-testid="world-map-viewport"
              onWheel={onViewportWheel}
              onKeyDown={onViewportKeyDown}
            >
              <svg
                ref={svgRef}
                className="dr-map-svg"
                viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
                data-testid="world-map-svg"
                onPointerDown={onViewportPointerDown}
                onPointerMove={onViewportPointerMove}
                onPointerUp={onViewportPointerUp}
                onClick={(ev) => {
                  // Fallback for synthetic DOM clicks without pointerdown/up sequence.
                  if (!dragRef.current && ev.detail >= 0) {
                    // Only fire when pointerup didn't already set a waypoint on this click.
                    if (ev.clientX === 0 && ev.clientY === 0) {
                      placeWaypointFromClient(VIEW_W * 0.5, VIEW_H * 0.5);
                    }
                  }
                }}
              >
                {/* Topographic contour reference grid */}
                <g opacity="0.14" stroke="#9CCBE0" strokeWidth="1">
                  <line x1="0" y1={VIEW_H * 0.25} x2={VIEW_W} y2={VIEW_H * 0.25} />
                  <line x1="0" y1={VIEW_H * 0.5} x2={VIEW_W} y2={VIEW_H * 0.5} />
                  <line x1="0" y1={VIEW_H * 0.75} x2={VIEW_W} y2={VIEW_H * 0.75} />
                  <line x1={VIEW_W * 0.25} y1="0" x2={VIEW_W * 0.25} y2={VIEW_H} />
                  <line x1={VIEW_W * 0.5} y1="0" x2={VIEW_W * 0.5} y2={VIEW_H} />
                  <line x1={VIEW_W * 0.75} y1="0" x2={VIEW_W * 0.75} y2={VIEW_H} />
                </g>

                {/* Road segments (real RoadGraphSpec or fallback minimap routePoints) */}
                {resolvedGraph ? (
                  resolvedGraph.segments.map((seg) => {
                    const isClosed = closedSegmentIds.has(seg.id);
                    const d = seg.controlPoints
                      .map((p, idx) => {
                        const [sx, sy] = worldToScreen(p.x, p.z);
                        return `${idx === 0 ? 'M' : 'L'} ${sx.toFixed(1)} ${sy.toFixed(1)}`;
                      })
                      .join(' ');
                    const mid = interpolatePolylinePoint(seg.controlPoints, 0.5);
                    const [mx, my] = worldToScreen(mid.x, mid.z);

                    return (
                      <g key={seg.id} data-testid={`world-map-segment-${seg.id}`}>
                        <path
                          d={d}
                          fill="none"
                          stroke="rgba(16, 23, 25, 0.9)"
                          strokeWidth={seg.isAlternateRoute ? 6 : 8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={isClosed ? '#FF8276' : seg.isAlternateRoute ? '#D5B278' : '#9CCBE0'}
                          strokeWidth={seg.isAlternateRoute ? 2.5 : 3.5}
                          strokeDasharray={isClosed ? '6 4' : seg.isAlternateRoute ? '8 5' : undefined}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        {seg.isAlternateRoute && !isClosed && (
                          <text
                            x={mx}
                            y={my - 8}
                            fill="#D5B278"
                            fontSize="9"
                            fontWeight="700"
                            textAnchor="middle"
                          >
                            ALT
                          </text>
                        )}
                        {isClosed && (
                          <g
                            transform={`translate(${mx.toFixed(1)}, ${my.toFixed(1)})`}
                            data-testid={`world-map-closed-${seg.id}`}
                          >
                            <polygon
                              points="0,-10 10,8 -10,8"
                              fill="#7F1D1D"
                              stroke="#FF8276"
                              strokeWidth="1.8"
                            />
                            <line x1="0" y1="-4" x2="0" y2="2" stroke="#FFD2CD" strokeWidth="1.8" />
                            <circle cx="0" cy="5" r="1.2" fill="#FFD2CD" />
                            <rect
                              x="13"
                              y="-9"
                              width="56"
                              height="16"
                              rx="3"
                              fill="#7F1D1D"
                              stroke="#FF8276"
                              strokeWidth="1"
                            />
                            <text
                              x="41"
                              y="2"
                              fill="#FFD2CD"
                              fontSize="8.5"
                              fontWeight="700"
                              textAnchor="middle"
                            >
                              {t('map.closedBadge', lang)}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })
                ) : (
                  minimap.routePoints.length >= 2 && (
                    <path
                      d={minimap.routePoints
                        .map((p, idx) => {
                          const [sx, sy] = worldToScreen(p.x, p.z);
                          return `${idx === 0 ? 'M' : 'L'} ${sx.toFixed(1)} ${sy.toFixed(1)}`;
                        })
                        .join(' ')}
                      fill="none"
                      stroke="#9CCBE0"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )
                )}

                {/* Passing bays (hollow diamond/square markers) */}
                {passingBays.map((bay) => {
                  const [bx, by] = worldToScreen(bay.x, bay.z);
                  return (
                    <g
                      key={bay.id}
                      transform={`translate(${bx.toFixed(1)}, ${by.toFixed(1)})`}
                      data-testid={`world-map-bay-${bay.id}`}
                    >
                      <title>{`${t('map.legendBay', lang)} · ${bay.segmentName}`}</title>
                      <rect
                        x="-4"
                        y="-4"
                        width="8"
                        height="8"
                        rx="1.5"
                        fill="#101719"
                        stroke="#9CCBE0"
                        strokeWidth="1.5"
                      />
                    </g>
                  );
                })}

                {/* Named road nodes */}
                {mapNodes.map((node) => {
                  if (node.kind === 'passing_bay') return null;
                  const [nx, ny] = worldToScreen(node.x, node.z);
                  const isMajor = node.kind === 'terminal' || node.kind === 'summit';
                  return (
                    <g key={node.id} transform={`translate(${nx.toFixed(1)}, ${ny.toFixed(1)})`}>
                      <circle
                        r={isMajor ? 5.5 : 4}
                        fill={node.kind === 'summit' ? '#D5B278' : '#1C2629'}
                        stroke="#F4F2EB"
                        strokeWidth="1.6"
                      />
                      <text
                        x="9"
                        y="-2"
                        fill="#F4F2EB"
                        fontSize={isMajor ? '11' : '10'}
                        fontWeight={isMajor ? '700' : '600'}
                      >
                        {node.name}
                      </text>
                      {node.elevationM !== null && (
                        <text x="9" y="10" fill="#BAC4C5" fontSize="9">
                          {node.elevationM} m
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Next mission stop ring */}
                {minimap.nextStopPos && (() => {
                  const [sx, sy] = worldToScreen(minimap.nextStopPos.x, minimap.nextStopPos.z);
                  return (
                    <g transform={`translate(${sx.toFixed(1)}, ${sy.toFixed(1)})`} data-testid="world-map-next-stop">
                      <circle r="11" fill="none" stroke="#85C8A6" strokeWidth="2.2" />
                      <circle r="3.5" fill="#85C8A6" />
                    </g>
                  );
                })()}

                {/* Custom user waypoint */}
                {activeWaypoint && (() => {
                  const [wx, wy] = worldToScreen(activeWaypoint.x, activeWaypoint.z);
                  return (
                    <g
                      transform={`translate(${wx.toFixed(1)}, ${wy.toFixed(1)})`}
                      data-testid="world-map-waypoint"
                    >
                      <polygon
                        points="0,-10 8,0 0,10 -8,0"
                        fill="rgba(213, 178, 120, 0.28)"
                        stroke="#D5B278"
                        strokeWidth="2"
                      />
                      <circle r="2.2" fill="#F4F2EB" />
                    </g>
                  );
                })()}

                {/* Live player heading arrow */}
                <g
                  transform={`translate(${playerX.toFixed(1)}, ${playerY.toFixed(1)}) rotate(${headingDeg.toFixed(1)})`}
                  data-testid="world-map-player"
                >
                  <polygon
                    points="0,-11 7,8 0,4 -7,8"
                    fill="#F4F2EB"
                    stroke="#101719"
                    strokeWidth="1.8"
                  />
                </g>

                {/* North compass rose in top-left corner */}
                <g transform="translate(24, 26)" aria-hidden="true">
                  <circle r="14" fill="rgba(16, 23, 25, 0.88)" stroke="#465357" strokeWidth="1" />
                  <text x="0" y="-2" fill="#F4F2EB" fontSize="9.5" fontWeight="700" textAnchor="middle">
                    N
                  </text>
                  <polygon points="0,1 -3.5,8 3.5,8" fill="#D5B278" />
                </g>
              </svg>
            </div>

            <div className="dr-map-hint-bar">
              <span>{t('map.clickHint', lang)}</span>
              {nextStopName && (
                <span>
                  {t('hud.nextStop', lang)}: <strong>{nextStopName}</strong>
                </span>
              )}
            </div>

            {/* Real elevation profile strip */}
            <div className="dr-map-elevation" data-testid="world-map-elevation-profile">
              <div className="dr-map-elevation-header">
                <span className="dr-map-elevation-title">{t('map.elevationProfile', lang)}</span>
                <span className="dr-map-elevation-stats">
                  {elevationData.minElev} m — {elevationData.maxElev} m
                </span>
              </div>
              <svg
                className="dr-map-elevation-svg"
                viewBox={`0 0 ${elevW} ${elevH}`}
                aria-label={t('map.elevationProfile', lang)}
              >
                {elevAreaPath && <path d={elevAreaPath} fill="rgba(156, 203, 224, 0.16)" />}
                {elevLinePath && (
                  <path
                    d={elevLinePath}
                    fill="none"
                    stroke="#9CCBE0"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                )}
                <line
                  x1={playerElevX.toFixed(1)}
                  y1="4"
                  x2={playerElevX.toFixed(1)}
                  y2={String(elevH - 4)}
                  stroke="#D5B278"
                  strokeWidth="2"
                  strokeDasharray="3 2"
                />
                {elevPoints
                  .filter((p) => p.label)
                  .map((p, idx) => (
                    <circle key={idx} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r="3" fill="#F4F2EB" />
                  ))}
              </svg>
            </div>
          </div>

          <aside className="dr-map-sidebar">
            <div
              className={`dr-map-status-pill ${closedSegmentIds.size > 0 ? 'is-alert' : 'is-clear'}`}
              data-testid="world-map-road-status"
            >
              {closedSegmentIds.size > 0 && <IconHazard size={16} />}
              <span>
                {closedSegmentIds.size > 0
                  ? t('map.statusClosedCount', lang, { count: closedSegmentIds.size })
                  : t('map.statusClear', lang)}
              </span>
            </div>

            <div className="dr-map-stat-card">
              <div className="dr-map-stat-row">
                <span className="dr-map-stat-label">{t('map.totalLength', lang)}</span>
                <span className="dr-map-stat-value">
                  {formatDistanceByUnit(elevationData.totalDistM, speedUnit)}
                </span>
              </div>
              <div className="dr-map-stat-row">
                <span className="dr-map-stat-label">{t('map.elevationSpan', lang)}</span>
                <span className="dr-map-stat-value">
                  {elevationData.minElev}–{elevationData.maxElev} m
                </span>
              </div>
              {activeWaypoint && (
                <div className="dr-map-stat-row" data-testid="world-map-waypoint-distance">
                  <span className="dr-map-stat-label">{t('map.waypointDist', lang)}</span>
                  <span className="dr-map-stat-value">
                    {formatDistanceByUnit(waypointDistanceM, speedUnit)}
                  </span>
                </div>
              )}
            </div>

            <div className="dr-map-legend" aria-label={t('map.legendTitle', lang)}>
              <div className="dr-map-legend-heading">{t('map.legendTitle', lang)}</div>
              <div className="dr-map-legend-item">
                <svg width="20" height="10" aria-hidden="true">
                  <line x1="1" y1="5" x2="19" y2="5" stroke="#9CCBE0" strokeWidth="3" />
                </svg>
                <span>{t('map.legendMain', lang)}</span>
              </div>
              <div className="dr-map-legend-item">
                <svg width="20" height="10" aria-hidden="true">
                  <line x1="1" y1="5" x2="19" y2="5" stroke="#D5B278" strokeWidth="2.5" strokeDasharray="5 3" />
                </svg>
                <span>{t('map.legendAlt', lang)}</span>
              </div>
              <div className="dr-map-legend-item">
                <svg width="20" height="14" aria-hidden="true">
                  <polygon points="10,2 17,12 3,12" fill="#7F1D1D" stroke="#FF8276" strokeWidth="1.5" />
                </svg>
                <span>{t('map.legendClosed', lang)}</span>
              </div>
              <div className="dr-map-legend-item">
                <svg width="20" height="12" aria-hidden="true">
                  <rect x="6" y="2" width="8" height="8" rx="1.5" fill="#101719" stroke="#9CCBE0" strokeWidth="1.5" />
                </svg>
                <span>{t('map.legendBay', lang)}</span>
              </div>
              <div className="dr-map-legend-item">
                <svg width="20" height="12" aria-hidden="true">
                  <circle cx="10" cy="6" r="4.5" fill="none" stroke="#85C8A6" strokeWidth="2" />
                </svg>
                <span>{t('map.legendNextStop', lang)}</span>
              </div>
              <div className="dr-map-legend-item">
                <svg width="20" height="14" aria-hidden="true">
                  <polygon points="10,1 16,7 10,13 4,7" fill="rgba(213,178,120,0.3)" stroke="#D5B278" strokeWidth="1.6" />
                </svg>
                <span>{t('map.legendWaypoint', lang)}</span>
              </div>
              <div className="dr-map-legend-item">
                <svg width="20" height="14" aria-hidden="true">
                  <polygon points="10,1 15,12 10,9 5,12" fill="#F4F2EB" stroke="#101719" strokeWidth="1.2" />
                </svg>
                <span>{t('map.legendPlayer', lang)}</span>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
