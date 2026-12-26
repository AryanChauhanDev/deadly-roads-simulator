/** Where things appear: the player, mission stops and the first traffic. */
import missionsJson from '../../schemas/data/missions.json' with { type: 'json' };
import type { LevelSpec } from '../../schemas/level.ts';
import type { Vec3 } from '../../schemas/world.ts';
import { TrafficAISystem } from '../../ai/TrafficAISystem.ts';
import { resolveArrivalPose } from '../../game/regionTransition.ts';
import { createDefaultSaveGame } from '../../schemas/save.ts';
import { MountainHeightField } from '../MountainHeightField.ts';
import type { RoadGraphSampler } from '../RoadGraphSampler.ts';
import { MAP_LIMITS, type MapDefect } from './types.ts';

type Finding = Omit<MapDefect, 'mapId'>;

export function checkSpawns(level: LevelSpec, sampler: RoadGraphSampler): Finding[] {
  const out: Finding[] = [];
  const terrain = new MountainHeightField(sampler, { terrain: level.terrain });

  /** `halfWidthM` is how much road the thing itself takes up each side. */
  const place = (what: string, pos: Vec3, halfWidthM: number, segmentHint?: string) => {
    const road = sampler.findClosestSample(pos, segmentHint);
    const lateral = Math.abs((pos.x - road.worldPos.x) * road.right.x + (pos.z - road.worldPos.z) * road.right.z);
    const along = Math.hypot(pos.x - road.worldPos.x, pos.z - road.worldPos.z);
    const where = `${road.segmentId} sNorm ${road.sNorm.toFixed(3)}`;
    const fail = (message: string) => out.push({ check: 'spawn', severity: 'error', where, message: `${what} ${message}` });
    const edge = road.widthM / 2 + 0.05;
    if (along > road.widthM / 2 + 1) fail(`is ${along.toFixed(1)} m from the road`);
    else if (lateral + halfWidthM > edge) fail(`overhangs the road edge by ${(lateral + halfWidthM - road.widthM / 2).toFixed(2)} m`);
    if (Math.abs(pos.y - road.worldPos.y) > MAP_LIMITS.groundToleranceM) {
      fail(`is ${Math.abs(pos.y - road.worldPos.y).toFixed(1)} m above or below the road`);
    }
    const ground = terrain.sampleSurfaceInfo(pos.x, pos.z);
    if (!ground.isRoad) fail('has no road under it in the terrain');
    else if (Math.abs(ground.height - road.worldPos.y) > MAP_LIMITS.groundToleranceM) {
      fail(`has ground ${(ground.height - road.worldPos.y).toFixed(1)} m off the road height`);
    }
  };

  // Arriving on a new map is what puts the player on the road.
  const pose = resolveArrivalPose(createDefaultSaveGame(), true);
  const start = sampler.sampleSegment(pose.segmentId, pose.sNorm);
  place('player start', start.worldPos, 0, pose.segmentId);

  const stops = new Set(missionsJson.missions.flatMap((m) => [m.startNodeId, m.destinationNodeId, ...m.stopNodeIds]));
  for (const id of stops) {
    const node = sampler.getNode(id);
    if (!node) out.push({ check: 'spawn', severity: 'error', message: `mission stop ${id} does not exist` });
    else place(`mission stop ${id}`, node.position, 0);
  }

  const traffic = new TrafficAISystem({ scene: null, roadGraph: sampler });
  const hulls = new Map(traffic.getActiveHulls().map((h) => [h.id, h]));
  for (const agent of traffic.getSnapshots()) {
    place(`traffic ${agent.id} (${agent.name})`, agent.worldPos, hulls.get(agent.id)!.halfExtents.x, agent.segmentId);
    const distance = Math.hypot(agent.worldPos.x - start.worldPos.x, agent.worldPos.z - start.worldPos.z);
    if (distance < 15) out.push({ check: 'spawn', severity: 'error', message: `traffic ${agent.id} spawns ${distance.toFixed(0)} m from the player` });
  }
  traffic.dispose();
  return out;
}
