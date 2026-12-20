import type { Scene } from '@babylonjs/core/scene';
import { FLEET_CATALOG, type FleetVehicle } from '../fleet/catalog.ts';
import {
  fleetModelUrl,
  instantiateGlb,
  parseGlbBuffer,
  type GlbInstance,
  type ParsedGlb,
} from '../fleet/GlbVehicleLoader.ts';
import type {
  AIFleetTemplate,
  AIVehicleMeshBundle,
  IAiGlbVisualAdapter,
} from './AIMeshFactory.ts';

export type AiVehicleArchetype =
  | 'truck'
  | 'bus'
  | 'tractor'
  | 'tipper'
  | 'pickup'
  | 'car'
  | 'jeep';

export const AI_GLB_DEFAULT_MAX_CACHE_ENTRIES = 10;

export interface AiGlbSwapStats {
  requested: number;
  swapped: number;
  fallbackProcedural: number;
  failed: number;
  inFlight: number;
  cacheSize: number;
  cacheHits: number;
  cacheMisses: number;
  cacheEvictions: number;
  maxCacheEntries: number;
}

export function createEmptyAiGlbSwapStats(
  maxCacheEntries = AI_GLB_DEFAULT_MAX_CACHE_ENTRIES,
): AiGlbSwapStats {
  return {
    requested: 0,
    swapped: 0,
    fallbackProcedural: 0,
    failed: 0,
    inFlight: 0,
    cacheSize: 0,
    cacheHits: 0,
    cacheMisses: 0,
    cacheEvictions: 0,
    maxCacheEntries,
  };
}

/**
 * Curated Himalayan-suitable fleet IDs per AI archetype.
 * Small utility cars & jeeps intentionally map to empty pools so they
 * fall back cleanly to procedural AIMeshFactory geometry.
 */
const CURATED_FLEET_IDS_BY_ARCHETYPE: Readonly<Record<AiVehicleArchetype, readonly string[]>> = {
  truck: [
    'fleet-truck-01-cabover-cargo',
    'fleet-truck-03-cabover-cargo',
    'fleet-truck-04-cabover-cargo',
    'fleet-truck-16-flatbed',
    'fleet-truck-12-tanker',
  ],
  tipper: [
    'fleet-truck-06-bonneted-tipper',
    'fleet-truck-07-bonneted-tipper',
    'fleet-truck-08-bonneted-tipper',
    'fleet-truck-09-bonneted-tipper',
    'fleet-truck-10-bonneted-tipper',
  ],
  pickup: [
    'fleet-truck-36-pickup',
    'fleet-truck-37-pickup',
    'fleet-truck-38-pickup',
    'fleet-truck-39-pickup',
    'fleet-truck-40-pickup',
  ],
  bus: [
    'fleet-bus-16-minibus',
    'fleet-bus-17-minibus',
    'fleet-bus-18-minibus',
    'fleet-bus-01-alpine-coach',
    'fleet-bus-02-alpine-coach',
  ],
  tractor: [
    'fleet-tractor-01-utility',
    'fleet-tractor-02-utility',
    'fleet-tractor-03-utility',
    'fleet-tractor-12-row-crop',
    'fleet-tractor-31-compact',
  ],
  car: [],
  jeep: [],
};

const FLEET_BY_ID: ReadonlyMap<string, FleetVehicle> = new Map(
  FLEET_CATALOG.map((entry) => [entry.id, entry]),
);

function deterministicHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Classifies an AI fleet template into a concrete archetype so tippers,
 * pickups, jeeps, trucks, buses, tractors, and small cars map cleanly.
 */
export function resolveAiVehicleArchetype(
  template: Pick<AIFleetTemplate, 'templateId' | 'role' | 'name'>,
): AiVehicleArchetype {
  const hint = `${template.templateId} ${template.name}`.toLowerCase();
  if (/tipper|dumper/.test(hint)) return 'tipper';
  if (/pickup/.test(hint)) return 'pickup';
  if (/jeep/.test(hint)) return 'jeep';
  if (template.role === 'bus') return 'bus';
  if (template.role === 'tractor') return 'tractor';
  if (template.role === 'truck') return 'truck';
  return 'car';
}

/**
 * Deterministically maps an AI archetype to a curated FLEET_CATALOG entry.
 * Returns null for small cars/jeeps so they stay on procedural AIMeshFactory.
 */
export function resolveFleetVehicleForArchetype(
  archetype: AiVehicleArchetype,
  seedKey?: string,
): FleetVehicle | null {
  const pool = CURATED_FLEET_IDS_BY_ARCHETYPE[archetype];
  if (!pool || pool.length === 0) return null;

  const resolvedEntries: FleetVehicle[] = [];
  for (const id of pool) {
    const entry = FLEET_BY_ID.get(id);
    if (entry) resolvedEntries.push(entry);
  }
  if (resolvedEntries.length === 0) return null;

  const hash = deterministicHash(seedKey ?? archetype);
  return resolvedEntries[hash % resolvedEntries.length];
}

function revokeParsedImageUrls(parsed: ParsedGlb): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') {
    return;
  }
  for (const objectUrl of parsed.imageUrls.values()) {
    if (objectUrl.startsWith('blob:')) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

async function defaultFetchAndParseGlb(url: string): Promise<ParsedGlb> {
  if (typeof fetch !== 'function') {
    throw new Error(`GLB ${url}: global fetch is unavailable`);
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`GLB ${url}: HTTP ${response.status}`);
  }
  const buffer = await response.arrayBuffer();
  return parseGlbBuffer(url, buffer);
}

export interface AiGlbAdapterOptions {
  scene: Scene;
  /** Maximum cached parsed GLB entries (LRU). Defaults to 10. */
  maxEntries?: number;
  /** Optional yaw offset (rad) for forward-axis alignment. Fleet GLBs are +Z forward (0 rad). */
  forwardYawOffsetRad?: number;
  /** Custom modelPath -> URL resolver (defaults to fleetModelUrl). */
  resolveUrl?: (modelPath: string) => string;
  /** Custom async GLB fetcher/parser (defaults to fetch + parseGlbBuffer). */
  loadParsed?: (url: string) => Promise<ParsedGlb>;
  /** Custom Babylon GLB instantiator (defaults to instantiateGlb). */
  instantiate?: (scene: Scene, parsed: ParsedGlb, namePrefix: string) => GlbInstance;
}

/**
 * Non-blocking GLB visual bridge for AI traffic vehicles.
 *
 * Agents render immediately with procedural AIMeshFactory meshes and hot-swap
 * to real curated FLEET_CATALOG GLBs once loaded. Maintains a bounded LRU cache
 * (default maxEntries = 10), enforces Y-grounding & forward-axis alignment,
 * and falls back cleanly on cars/jeeps, load errors, or NullEngine environments.
 */
export class AiGlbAdapter implements IAiGlbVisualAdapter {
  private readonly scene: Scene;
  private readonly maxEntries: number;
  private readonly forwardYawOffsetRad: number;
  private readonly resolveUrl: (modelPath: string) => string;
  private readonly loadParsed: (url: string) => Promise<ParsedGlb>;
  private readonly instantiate: (
    scene: Scene,
    parsed: ParsedGlb,
    namePrefix: string,
  ) => GlbInstance;

  private readonly lruCache = new Map<string, Promise<ParsedGlb>>();
  private requested = 0;
  private swapped = 0;
  private fallbackProcedural = 0;
  private failed = 0;
  private inFlight = 0;
  private cacheHits = 0;
  private cacheMisses = 0;
  private cacheEvictions = 0;
  private disposed = false;

  constructor(options: AiGlbAdapterOptions) {
    this.scene = options.scene;
    const rawMax = options.maxEntries ?? AI_GLB_DEFAULT_MAX_CACHE_ENTRIES;
    this.maxEntries = Number.isFinite(rawMax)
      ? Math.max(1, Math.min(64, Math.floor(rawMax)))
      : AI_GLB_DEFAULT_MAX_CACHE_ENTRIES;
    this.forwardYawOffsetRad =
      typeof options.forwardYawOffsetRad === 'number' &&
      Number.isFinite(options.forwardYawOffsetRad)
        ? options.forwardYawOffsetRad
        : 0;
    this.resolveUrl = options.resolveUrl ?? fleetModelUrl;
    this.loadParsed = options.loadParsed ?? defaultFetchAndParseGlb;
    this.instantiate = options.instantiate ?? instantiateGlb;
  }

  public resolveCatalogEntry(
    template: Pick<AIFleetTemplate, 'templateId' | 'role' | 'name'>,
    seedKey?: string,
  ): FleetVehicle | null {
    const archetype = resolveAiVehicleArchetype(template);
    return resolveFleetVehicleForArchetype(archetype, seedKey ?? template.templateId);
  }

  public loadParsedCached(url: string): Promise<ParsedGlb> {
    if (this.disposed) {
      return Promise.reject(new Error('AiGlbAdapter has been disposed'));
    }
    const existing = this.lruCache.get(url);
    if (existing) {
      // Refresh LRU recency
      this.lruCache.delete(url);
      this.lruCache.set(url, existing);
      this.cacheHits += 1;
      return existing;
    }

    this.cacheMisses += 1;
    const promise = Promise.resolve().then(() => this.loadParsed(url));
    this.lruCache.set(url, promise);

    promise.catch(() => {
      if (this.lruCache.get(url) === promise) {
        this.lruCache.delete(url);
      }
    });

    while (this.lruCache.size > this.maxEntries) {
      const oldestKey = this.lruCache.keys().next().value as string | undefined;
      if (oldestKey === undefined) break;
      const oldestPromise = this.lruCache.get(oldestKey);
      this.lruCache.delete(oldestKey);
      this.cacheEvictions += 1;
      void oldestPromise
        ?.then((parsed) => revokeParsedImageUrls(parsed))
        .catch(() => undefined);
    }

    return promise;
  }

  public async requestSwapForBundle(
    agentId: string,
    template: AIFleetTemplate,
    bundle: AIVehicleMeshBundle,
  ): Promise<boolean> {
    if (this.disposed || bundle.isDisposed()) {
      return false;
    }

    this.requested += 1;
    const fleet = this.resolveCatalogEntry(template, `${agentId}:${template.templateId}`);
    if (!fleet) {
      this.fallbackProcedural += 1;
      return false;
    }

    this.inFlight += 1;
    try {
      const url = this.resolveUrl(fleet.modelPath);
      const parsed = await this.loadParsedCached(url);
      if (this.disposed || bundle.isDisposed()) {
        return false;
      }

      const instance = this.instantiate(
        this.scene,
        parsed,
        `ai-glb-${agentId}-${fleet.id}`,
      );
      const applied = bundle.swapToGlb(instance, fleet, {
        forwardYawOffsetRad: this.forwardYawOffsetRad,
      });
      if (applied) {
        this.swapped += 1;
        return true;
      }
      this.fallbackProcedural += 1;
      return false;
    } catch {
      this.failed += 1;
      this.fallbackProcedural += 1;
      return false;
    } finally {
      this.inFlight = Math.max(0, this.inFlight - 1);
    }
  }

  public getCachedUrls(): string[] {
    return Array.from(this.lruCache.keys());
  }

  public getStats(): AiGlbSwapStats {
    return {
      requested: this.requested,
      swapped: this.swapped,
      fallbackProcedural: this.fallbackProcedural,
      failed: this.failed,
      inFlight: this.inFlight,
      cacheSize: this.lruCache.size,
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      cacheEvictions: this.cacheEvictions,
      maxCacheEntries: this.maxEntries,
    };
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public clearCache(): void {
    const entries = Array.from(this.lruCache.values());
    this.lruCache.clear();
    for (const promise of entries) {
      void promise
        .then((parsed) => revokeParsedImageUrls(parsed))
        .catch(() => undefined);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearCache();
  }
}
