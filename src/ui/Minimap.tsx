import React, { useEffect, useMemo, useRef } from 'react';
import type { MinimapData } from '../game/GameController.ts';

export interface MinimapProps {
  minimap: MinimapData;
  vehicleWorldPos: { x: number; z: number };
  nextStopName?: string | null;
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
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastDrawKeyRef = useRef<string>('');

  const bounds = useMemo(() => {
    const points = minimap.routePoints;
    if (points.length < 2) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return { minX, maxX, minZ, maxZ };
  }, [minimap.routePoints]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bounds) return;
    const drawKey = `${Math.round(vehicleWorldPos.x * 2)}:${Math.round(vehicleWorldPos.z * 2)}:${Math.round(minimap.vehicleHeadingRad * 50)}:${minimap.nextStopPos?.x ?? 'n'}:${minimap.nextStopPos?.z ?? 'n'}`;
    if (drawKey === lastDrawKeyRef.current) return;
    lastDrawKeyRef.current = drawKey;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(16, 23, 25, 0.94)';
    ctx.fillRect(0, 0, w, h);

    const { minX, maxX, minZ, maxZ } = bounds;
    const pad = 14;
    const scale = Math.min(
      (w - pad * 2) / Math.max(1, maxX - minX),
      (h - pad * 2) / Math.max(1, maxZ - minZ),
    );
    const offsetX = pad + (w - pad * 2 - (maxX - minX) * scale) / 2;
    const offsetY = h - pad - (h - pad * 2 - (maxZ - minZ) * scale) / 2;
    const project = (x: number, z: number): [number, number] => [
      offsetX + (x - minX) * scale,
      offsetY - (z - minZ) * scale,
    ];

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

    // Named nodes (smart left/right label placement so names never clip off-canvas).
    ctx.font = '600 8px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const marginX = 6;
    for (const node of minimap.nodes) {
      if (node.kind === 'passing_bay') continue;
      const [px, py] = project(node.x, node.z);
      ctx.fillStyle = node.kind === 'summit' ? '#D5B278' : '#BAC4C5';
      ctx.beginPath();
      ctx.arc(px, py, node.kind === 'terminal' || node.kind === 'summit' ? 3 : 2, 0, Math.PI * 2);
      ctx.fill();
      if (node.kind === 'terminal' || node.kind === 'summit' || node.kind === 'village') {
        const rightAvail = w - marginX - (px + 5);
        const leftAvail = px - 5 - marginX;
        const measured = ctx.measureText(node.name).width;
        ctx.fillStyle = 'rgba(244, 242, 235, 0.84)';
        if (measured <= rightAvail) {
          ctx.textAlign = 'left';
          ctx.fillText(node.name, px + 5, py, rightAvail);
        } else if (measured <= leftAvail) {
          ctx.textAlign = 'right';
          ctx.fillText(node.name, px - 5, py, leftAvail);
        } else if (rightAvail >= leftAvail) {
          ctx.textAlign = 'left';
          ctx.fillText(node.name, px + 5, py, Math.max(28, rightAvail));
        } else {
          ctx.textAlign = 'right';
          ctx.fillText(node.name, px - 5, py, Math.max(28, leftAvail));
        }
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
    <div className="dr-minimap" data-testid="hud-minimap">
      <canvas ref={canvasRef} width={184} height={148} aria-label="Route minimap" />
      {nextStopName && (
        <div className="dr-minimap-caption">
          Next: <strong>{nextStopName}</strong>
        </div>
      )}
    </div>
  );
});
