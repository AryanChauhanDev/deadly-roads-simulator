import React, { useEffect, useMemo, useRef } from 'react';
import type { MinimapData } from '../game/GameController.ts';

export interface MinimapProps {
  minimap: MinimapData;
  vehicleWorldPos: { x: number; z: number };
  nextStopName?: string | null;
  onClick?: () => void;
}

export const MINIMAP_CANVAS_WIDTH = 184;
export const MINIMAP_CANVAS_HEIGHT = 148;
export const MINIMAP_PAD_PX = 14;
export const MINIMAP_MARGIN_X_PX = 6;
export const MINIMAP_MARGIN_Y_PX = 6;
export const MINIMAP_LABEL_FONT_HEIGHT_PX = 10;

/**
 * Exact bounding box of the top-left North ("N" + pointer arrow) compass glyph
 * drawn at center x=13, y=4..21 on the minimap canvas.
 */
export const MINIMAP_COMPASS_RECT = {
  left: 8,
  top: 4,
  right: 18,
  bottom: 22,
} as const;

/** Minimum clearance (px) required between any route node label and the compass glyph. */
export const MINIMAP_COMPASS_CLEARANCE_PX = 6;

export interface MinimapRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface MinimapBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MinimapLabelPlacement {
  x: number;
  y: number;
  textAlign: 'left' | 'right';
  maxWidth: number;
  rect: MinimapRect;
}

export function computeMinimapBounds(
  routePoints: ReadonlyArray<{ x: number; z: number }>,
): MinimapBounds | null {
  if (routePoints.length < 2) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of routePoints) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX, maxX, minZ, maxZ };
}

export function createMinimapProjector(
  bounds: MinimapBounds,
  canvasWidth = MINIMAP_CANVAS_WIDTH,
  canvasHeight = MINIMAP_CANVAS_HEIGHT,
  pad = MINIMAP_PAD_PX,
): (x: number, z: number) => [number, number] {
  const { minX, maxX, minZ, maxZ } = bounds;
  const scale = Math.min(
    (canvasWidth - pad * 2) / Math.max(1, maxX - minX),
    (canvasHeight - pad * 2) / Math.max(1, maxZ - minZ),
  );
  const offsetX = pad + (canvasWidth - pad * 2 - (maxX - minX) * scale) / 2;
  const offsetY = canvasHeight - pad - (canvasHeight - pad * 2 - (maxZ - minZ) * scale) / 2;
  return (x: number, z: number): [number, number] => [
    offsetX + (x - minX) * scale,
    offsetY - (z - minZ) * scale,
  ];
}

/**
 * Axis-aligned Chebyshev/edge clearance between two rectangles.
 * Returns >= 0 when separated, < 0 when overlapping.
 */
export function rectSeparationPx(a: MinimapRect, b: MinimapRect): number {
  const dx = Math.max(b.left - a.right, a.left - b.right);
  const dy = Math.max(b.top - a.bottom, a.top - b.bottom);
  return Math.max(dx, dy);
}

function makeLabelRect(
  x: number,
  y: number,
  textAlign: 'left' | 'right',
  renderedWidth: number,
  fontHeight: number,
): MinimapRect {
  const halfH = fontHeight * 0.5;
  return textAlign === 'left'
    ? { left: x, top: y - halfH, right: x + renderedWidth, bottom: y + halfH }
    : { left: x - renderedWidth, top: y - halfH, right: x, bottom: y + halfH };
}

/**
 * Compute collision-free label placement for a minimap node, guaranteeing
 * `>= MINIMAP_COMPASS_CLEARANCE_PX` clearance from the top-left `"N"` compass
 * icon and keeping the text cleanly within canvas margins.
 */
export function placeMinimapNodeLabel(
  px: number,
  py: number,
  textWidth: number,
  canvasWidth = MINIMAP_CANVAS_WIDTH,
  canvasHeight = MINIMAP_CANVAS_HEIGHT,
  fontHeight = MINIMAP_LABEL_FONT_HEIGHT_PX,
): MinimapLabelPlacement {
  const marginX = MINIMAP_MARGIN_X_PX;
  const marginY = MINIMAP_MARGIN_Y_PX;
  const dotGap = 5;
  const halfH = fontHeight * 0.5;
  const exclRight = MINIMAP_COMPASS_RECT.right + MINIMAP_COMPASS_CLEARANCE_PX;
  const exclBottom = MINIMAP_COMPASS_RECT.bottom + MINIMAP_COMPASS_CLEARANCE_PX;

  const clampedY = Math.max(marginY + halfH, Math.min(canvasHeight - marginY - halfH, py));
  const inCompassBand = clampedY - halfH < exclBottom;
  const yBelowCompass = Math.min(
    canvasHeight - marginY - halfH,
    Math.max(clampedY + fontHeight + 2, exclBottom + halfH),
  );

  interface Candidate {
    x: number;
    y: number;
    textAlign: 'left' | 'right';
    avail: number;
    fitsFully: boolean;
    priority: number;
  }

  const candidates: Candidate[] = [];
  const pushCandidate = (
    x: number,
    y: number,
    textAlign: 'left' | 'right',
    avail: number,
    priority: number,
  ): void => {
    const cleanAvail = Math.floor(avail);
    if (cleanAvail < 18) return;
    const width = Math.min(textWidth, cleanAvail);
    const rect = makeLabelRect(x, y, textAlign, width, fontHeight);
    if (rectSeparationPx(rect, MINIMAP_COMPASS_RECT) < MINIMAP_COMPASS_CLEARANCE_PX) {
      return;
    }
    if (rect.left < marginX - 0.5 || rect.right > canvasWidth - marginX + 0.5) {
      return;
    }
    candidates.push({
      x,
      y,
      textAlign,
      avail: cleanAvail,
      fitsFully: textWidth <= cleanAvail,
      priority,
    });
  };

  // 1. Same vertical line, to the right of dot (shifted past compass exclusion if needed).
  const rightX = inCompassBand ? Math.max(px + dotGap, exclRight) : Math.max(marginX, px + dotGap);
  pushCandidate(rightX, clampedY, 'left', canvasWidth - marginX - rightX, 0);

  // 2. Same vertical line, to the left of dot (respecting compass exclusion on the left).
  const leftMinX = inCompassBand ? Math.max(marginX, exclRight) : marginX;
  const leftX = Math.min(canvasWidth - marginX, px - dotGap);
  pushCandidate(leftX, clampedY, 'right', leftX - leftMinX, 1);

  // 3. If the node sits in the top compass band, also evaluate shifting below the compass.
  if (inCompassBand) {
    const downRightX = Math.max(marginX, px + dotGap);
    pushCandidate(downRightX, yBelowCompass, 'left', canvasWidth - marginX - downRightX, 2);
    const downLeftX = Math.min(canvasWidth - marginX, px - dotGap);
    pushCandidate(downLeftX, yBelowCompass, 'right', downLeftX - marginX, 3);
    // Centered/left-anchored safe fallback directly below the compass if dot is near right edge.
    pushCandidate(marginX, yBelowCompass, 'left', canvasWidth - marginX * 2, 4);
  }

  candidates.sort((a, b) => {
    if (a.fitsFully !== b.fitsFully) return a.fitsFully ? -1 : 1;
    if (a.fitsFully) return a.priority - b.priority;
    if (b.avail !== a.avail) return b.avail - a.avail;
    return a.priority - b.priority;
  });

  const best = candidates[0] ?? {
    x: exclRight,
    y: yBelowCompass,
    textAlign: 'left' as const,
    avail: Math.max(24, canvasWidth - marginX - exclRight),
  };

  const renderedWidth = Math.min(textWidth, best.avail);
  return {
    x: best.x,
    y: best.y,
    textAlign: best.textAlign,
    maxWidth: best.avail,
    rect: makeLabelRect(best.x, best.y, best.textAlign, renderedWidth, fontHeight),
  };
}

/**
 * Route minimap drawn from real road-graph geometry: the sampled main
 * corridor polyline, named nodes, the next mission stop and the live
 * vehicle position/heading. North-up, fit-to-route.
 * Skips redundant redraws when the vehicle pose & target stop are unchanged.
 */
export const Minimap: React.FC<MinimapProps> = React.memo(({
  minimap,
  vehicleWorldPos,
  nextStopName,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastDrawKeyRef = useRef<string>('');

  const bounds = useMemo(
    () => computeMinimapBounds(minimap.routePoints),
    [minimap.routePoints],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bounds) return;
    const routeSig = `${minimap.nodes.length}:${minimap.nodes[0]?.name ?? ''}:${minimap.nodes[minimap.nodes.length - 1]?.name ?? ''}`;
    const drawKey = `${routeSig}:${Math.round(vehicleWorldPos.x * 2)}:${Math.round(vehicleWorldPos.z * 2)}:${Math.round(minimap.vehicleHeadingRad * 50)}:${minimap.nextStopPos?.x ?? 'n'}:${minimap.nextStopPos?.z ?? 'n'}`;
    if (drawKey === lastDrawKeyRef.current) return;
    lastDrawKeyRef.current = drawKey;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(16, 23, 25, 0.94)';
    ctx.fillRect(0, 0, w, h);

    const project = createMinimapProjector(bounds, w, h, MINIMAP_PAD_PX);

    // Route corridor.
    ctx.beginPath();
    minimap.routePoints.forEach((p, i) => {
      const [px, py] = project(p.x, p.z);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = 'rgba(244, 242, 235, 0.24)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#9CCBE0';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Named nodes (compass-aware left/right/below placement with >= 6px clearance).
    ctx.font = '600 8px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (const node of minimap.nodes) {
      if (node.kind === 'passing_bay') continue;
      const [px, py] = project(node.x, node.z);
      ctx.fillStyle = node.kind === 'summit' ? '#D5B278' : '#BAC4C5';
      ctx.beginPath();
      ctx.arc(px, py, node.kind === 'terminal' || node.kind === 'summit' ? 3 : 2, 0, Math.PI * 2);
      ctx.fill();
      if (node.kind === 'terminal' || node.kind === 'summit' || node.kind === 'village') {
        const measured = ctx.measureText(node.name).width;
        const placement = placeMinimapNodeLabel(px, py, measured, w, h, MINIMAP_LABEL_FONT_HEIGHT_PX);
        ctx.fillStyle = 'rgba(244, 242, 235, 0.84)';
        ctx.textAlign = placement.textAlign;
        ctx.fillText(node.name, placement.x, placement.y, placement.maxWidth);
      }
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Next stop marker.
    if (minimap.nextStopPos) {
      const [px, py] = project(minimap.nextStopPos.x, minimap.nextStopPos.z);
      ctx.strokeStyle = '#85C8A6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#85C8A6';
      ctx.beginPath();
      ctx.arc(px, py, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vehicle arrow (heading: 0 = +Z/north, clockwise toward +X/east).
    const [vx, vy] = project(vehicleWorldPos.x, vehicleWorldPos.z);
    const heading = minimap.vehicleHeadingRad;
    const dx = Math.sin(heading);
    const dy = -Math.cos(heading);
    const pxn = -dy;
    const pyn = dx;
    ctx.fillStyle = '#F4F2EB';
    ctx.strokeStyle = '#101719';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(vx + dx * 8, vy + dy * 8);
    ctx.lineTo(vx - dx * 5 + pxn * 4.5, vy - dy * 5 + pyn * 4.5);
    ctx.lineTo(vx - dx * 5 - pxn * 4.5, vy - dy * 5 - pyn * 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // North indicator anchored cleanly in top-left clear of route node labels.
    ctx.fillStyle = 'rgba(244, 242, 235, 0.88)';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', 13, 13);
    ctx.beginPath();
    ctx.moveTo(13, 15);
    ctx.lineTo(10, 21);
    ctx.lineTo(16, 21);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = 'left';
  }, [bounds, minimap.nextStopPos, minimap.nodes, minimap.routePoints, minimap.vehicleHeadingRad, vehicleWorldPos.x, vehicleWorldPos.z]);

  return (
    <div
      className={`dr-minimap${onClick ? ' is-clickable' : ''}`}
      data-testid="hud-minimap"
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      title={onClick ? 'Open World Map (M)' : undefined}
      aria-label={onClick ? 'Open World Map' : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (ev) => {
              if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <canvas
        ref={canvasRef}
        width={MINIMAP_CANVAS_WIDTH}
        height={MINIMAP_CANVAS_HEIGHT}
        aria-label="Route minimap"
      />
      {nextStopName && (
        <div className="dr-minimap-caption">
          Next: <strong>{nextStopName}</strong>
        </div>
      )}
    </div>
  );
});
