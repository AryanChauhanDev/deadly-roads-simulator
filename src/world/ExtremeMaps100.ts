import levelsJson from '../schemas/data/levels.json' with { type: 'json' };
import type { LevelCatalogSpec, LevelId, LevelSpec, SeasonId } from '../schemas/index.ts';
import type { WeatherId } from '../schemas/weather.ts';

interface ExtremeMapBlueprint {
  slug: string;
  name: string;
  regionLabel: string;
  baseTemplateId: LevelId;
  weather: WeatherId;
  season: SeasonId;
  timeOfDayHours: number;
  baseElevationM: number;
  totalClimbM: number;
  lengthScale: number;
  widthMinM: number;
  widthMaxM: number;
  tier: 'Hard' | 'Very Hard' | 'Extreme' | 'Nightmare' | 'Impossible';
}

const CORE_LEVELS: readonly LevelSpec[] = (levelsJson as unknown as LevelCatalogSpec).levels;

function makeTemplateMap(): Map<string, LevelSpec> {
  return new Map(CORE_LEVELS.map((lvl) => [lvl.id, lvl]));
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 89999) + 101;
}

function clampRgb(v: number): number {
  return Math.round(Math.max(0.02, Math.min(1.35, v)) * 1000) / 1000;
}

function shiftRgb(rgb: readonly [number, number, number], dr: number, dg: number, db: number): [number, number, number] {
  return [clampRgb(rgb[0] + dr), clampRgb(rgb[1] + dg), clampRgb(rgb[2] + db)];
}

/**
 * Computes a distinct, valid (weather, season, precipitation, timeOfDay) tuple per
 * expedition map so no two sibling passes feel like clones while staying faithful
 * to each mountain range's real climate (e.g. winter snow, monsoon fog, arid canyon).
 */
function diversifyClimate(
  bp: ExtremeMapBlueprint,
  seed: number,
  index: number,
  isSnowBiome: boolean,
): {
  weather: WeatherId;
  season: SeasonId;
  timeOfDayHours: number;
  precipitation: 'none' | 'rain' | 'snow' | 'dust';
  precipitationIntensity: number;
} {
  let weather = bp.weather;
  let season = bp.season;
  // Spread time of day subtly across dawn/morning/golden-hour/dusk/night so lighting differs per pass.
  const todOffsets = [-2.4, -1.3, 0, 1.5, 2.8, 4.1];
  let timeOfDayHours = bp.timeOfDayHours;
  const isNight = bp.timeOfDayHours >= 20 || bp.timeOfDayHours < 5.5;
  if (!isNight) {
    const raw = bp.timeOfDayHours + todOffsets[(seed + index) % todOffsets.length];
    timeOfDayHours = Math.round(Math.max(5.8, Math.min(18.9, raw)) * 10) / 10;
  } else {
    timeOfDayHours = Math.round((((bp.timeOfDayHours + ((seed % 5) - 2) * 0.7) % 24) + 24) % 24 * 10) / 10;
  }

  // Deterministically rotate secondary weather/season variants on repeated biome buckets.
  if (bp.baseTemplateId === 'desert-canyon' && bp.weather === 'clear' && bp.season === 'summer') {
    const cycle = index % 4;
    if (cycle === 1) { weather = 'fog'; }
    else if (cycle === 2) { season = 'autumn'; weather = 'clear'; }
    else if (cycle === 3) { season = 'spring'; weather = 'rain'; }
  } else if (isSnowBiome && bp.weather === 'storm' && bp.season === 'winter') {
    const cycle = index % 4;
    if (cycle === 1) { weather = 'fog'; }
    else if (cycle === 2) { weather = 'clear'; timeOfDayHours = Math.round((6.1 + (seed % 4) * 3.8) * 10) / 10; }
    else if (cycle === 3) { season = 'autumn'; weather = 'fog'; }
  } else if (bp.baseTemplateId === 'monsoon-valley' && bp.weather === 'storm' && bp.season === 'monsoon') {
    const cycle = index % 3;
    if (cycle === 1) weather = 'rain';
    else if (cycle === 2) { weather = 'fog'; }
  } else if (bp.baseTemplateId === 'yungas-death-road' && bp.weather === 'fog' && bp.season === 'monsoon') {
    const cycle = index % 3;
    if (cycle === 1) weather = 'rain';
    else if (cycle === 2) weather = 'storm';
  } else if (bp.baseTemplateId === 'spiti-gorge' && bp.weather === 'fog' && bp.season === 'autumn') {
    const cycle = index % 3;
    if (cycle === 1) { season = 'summer'; weather = 'clear'; }
    else if (cycle === 2) { season = 'winter'; weather = 'fog'; }
  }

  const effectiveSnow = season === 'winter' || isSnowBiome;
  const isDryDesert = bp.baseTemplateId === 'desert-canyon' && weather !== 'rain' && weather !== 'storm';
  const precipitation: 'none' | 'rain' | 'snow' | 'dust' =
    weather === 'storm' || weather === 'rain'
      ? season === 'winter'
        ? 'snow'
        : 'rain'
      : isDryDesert && (seed % 3 === 0)
        ? 'dust'
        : effectiveSnow && season === 'winter' && (weather === 'fog' || seed % 2 === 0)
          ? 'snow'
          : 'none';
  const precipitationIntensity =
    precipitation === 'none'
      ? 0
      : Math.round(
          (weather === 'storm'
            ? 0.86 + (seed % 12) * 0.01
            : weather === 'rain'
              ? 0.56 + (seed % 24) * 0.01
              : precipitation === 'dust'
                ? 0.34 + (seed % 18) * 0.01
                : 0.38 + (seed % 22) * 0.01) * 100,
        ) / 100;

  return { weather, season, timeOfDayHours, precipitation, precipitationIntensity };
}

/**
 * 88 additional unique, real-world inspired Extreme Hard mountain routes
 * combined with the 12 core hand-crafted levels = 100 total extreme maps.
 * Width floors stay >= 2.8 m so heavy trucks barely squeeze through choke points
 * with zero guardrails (matching extremeMaps100V0925.test.ts).
 */
const EXTRA_BLUEPRINTS: readonly ExtremeMapBlueprint[] = [
  // --- India: Himachal & Jammu-Kashmir & Ladakh (22) ---
  { slug: 'killar-kishtwar', name: 'Killar–Kishtwar Cliffway', regionLabel: 'Pangi Valley · India', baseTemplateId: 'himalayan-pass', weather: 'fog', season: 'summer', timeOfDayHours: 7.5, baseElevationM: 2520, totalClimbM: 940, lengthScale: 1.32, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Impossible' },
  { slug: 'rohtang-north-wall', name: 'Rohtang North Wall', regionLabel: 'Lahaul · India', baseTemplateId: 'snow-summit', weather: 'storm', season: 'winter', timeOfDayHours: 14.5, baseElevationM: 3180, totalClimbM: 860, lengthScale: 1.22, widthMinM: 3.0, widthMaxM: 3.7, tier: 'Extreme' },
  { slug: 'keylong-baralacha', name: 'Baralacha La Blizzards', regionLabel: 'Himachal · India', baseTemplateId: 'snow-summit', weather: 'fog', season: 'winter', timeOfDayHours: 10.2, baseElevationM: 3890, totalClimbM: 980, lengthScale: 1.42, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Nightmare' },
  { slug: 'khardung-north-pullu', name: 'Khardung North Pullu', regionLabel: 'Ladakh · India', baseTemplateId: 'karakoram-glacier', weather: 'clear', season: 'winter', timeOfDayHours: 8.8, baseElevationM: 4620, totalClimbM: 820, lengthScale: 1.24, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Impossible' },
  { slug: 'tanglang-high-ridge', name: 'Tanglang La Ridge', regionLabel: 'Leh–Manali · India', baseTemplateId: 'spiti-gorge', weather: 'fog', season: 'autumn', timeOfDayHours: 15.8, baseElevationM: 4410, totalClimbM: 910, lengthScale: 1.36, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Nightmare' },
  { slug: 'gata-loops-night', name: 'Gata Loops 21 Hairpins', regionLabel: 'Ladakh · India', baseTemplateId: 'night-ridge', weather: 'clear', season: 'autumn', timeOfDayHours: 22.2, baseElevationM: 4180, totalClimbM: 760, lengthScale: 1.22, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Extreme' },
  { slug: 'chang-la-ice-shelf', name: 'Chang La Ice Shelf', regionLabel: 'Pangong Approach · India', baseTemplateId: 'karakoram-glacier', weather: 'storm', season: 'winter', timeOfDayHours: 11.4, baseElevationM: 4520, totalClimbM: 840, lengthScale: 1.28, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Nightmare' },
  { slug: 'kunzum-mud-pass', name: 'Kunzum La Scree Climb', regionLabel: 'Spiti · India', baseTemplateId: 'spiti-gorge', weather: 'rain', season: 'monsoon', timeOfDayHours: 13.5, baseElevationM: 3780, totalClimbM: 880, lengthScale: 1.35, widthMinM: 3.0, widthMaxM: 3.8, tier: 'Impossible' },
  { slug: 'kalpa-rogui-cliff', name: 'Roghi Suicide Cliff', regionLabel: 'Kinnaur · India', baseTemplateId: 'himalayan-pass', weather: 'fog', season: 'monsoon', timeOfDayHours: 16.5, baseElevationM: 2890, totalClimbM: 790, lengthScale: 1.18, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Impossible' },
  { slug: 'chango-khab-gorge', name: 'Khab–Nako Loops', regionLabel: 'Kinnaur · India', baseTemplateId: 'spiti-gorge', weather: 'clear', season: 'summer', timeOfDayHours: 10.0, baseElevationM: 2650, totalClimbM: 1040, lengthScale: 1.38, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Extreme' },
  { slug: 'pin-valley-mud', name: 'Pin Valley Mud Track', regionLabel: 'Spiti · India', baseTemplateId: 'monsoon-valley', weather: 'storm', season: 'monsoon', timeOfDayHours: 17.2, baseElevationM: 3420, totalClimbM: 740, lengthScale: 1.25, widthMinM: 3.0, widthMaxM: 3.9, tier: 'Very Hard' },
  { slug: 'zanskar-pensi-la', name: 'Pensi La Glacier Drop', regionLabel: 'Zanskar · India', baseTemplateId: 'karakoram-glacier', weather: 'fog', season: 'winter', timeOfDayHours: 9.2, baseElevationM: 3960, totalClimbM: 880, lengthScale: 1.44, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Nightmare' },
  { slug: 'shinku-la-cut', name: 'Shinku La Cut Wall', regionLabel: 'Zanskar–Lahaul · India', baseTemplateId: 'sach-pass', weather: 'storm', season: 'winter', timeOfDayHours: 12.6, baseElevationM: 4280, totalClimbM: 920, lengthScale: 1.30, widthMinM: 2.8, widthMaxM: 3.5, tier: 'Impossible' },
  { slug: 'umling-thin-air', name: 'Umling La 5798 m', regionLabel: 'Eastern Ladakh · India', baseTemplateId: 'karakoram-glacier', weather: 'clear', season: 'winter', timeOfDayHours: 8.1, baseElevationM: 4920, totalClimbM: 880, lengthScale: 1.48, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Impossible' },
  { slug: 'chitkul-last-road', name: 'Chitkul Final Ridge', regionLabel: 'Baspa Valley · India', baseTemplateId: 'autumn-forest', weather: 'rain', season: 'autumn', timeOfDayHours: 16.0, baseElevationM: 2980, totalClimbM: 720, lengthScale: 1.18, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Hard' },
  { slug: 'jalori-steep-grade', name: 'Jalori Pass 22% Grade', regionLabel: 'Kullu · India', baseTemplateId: 'autumn-forest', weather: 'fog', season: 'autumn', timeOfDayHours: 7.0, baseElevationM: 2350, totalClimbM: 840, lengthScale: 1.16, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Extreme' },
  { slug: 'sinthan-top-fog', name: 'Sinthan Top Whiteout', regionLabel: 'Kashmir · India', baseTemplateId: 'snow-summit', weather: 'fog', season: 'winter', timeOfDayHours: 15.0, baseElevationM: 3020, totalClimbM: 910, lengthScale: 1.24, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Very Hard' },
  { slug: 'mughal-peer-ki-gali', name: 'Peer Ki Gali Storm', regionLabel: 'Pir Panjal · India', baseTemplateId: 'border-checkpoint', weather: 'storm', season: 'winter', timeOfDayHours: 18.0, baseElevationM: 2740, totalClimbM: 860, lengthScale: 1.29, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Extreme' },
  { slug: 'turtuk-shyok-cliff', name: 'Shyok River Shelf', regionLabel: 'Nubra · India', baseTemplateId: 'desert-canyon', weather: 'clear', season: 'summer', timeOfDayHours: 11.0, baseElevationM: 2920, totalClimbM: 680, lengthScale: 1.27, widthMinM: 2.8, widthMaxM: 3.4, tier: 'Very Hard' },
  { slug: 'darcha-padum-rock', name: 'Darcha–Padum Rockcut', regionLabel: 'Zanskar · India', baseTemplateId: 'sach-pass', weather: 'rain', season: 'summer', timeOfDayHours: 14.2, baseElevationM: 3480, totalClimbM: 960, lengthScale: 1.46, widthMinM: 2.8, widthMaxM: 3.4, tier: 'Impossible' },
  { slug: 'chamba-tissa-night', name: 'Tissa–Bairagarh Night', regionLabel: 'Chamba · India', baseTemplateId: 'night-ridge', weather: 'fog', season: 'monsoon', timeOfDayHours: 21.5, baseElevationM: 1960, totalClimbM: 890, lengthScale: 1.20, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Nightmare' },
  { slug: 'kalatop-deodar-drop', name: 'Kalatop Ridge Fog', regionLabel: 'Dalhousie · India', baseTemplateId: 'autumn-forest', weather: 'fog', season: 'autumn', timeOfDayHours: 6.6, baseElevationM: 2180, totalClimbM: 690, lengthScale: 1.14, widthMinM: 3.0, widthMaxM: 3.6, tier: 'Hard' },

  // --- India: Uttarakhand, Sikkim & Northeast (14) ---
  { slug: 'munsiyari-kalamuni', name: 'Kalamuni Blind Turns', regionLabel: 'Uttarakhand · India', baseTemplateId: 'himalayan-pass', weather: 'rain', season: 'monsoon', timeOfDayHours: 13.0, baseElevationM: 2210, totalClimbM: 820, lengthScale: 1.26, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Extreme' },
  { slug: 'niti-border-track', name: 'Niti Valley Border Cut', regionLabel: 'Garhwal · India', baseTemplateId: 'border-checkpoint', weather: 'fog', season: 'autumn', timeOfDayHours: 9.8, baseElevationM: 3320, totalClimbM: 920, lengthScale: 1.38, widthMinM: 2.8, widthMaxM: 3.4, tier: 'Nightmare' },
  { slug: 'mana-badrinath-ice', name: 'Mana Pass Ice Switchback', regionLabel: 'Uttarakhand · India', baseTemplateId: 'snow-summit', weather: 'storm', season: 'winter', timeOfDayHours: 10.6, baseElevationM: 4480, totalClimbM: 960, lengthScale: 1.44, widthMinM: 2.8, widthMaxM: 3.4, tier: 'Impossible' },
  { slug: 'nathu-la-silk-loops', name: 'Zuluk 32 Hairpins', regionLabel: 'East Sikkim · India', baseTemplateId: 'monsoon-valley', weather: 'fog', season: 'monsoon', timeOfDayHours: 7.4, baseElevationM: 2880, totalClimbM: 980, lengthScale: 1.34, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Nightmare' },
  { slug: 'gurudongmar-frost', name: 'Gurudongmar Frost Road', regionLabel: 'North Sikkim · India', baseTemplateId: 'karakoram-glacier', weather: 'clear', season: 'winter', timeOfDayHours: 8.2, baseElevationM: 4680, totalClimbM: 760, lengthScale: 1.32, widthMinM: 3.0, widthMaxM: 3.6, tier: 'Extreme' },
  { slug: 'lachen-lachung-slide', name: 'Lachung Landslide Belt', regionLabel: 'Sikkim · India', baseTemplateId: 'monsoon-valley', weather: 'storm', season: 'monsoon', timeOfDayHours: 15.6, baseElevationM: 2740, totalClimbM: 840, lengthScale: 1.28, widthMinM: 3.0, widthMaxM: 3.8, tier: 'Nightmare' },
  { slug: 'sela-pass-blizzard', name: 'Sela Pass Blizzard', regionLabel: 'Arunachal · India', baseTemplateId: 'snow-summit', weather: 'storm', season: 'winter', timeOfDayHours: 11.2, baseElevationM: 3680, totalClimbM: 820, lengthScale: 1.30, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Extreme' },
  { slug: 'bum-la-frozen-ridge', name: 'Bum La Border Freeze', regionLabel: 'Tawang · India', baseTemplateId: 'border-checkpoint', weather: 'storm', season: 'winter', timeOfDayHours: 14.0, baseElevationM: 4120, totalClimbM: 780, lengthScale: 1.34, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Impossible' },
  { slug: 'anini-dibang-mud', name: 'Dibang Jungle Hairpins', regionLabel: 'Arunachal · India', baseTemplateId: 'monsoon-valley', weather: 'rain', season: 'monsoon', timeOfDayHours: 16.8, baseElevationM: 1680, totalClimbM: 940, lengthScale: 1.40, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Extreme' },
  { slug: 'cherrapunji-deluge', name: 'Sohra Monsoon Gorge', regionLabel: 'Meghalaya · India', baseTemplateId: 'monsoon-valley', weather: 'storm', season: 'monsoon', timeOfDayHours: 12.2, baseElevationM: 1320, totalClimbM: 720, lengthScale: 1.22, widthMinM: 3.0, widthMaxM: 3.6, tier: 'Very Hard' },
  { slug: 'kedarnath-old-shelf', name: 'Rudraprayag Cliff Shelf', regionLabel: 'Uttarakhand · India', baseTemplateId: 'himalayan-pass', weather: 'rain', season: 'monsoon', timeOfDayHours: 17.5, baseElevationM: 1840, totalClimbM: 860, lengthScale: 1.25, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Extreme' },
  { slug: 'gangotri-gorge-night', name: 'Bhaironghati Night Drop', regionLabel: 'Uttarkashi · India', baseTemplateId: 'night-ridge', weather: 'fog', season: 'autumn', timeOfDayHours: 23.0, baseElevationM: 2680, totalClimbM: 810, lengthScale: 1.24, widthMinM: 2.8, widthMaxM: 3.5, tier: 'Nightmare' },
  { slug: 'dharchula-lipulekh', name: 'Lipulekh Border Ledge', regionLabel: 'Pithoragarh · India', baseTemplateId: 'border-checkpoint', weather: 'fog', season: 'summer', timeOfDayHours: 7.8, baseElevationM: 3250, totalClimbM: 980, lengthScale: 1.42, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Impossible' },
  { slug: 'bomdila-cloud-bend', name: 'Bomdila Cloud Hairpins', regionLabel: 'Arunachal · India', baseTemplateId: 'yungas-death-road', weather: 'fog', season: 'monsoon', timeOfDayHours: 8.6, baseElevationM: 2420, totalClimbM: 780, lengthScale: 1.22, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Very Hard' },

  // --- Nepal, Bhutan, Pakistan & Tibet (14) ---
  { slug: 'mustang-kali-gandaki', name: 'Upper Mustang Gorge', regionLabel: 'Nepal Himalayas', baseTemplateId: 'spiti-gorge', weather: 'clear', season: 'autumn', timeOfDayHours: 10.4, baseElevationM: 3220, totalClimbM: 940, lengthScale: 1.38, widthMinM: 2.8, widthMaxM: 3.5, tier: 'Extreme' },
  { slug: 'manang-annapurna', name: 'Chame–Manang Cliffway', regionLabel: 'Annapurna · Nepal', baseTemplateId: 'himalayan-pass', weather: 'rain', season: 'monsoon', timeOfDayHours: 13.8, baseElevationM: 2680, totalClimbM: 1020, lengthScale: 1.42, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Impossible' },
  { slug: 'dolpo-high-track', name: 'Dolpo Rock Shelf', regionLabel: 'Western Nepal', baseTemplateId: 'spiti-gorge', weather: 'fog', season: 'autumn', timeOfDayHours: 15.2, baseElevationM: 3840, totalClimbM: 920, lengthScale: 1.46, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Nightmare' },
  { slug: 'thrumshing-la-fog', name: 'Thrumshing La Vertical', regionLabel: 'Central Bhutan', baseTemplateId: 'yungas-death-road', weather: 'fog', season: 'monsoon', timeOfDayHours: 7.2, baseElevationM: 2950, totalClimbM: 980, lengthScale: 1.36, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Impossible' },
  { slug: 'dochula-ice-bends', name: 'Dochula Snow Hairpins', regionLabel: 'Bhutan Highlands', baseTemplateId: 'snow-summit', weather: 'storm', season: 'winter', timeOfDayHours: 10.8, baseElevationM: 2880, totalClimbM: 760, lengthScale: 1.24, widthMinM: 3.0, widthMaxM: 3.6, tier: 'Very Hard' },
  { slug: 'fairy-meadows-ledge', name: 'Fairy Meadows Jeep Cut', regionLabel: 'Nanga Parbat · Pakistan', baseTemplateId: 'sach-pass', weather: 'clear', season: 'summer', timeOfDayHours: 9.4, baseElevationM: 2580, totalClimbM: 1060, lengthScale: 1.34, widthMinM: 2.8, widthMaxM: 3.2, tier: 'Impossible' },
  { slug: 'khunjerab-snow-cut', name: 'Khunjerab Pass 4693 m', regionLabel: 'Karakoram · Pakistan', baseTemplateId: 'karakoram-glacier', weather: 'storm', season: 'winter', timeOfDayHours: 11.8, baseElevationM: 4120, totalClimbM: 880, lengthScale: 1.40, widthMinM: 2.9, widthMaxM: 3.4, tier: 'Nightmare' },
  { slug: 'babusar-top-night', name: 'Babusar Top Night Run', regionLabel: 'Kaghan · Pakistan', baseTemplateId: 'night-ridge', weather: 'fog', season: 'autumn', timeOfDayHours: 22.8, baseElevationM: 3420, totalClimbM: 840, lengthScale: 1.28, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Extreme' },
  { slug: 'deusai-mud-plateau', name: 'Deosai Plains Mud Bog', regionLabel: 'Skardu · Pakistan', baseTemplateId: 'siberia-mud-bog', weather: 'rain', season: 'summer', timeOfDayHours: 14.8, baseElevationM: 3960, totalClimbM: 640, lengthScale: 1.42, widthMinM: 3.1, widthMaxM: 4.0, tier: 'Extreme' },
  { slug: 'skardu-gorge-rockfall', name: 'Skardu River Rockwall', regionLabel: 'Baltistan · Pakistan', baseTemplateId: 'border-checkpoint', weather: 'clear', season: 'summer', timeOfDayHours: 12.0, baseElevationM: 2450, totalClimbM: 860, lengthScale: 1.38, widthMinM: 2.8, widthMaxM: 3.4, tier: 'Nightmare' },
  { slug: 'nujiang-72-turns', name: 'Nujiang 72 Turns', regionLabel: 'Tibetan Plateau', baseTemplateId: 'spiti-gorge', weather: 'fog', season: 'autumn', timeOfDayHours: 16.4, baseElevationM: 3820, totalClimbM: 1080, lengthScale: 1.48, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Impossible' },
  { slug: 'tanggula-blizzard', name: 'Tanggula High Blizzard', regionLabel: 'Qinghai–Tibet', baseTemplateId: 'snow-summit', weather: 'storm', season: 'winter', timeOfDayHours: 13.2, baseElevationM: 4540, totalClimbM: 760, lengthScale: 1.50, widthMinM: 3.1, widthMaxM: 3.9, tier: 'Nightmare' },
  { slug: 'guoliang-rock-tunnel', name: 'Cliffside Window Tunnel', regionLabel: 'Taihang Wall', baseTemplateId: 'desert-canyon', weather: 'clear', season: 'autumn', timeOfDayHours: 10.0, baseElevationM: 1680, totalClimbM: 790, lengthScale: 1.24, widthMinM: 2.8, widthMaxM: 3.4, tier: 'Impossible' },
  { slug: 'everest-north-bends', name: 'Rongbuk North Hairpins', regionLabel: 'Tibet', baseTemplateId: 'karakoram-glacier', weather: 'fog', season: 'winter', timeOfDayHours: 7.9, baseElevationM: 4720, totalClimbM: 820, lengthScale: 1.45, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Impossible' },

  // --- South America: Bolivia & Peru Andes (10) ---
  { slug: 'yungas-night-cloud', name: 'Yungas Night Cloud', regionLabel: 'Coroico · Bolivia', baseTemplateId: 'night-ridge', weather: 'storm', season: 'monsoon', timeOfDayHours: 23.4, baseElevationM: 2150, totalClimbM: 940, lengthScale: 1.32, widthMinM: 2.8, widthMaxM: 3.4, tier: 'Impossible' },
  { slug: 'yungas-waterfall-cut', name: 'San Juan Waterfall Ledge', regionLabel: 'La Paz · Bolivia', baseTemplateId: 'yungas-death-road', weather: 'storm', season: 'monsoon', timeOfDayHours: 11.6, baseElevationM: 1940, totalClimbM: 980, lengthScale: 1.30, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Nightmare' },
  { slug: 'salar-andes-climb', name: 'Uyuni High Rim Track', regionLabel: 'Altiplano · Bolivia', baseTemplateId: 'desert-canyon', weather: 'clear', season: 'winter', timeOfDayHours: 8.5, baseElevationM: 3820, totalClimbM: 740, lengthScale: 1.36, widthMinM: 3.0, widthMaxM: 3.6, tier: 'Very Hard' },
  { slug: 'canon-del-pato', name: 'Cañón del Pato Tunnels', regionLabel: 'Ancash · Peru', baseTemplateId: 'desert-canyon', weather: 'clear', season: 'summer', timeOfDayHours: 13.4, baseElevationM: 1860, totalClimbM: 920, lengthScale: 1.40, widthMinM: 2.8, widthMaxM: 3.5, tier: 'Impossible' },
  { slug: 'abra-malaga-mist', name: 'Abra Málaga Cloud Drop', regionLabel: 'Cusco · Peru', baseTemplateId: 'yungas-death-road', weather: 'fog', season: 'monsoon', timeOfDayHours: 7.2, baseElevationM: 3420, totalClimbM: 960, lengthScale: 1.34, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Extreme' },
  { slug: 'ticlio-pass-4818', name: 'Ticlio Pass Ice Wall', regionLabel: 'Andes · Peru', baseTemplateId: 'karakoram-glacier', weather: 'storm', season: 'winter', timeOfDayHours: 15.4, baseElevationM: 4120, totalClimbM: 880, lengthScale: 1.38, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Nightmare' },
  { slug: 'huascaran-scree', name: 'Huascarán Scree Shelf', regionLabel: 'Cordillera Blanca · Peru', baseTemplateId: 'spiti-gorge', weather: 'fog', season: 'autumn', timeOfDayHours: 10.6, baseElevationM: 3740, totalClimbM: 920, lengthScale: 1.32, widthMinM: 2.8, widthMaxM: 3.5, tier: 'Extreme' },
  { slug: 'cotahuasi-canyon', name: 'Cotahuasi Rim Road', regionLabel: 'Arequipa · Peru', baseTemplateId: 'desert-canyon', weather: 'clear', season: 'summer', timeOfDayHours: 16.8, baseElevationM: 2980, totalClimbM: 1040, lengthScale: 1.44, widthMinM: 2.8, widthMaxM: 3.4, tier: 'Impossible' },
  { slug: 'patagonia-ripa-wind', name: 'Andes Crosswind Ridge', regionLabel: 'Patagonia', baseTemplateId: 'snow-summit', weather: 'storm', season: 'winter', timeOfDayHours: 17.6, baseElevationM: 1420, totalClimbM: 820, lengthScale: 1.36, widthMinM: 2.9, widthMaxM: 3.4, tier: 'Extreme' },
  { slug: 'atacama-salt-climb', name: 'Atacama High Mesa', regionLabel: 'Northern Andes', baseTemplateId: 'desert-canyon', weather: 'clear', season: 'summer', timeOfDayHours: 12.6, baseElevationM: 3420, totalClimbM: 760, lengthScale: 1.40, widthMinM: 3.0, widthMaxM: 3.6, tier: 'Very Hard' },

  // --- Europe: Alps, Dolomites, Norway & Caucasus (10) ---
  { slug: 'stelvio-48-hairpins', name: 'Stelvio 48 Ice Bends', regionLabel: 'Italian Alps', baseTemplateId: 'autumn-forest', weather: 'fog', season: 'winter', timeOfDayHours: 9.0, baseElevationM: 1980, totalClimbM: 1080, lengthScale: 1.38, widthMinM: 3.0, widthMaxM: 3.6, tier: 'Extreme' },
  { slug: 'passo-gavia-cliff', name: 'Passo Gavia Blind Ledge', regionLabel: 'Dolomites · Italy', baseTemplateId: 'himalayan-pass', weather: 'fog', season: 'winter', timeOfDayHours: 14.4, baseElevationM: 2120, totalClimbM: 940, lengthScale: 1.30, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Nightmare' },
  { slug: 'grimsel-granite-drop', name: 'Grimsel Granite Drop', regionLabel: 'Swiss Alps', baseTemplateId: 'snow-summit', weather: 'rain', season: 'autumn', timeOfDayHours: 8.4, baseElevationM: 1780, totalClimbM: 880, lengthScale: 1.28, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Very Hard' },
  { slug: 'furka-night-fog', name: 'Furka Pass Night Fog', regionLabel: 'Swiss Alps', baseTemplateId: 'night-ridge', weather: 'fog', season: 'winter', timeOfDayHours: 22.0, baseElevationM: 2040, totalClimbM: 860, lengthScale: 1.26, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Extreme' },
  { slug: 'grossglockner-blizz', name: 'Grossglockner Snowline', regionLabel: 'Austrian Alps', baseTemplateId: 'snow-summit', weather: 'storm', season: 'winter', timeOfDayHours: 12.2, baseElevationM: 2140, totalClimbM: 920, lengthScale: 1.34, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Extreme' },
  { slug: 'trollstigen-waterfall', name: 'Trollstigen Mist Cut', regionLabel: 'Norway Fjords', baseTemplateId: 'monsoon-valley', weather: 'rain', season: 'autumn', timeOfDayHours: 15.6, baseElevationM: 520, totalClimbM: 860, lengthScale: 1.26, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Nightmare' },
  { slug: 'lysebotn-27-bends', name: 'Lysebotn Fjord Spirals', regionLabel: 'Southern Norway', baseTemplateId: 'autumn-forest', weather: 'fog', season: 'autumn', timeOfDayHours: 17.8, baseElevationM: 380, totalClimbM: 820, lengthScale: 1.22, widthMinM: 3.0, widthMaxM: 3.6, tier: 'Very Hard' },
  { slug: 'svaneti-ushguli-mud', name: 'Ushguli Mud Gorge', regionLabel: 'Caucasus · Georgia', baseTemplateId: 'siberia-mud-bog', weather: 'storm', season: 'monsoon', timeOfDayHours: 11.4, baseElevationM: 1840, totalClimbM: 890, lengthScale: 1.38, widthMinM: 3.0, widthMaxM: 3.8, tier: 'Nightmare' },
  { slug: 'abano-pass-tusheti', name: 'Abano Pass Cliff Track', regionLabel: 'Tusheti · Caucasus', baseTemplateId: 'sach-pass', weather: 'rain', season: 'autumn', timeOfDayHours: 13.6, baseElevationM: 2180, totalClimbM: 1020, lengthScale: 1.44, widthMinM: 2.8, widthMaxM: 3.5, tier: 'Impossible' },
  { slug: 'transalpina-night', name: 'Transalpina High Night', regionLabel: 'Carpathians', baseTemplateId: 'night-ridge', weather: 'clear', season: 'autumn', timeOfDayHours: 21.8, baseElevationM: 1620, totalClimbM: 840, lengthScale: 1.28, widthMinM: 2.9, widthMaxM: 3.4, tier: 'Extreme' },

  // --- Siberia, Rockies, Alaska & Iceland (10) ---
  { slug: 'kolyma-bones-road', name: 'Kolyma Permafrost Track', regionLabel: 'Eastern Siberia', baseTemplateId: 'siberia-mud-bog', weather: 'storm', season: 'winter', timeOfDayHours: 10.2, baseElevationM: 940, totalClimbM: 680, lengthScale: 1.52, widthMinM: 3.0, widthMaxM: 3.9, tier: 'Impossible' },
  { slug: 'yamal-ice-bog', name: 'Yamal Thaw Mud Bog', regionLabel: 'Arctic Siberia', baseTemplateId: 'siberia-mud-bog', weather: 'rain', season: 'summer', timeOfDayHours: 14.0, baseElevationM: 280, totalClimbM: 620, lengthScale: 1.46, widthMinM: 3.1, widthMaxM: 4.0, tier: 'Nightmare' },
  { slug: 'dalton-atigun-pass', name: 'Atigun Pass Black Ice', regionLabel: 'Alaska Haul Road', baseTemplateId: 'snow-summit', weather: 'storm', season: 'winter', timeOfDayHours: 11.0, baseElevationM: 1120, totalClimbM: 820, lengthScale: 1.48, widthMinM: 3.0, widthMaxM: 3.9, tier: 'Extreme' },
  { slug: 'denali-ridge-fog', name: 'Denali Blizzard Shelf', regionLabel: 'Alaska Range', baseTemplateId: 'karakoram-glacier', weather: 'fog', season: 'winter', timeOfDayHours: 15.8, baseElevationM: 1640, totalClimbM: 880, lengthScale: 1.42, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Nightmare' },
  { slug: 'million-dollar-cliff', name: 'Red Mountain Drop', regionLabel: 'San Juan · Rockies', baseTemplateId: 'desert-canyon', weather: 'fog', season: 'autumn', timeOfDayHours: 16.2, baseElevationM: 2980, totalClimbM: 860, lengthScale: 1.32, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Extreme' },
  { slug: 'black-bear-switchback', name: 'Black Bear Steps', regionLabel: 'Colorado Rockies', baseTemplateId: 'spiti-gorge', weather: 'clear', season: 'summer', timeOfDayHours: 9.6, baseElevationM: 3420, totalClimbM: 940, lengthScale: 1.24, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Impossible' },
  { slug: 'imogene-pass-scree', name: 'Imogene High Scree', regionLabel: 'Rocky Mountains', baseTemplateId: 'spiti-gorge', weather: 'rain', season: 'autumn', timeOfDayHours: 13.2, baseElevationM: 3320, totalClimbM: 920, lengthScale: 1.30, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Extreme' },
  { slug: 'kicking-horse-ice', name: 'Kicking Horse Canyon', regionLabel: 'Canadian Rockies', baseTemplateId: 'snow-summit', weather: 'storm', season: 'winter', timeOfDayHours: 18.4, baseElevationM: 1460, totalClimbM: 790, lengthScale: 1.36, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Very Hard' },
  { slug: 'westfjords-cliff-ice', name: 'Westfjords Storm Shelf', regionLabel: 'Iceland', baseTemplateId: 'karakoram-glacier', weather: 'storm', season: 'winter', timeOfDayHours: 12.8, baseElevationM: 320, totalClimbM: 760, lengthScale: 1.30, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Nightmare' },
  { slug: 'askja-lava-desert', name: 'Askja Highland Lava', regionLabel: 'Iceland Interior', baseTemplateId: 'desert-canyon', weather: 'fog', season: 'autumn', timeOfDayHours: 19.0, baseElevationM: 980, totalClimbM: 720, lengthScale: 1.38, widthMinM: 3.0, widthMaxM: 3.6, tier: 'Extreme' },

  // --- SE Asia, Africa & New Zealand (8) ---
  { slug: 'ha-giang-ma-pi-leng', name: 'Ma Pi Leng Cliff Pass', regionLabel: 'Ha Giang · Vietnam', baseTemplateId: 'yungas-death-road', weather: 'fog', season: 'monsoon', timeOfDayHours: 7.6, baseElevationM: 1120, totalClimbM: 880, lengthScale: 1.34, widthMinM: 2.8, widthMaxM: 3.5, tier: 'Impossible' },
  { slug: 'sapa-o-quy-ho', name: 'O Quy Ho Cloud Spine', regionLabel: 'Northern Vietnam', baseTemplateId: 'monsoon-valley', weather: 'rain', season: 'monsoon', timeOfDayHours: 15.0, baseElevationM: 1620, totalClimbM: 840, lengthScale: 1.28, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Extreme' },
  { slug: 'kelok-44-jungle', name: 'Kelok 44 Jungle Bends', regionLabel: 'Sumatra · Indonesia', baseTemplateId: 'monsoon-valley', weather: 'storm', season: 'monsoon', timeOfDayHours: 14.4, baseElevationM: 780, totalClimbM: 760, lengthScale: 1.26, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Very Hard' },
  { slug: 'bromo-ash-ridge', name: 'Bromo Volcanic Ridge', regionLabel: 'East Java · Indonesia', baseTemplateId: 'desert-canyon', weather: 'fog', season: 'autumn', timeOfDayHours: 6.8, baseElevationM: 2120, totalClimbM: 820, lengthScale: 1.24, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Extreme' },
  { slug: 'sani-pass-lesotho', name: 'Sani Pass Switchbacks', regionLabel: 'Drakensberg · Africa', baseTemplateId: 'spiti-gorge', weather: 'storm', season: 'summer', timeOfDayHours: 16.0, baseElevationM: 2180, totalClimbM: 940, lengthScale: 1.32, widthMinM: 2.9, widthMaxM: 3.6, tier: 'Nightmare' },
  { slug: 'simien-high-cliff', name: 'Simien Escarpment', regionLabel: 'Ethiopian Highlands', baseTemplateId: 'desert-canyon', weather: 'clear', season: 'summer', timeOfDayHours: 11.2, baseElevationM: 3120, totalClimbM: 920, lengthScale: 1.36, widthMinM: 2.8, widthMaxM: 3.3, tier: 'Extreme' },
  { slug: 'skippers-canyon-nz', name: 'Skippers Canyon Cut', regionLabel: 'Queenstown · NZ', baseTemplateId: 'himalayan-pass', weather: 'fog', season: 'autumn', timeOfDayHours: 10.4, baseElevationM: 640, totalClimbM: 860, lengthScale: 1.28, widthMinM: 2.8, widthMaxM: 3.2, tier: 'Impossible' },
  { slug: 'milford-alpine-night', name: 'Homer Alpine Night', regionLabel: 'Fiordland · NZ', baseTemplateId: 'night-ridge', weather: 'rain', season: 'winter', timeOfDayHours: 22.6, baseElevationM: 820, totalClimbM: 780, lengthScale: 1.26, widthMinM: 2.9, widthMaxM: 3.5, tier: 'Nightmare' },
];

const ARCHETYPE_LABELS: Readonly<Record<ExtremeRoadArchetype, string>> = {
  'zigzag-hairpin': 'asymmetric stacked switchbacks & apex pinches',
  'cliffhanger-shelf': 'blind cliff overhangs, erratic humps & saddle drops',
  'window-tunnel-gorge': 'blasted rock-wall gorge & narrow slot pinches',
  'technical-steps': 'steep stepped rock ramps, blind flats & sudden dips',
  'waterfall-cloud-cut': 'blind cloud curves with surprise ford ambushes',
  'permafrost-mud-bog': 'deep mud bogs, rock shelves & washout crossings',
};

function buildArchetypeCliffSides(
  arch: ExtremeRoadArchetype,
  tier: ExtremeMapBlueprint['tier'],
  seed: number,
): Array<'left' | 'right' | 'both'> {
  const s = Math.abs(seed);
  const pool: ReadonlyArray<ReadonlyArray<'left' | 'right' | 'both'>> =
    arch === 'cliffhanger-shelf'
      ? [
          ['right', 'both', 'left', 'both', 'right', 'both'],
          ['left', 'both', 'right', 'both', 'both', 'left'],
          ['both', 'right', 'both', 'left', 'right', 'both'],
          ['right', 'left', 'both', 'both', 'left', 'both'],
        ]
      : arch === 'window-tunnel-gorge'
        ? [
            ['right', 'left', 'right', 'both', 'left', 'right'],
            ['left', 'right', 'both', 'left', 'right', 'both'],
            ['right', 'both', 'left', 'right', 'left', 'both'],
          ]
        : arch === 'permafrost-mud-bog'
          ? [
              ['right', 'both', 'left', 'right', 'both', 'left'],
              ['left', 'right', 'both', 'left', 'both', 'right'],
              ['right', 'left', 'both', 'right', 'left', 'both'],
            ]
          : arch === 'zigzag-hairpin'
            ? [
                ['right', 'left', 'right', 'left', 'both', 'right'],
                ['left', 'right', 'left', 'both', 'right', 'both'],
                ['right', 'both', 'left', 'right', 'both', 'left'],
              ]
            : arch === 'technical-steps'
              ? [
                  ['right', 'both', 'right', 'left', 'both', 'right'],
                  ['left', 'both', 'left', 'right', 'both', 'left'],
                  ['right', 'left', 'both', 'right', 'both', 'both'],
                ]
              : [
                  ['right', 'left', 'both', 'right', 'both', 'left'],
                  ['left', 'both', 'right', 'left', 'both', 'right'],
                  ['right', 'both', 'left', 'both', 'right', 'left'],
                ];
  const base = [...pool[s % pool.length]];
  if (tier === 'Impossible' && base.filter((c) => c === 'both').length < 3) {
    base[(s >> 2) % 4 + 1] = 'both';
  }
  return base;
}

function buildExtraExtremeLevel(bp: ExtremeMapBlueprint, index: number): LevelSpec {
  const templates = makeTemplateMap();
  const base = templates.get(bp.baseTemplateId) ?? CORE_LEVELS[0];
  const seed = hashSeed(bp.slug);
  const tintShift = ((seed % 17) - 8) * 0.015;
  const skyShift = ((seed % 13) - 6) * 0.012;
  const numLabel = String(index + 13).padStart(3, '0');
  const id = `exp-${numLabel}-${bp.slug}` as LevelId;
  const arch = classifyRoadArchetype(id);

  const isSnow = bp.baseTemplateId === 'snow-summit' || bp.baseTemplateId === 'karakoram-glacier';
  const climate = diversifyClimate(bp, seed, index, isSnow);
  const isNight = climate.timeOfDayHours >= 20 || climate.timeOfDayHours < 5.5;
  const cliffCycle = buildArchetypeCliffSides(arch, bp.tier, seed);
  const bioShift = ((seed % 23) - 11) * 0.014;
  const warmShift = (((seed >> 4) % 19) - 9) * 0.012;
  const vegDense = Math.round(Math.max(0.25, Math.min(1.45, base.vegetation.densityScale * (0.72 + ((seed % 11) * 0.065)))) * 100) / 100;
  const vegKind =
    climate.season === 'winter' && base.vegetation.kind === 'pine'
      ? 'snow-pine'
      : climate.season === 'autumn' && base.vegetation.kind === 'lush-broadleaf'
        ? 'autumn-broadleaf'
        : base.vegetation.kind;
  const snowlineDelta = isSnow ? -((seed % 4) * 28) : (climate.season === 'winter' ? -420 + (seed % 220) : ((seed % 5) - 2) * 140);
  const fogScale =
    Math.round(
      Math.max(
        0.55,
        Math.min(
          2.1,
          base.sky.fogDensityScale *
            (climate.weather === 'fog' ? 1.15 + (seed % 5) * 0.06 : climate.weather === 'clear' ? 0.78 + (seed % 4) * 0.06 : 0.95 + (seed % 5) * 0.05),
        ),
      ) * 100,
    ) / 100;

  const lateralAmplitudeM =
    arch === 'zigzag-hairpin'
      ? 145 + (seed % 42)
      : arch === 'window-tunnel-gorge'
        ? 100 + (seed % 38)
        : arch === 'permafrost-mud-bog'
          ? 125 + (seed % 45)
          : arch === 'technical-steps'
            ? 125 + (seed % 42)
            : 110 + (seed % 45);
  const switchbackCycles =
    arch === 'zigzag-hairpin'
      ? 7 + (seed % 3)
      : arch === 'window-tunnel-gorge'
        ? 5 + (seed % 3)
        : arch === 'permafrost-mud-bog'
          ? 4 + (seed % 2)
          : 5 + (seed % 3);
  const wiggleAmplitudeM =
    arch === 'cliffhanger-shelf'
      ? 24 + (seed % 14)
      : arch === 'window-tunnel-gorge'
        ? 26 + (seed % 14)
        : arch === 'waterfall-cloud-cut'
          ? 30 + (seed % 14)
          : arch === 'zigzag-hairpin'
            ? 32 + (seed % 16)
            : 26 + (seed % 14);

  // Widen extreme mountain roads enough for oncoming AI trucks/buses (2.4–2.5 m)
  // to cross mirror-to-mirror on cliff ledges with zero guardrails.
  const effWidthMinM = Math.round(Math.max(4.4, Math.min(5.0, bp.widthMinM + 1.6)) * 10) / 10;
  const effWidthMaxM =
    Math.round(Math.min(5.9, Math.max(effWidthMinM + 0.7, bp.widthMaxM + 1.7)) * 10) / 10;

  return {
    ...base,
    id,
    name: `${numLabel} · ${bp.name}`,
    regionLabel: bp.regionLabel,
    environment: `${bp.tier} ${arch.replace(/-/g, ' ')} cliff route`,
    description: `${bp.regionLabel}: ${bp.tier} mountain expedition — ${ARCHETYPE_LABELS[arch]} (${effWidthMinM.toFixed(1)}–${effWidthMaxM.toFixed(1)} m wide, ${bp.totalClimbM} m climb, zero guardrails). Clear the summit to auto-advance.`,
    difficulty: 5,
    weather: climate.weather,
    season: climate.season,
    timeOfDayHours: climate.timeOfDayHours,
    headlightsOnSpawn: isNight || climate.weather === 'fog' || climate.weather === 'storm',
    precipitation: climate.precipitation,
    precipitationIntensity: climate.precipitationIntensity,
    route: {
      ...base.route,
      seed,
      useAuthoredRoute: false,
      baseElevationM: bp.baseElevationM,
      totalClimbM: bp.totalClimbM,
      lengthScale: bp.lengthScale,
      lateralAmplitudeM,
      switchbackCycles,
      wiggleAmplitudeM,
      widthMinM: effWidthMinM,
      widthMaxM: effWidthMaxM,
      cliffSides: cliffCycle,
      nodeNames: [
        `${bp.name} Base Depot`,
        `${bp.name} Lower Bend`,
        `${bp.name} Gorge Junction`,
        `${bp.name} Cliff Shelter`,
        `${bp.name} Ridge Turnout`,
        `${bp.name} Summit Finish`,
      ],
    },
    terrain: {
      ...base.terrain,
      reliefScale: Math.round(Math.max(0.75, Math.min(1.55, 0.98 + (seed % 28) * 0.018)) * 1000) / 1000,
      gorgeDepthM: Math.min(520, Math.round(base.terrain.gorgeDepthM + (seed % 140))),
      seedOffset: Math.round(((seed % 900) + 11.73) * 100) / 100,
      snowlineAboveBaseM: Math.round(base.terrain.snowlineAboveBaseM + snowlineDelta),
      grasslineAboveBaseM: Math.round(base.terrain.grasslineAboveBaseM + ((seed % 7) - 3) * 90),
      cliffDropScale: bp.tier === 'Impossible' ? 1.38 + (seed % 5) * 0.03 : 1.2 + (seed % 6) * 0.025,
      cutWallScale: 1.04 + (seed % 16) * 0.022,
    },
    vegetation: {
      ...base.vegetation,
      kind: vegKind,
      densityScale: vegDense,
      treeScale: Math.round(Math.max(0.72, Math.min(1.38, base.vegetation.treeScale * (0.85 + (seed % 7) * 0.05))) * 100) / 100,
      foliageTint: shiftRgb(base.vegetation.foliageTint, bioShift * 0.8, warmShift * 0.9, -bioShift * 0.5),
      deadTreeChance: Math.round(Math.max(0, Math.min(0.65, base.vegetation.deadTreeChance + ((seed % 7) - 2) * 0.04)) * 100) / 100,
    },
    palette: {
      ...base.palette,
      rockTint: shiftRgb(base.palette.rockTint, tintShift + bioShift * 0.4, tintShift * 0.7, -tintShift * 0.5 + warmShift * 0.4),
      grass: shiftRgb(base.palette.grass, warmShift * 0.7, bioShift * 0.8, -warmShift * 0.4),
      dryGrass: shiftRgb(base.palette.dryGrass, tintShift * 0.8, warmShift * 0.6, -bioShift * 0.5),
      roadGravel: shiftRgb(base.palette.roadGravel, tintShift * 0.6, tintShift * 0.5 + warmShift * 0.3, -tintShift * 0.4),
      roadMud: shiftRgb(base.palette.roadMud, bioShift * 0.5, warmShift * 0.4, -tintShift * 0.3),
      boulderAlbedo: shiftRgb(base.palette.boulderAlbedo, -tintShift * 0.5, bioShift * 0.4, tintShift * 0.3),
    },
    sky: {
      ...base.sky,
      dayZenith: shiftRgb(base.sky.dayZenith, skyShift, skyShift * 0.6 + warmShift * 0.4, -skyShift * 0.4 + bioShift * 0.3),
      dayHorizon: shiftRgb(base.sky.dayHorizon, warmShift * 0.6, skyShift * 0.5, -warmShift * 0.3),
      sunTint: shiftRgb(base.sky.sunTint, warmShift * 0.5, -skyShift * 0.2, -warmShift * 0.4),
      fogDensityScale: fogScale,
      ridgeScaleY: Math.round(Math.max(0.55, Math.min(1.65, base.sky.ridgeScaleY * (0.86 + (seed % 9) * 0.035))) * 100) / 100,
    },
  };
}

/**
 * Full 100-map Extreme Hard expedition catalog:
 * Indices 0..11: original 12 core hand-crafted maps (unchanged).
 * Indices 12..99: 88 unique real-world inspired Extreme Hard mountain maps.
 */
export const EXTREME_MAPS_100: readonly LevelSpec[] = [
  ...CORE_LEVELS,
  ...EXTRA_BLUEPRINTS.map((bp, i) => buildExtraExtremeLevel(bp, i)),
];

const EXTREME_BY_ID = new Map<string, LevelSpec>(EXTREME_MAPS_100.map((m) => [m.id, m]));
const EXTREME_INDEX_BY_ID = new Map<string, number>(EXTREME_MAPS_100.map((m, i) => [m.id, i]));

export function getAllExtremeMaps(): readonly LevelSpec[] {
  return EXTREME_MAPS_100;
}

export function getExtremeMapById(id: string | null | undefined): LevelSpec | null {
  if (!id) return null;
  return EXTREME_BY_ID.get(id) ?? null;
}

export function getExtremeMapNumber(id: string | null | undefined): number {
  const idx = id ? EXTREME_INDEX_BY_ID.get(id) : undefined;
  return typeof idx === 'number' ? idx + 1 : 1;
}

export type ExtremeRoadArchetype =
  | 'zigzag-hairpin'
  | 'cliffhanger-shelf'
  | 'window-tunnel-gorge'
  | 'technical-steps'
  | 'waterfall-cloud-cut'
  | 'permafrost-mud-bog';

export interface ProceduralStructureSpec {
  id: string;
  type: 'timber_bridge' | 'rock_cut_tunnel';
  name: string;
  segmentId: string;
  sNorm: number;
  lengthM: number;
  clearanceHeightM?: number;
}

export interface ProceduralWaterfallSpec {
  id: string;
  name: string;
  segmentId: string;
  sNorm: number;
  heightM: number;
  widthM: number;
}

export interface ProceduralMudSpec {
  id: string;
  kind: 'mud_patch' | 'snow_rut';
  name: string;
  segmentId: string;
  sNorm: number;
  lengthM: number;
  maxDepthM: number;
  maxDragMultiplier: number;
}

export interface ProceduralHazardSpec {
  id: string;
  kind: 'boulder_chicane' | 'cliff_washout_pinch' | 'corduroy_mud_trap' | 'ridge_gale_saddle';
  name: string;
  segmentId: string;
  sNorm: number;
  lengthM: number;
  severity: number;
}

/**
 * Classifies any map into one of 6 real-world road geometry archetypes derived
 * from Zuluk/Stelvio/Nujiang/Trollstigen, Killar-Kishtwar/Fairy Meadows,
 * Guoliang/Canon del Pato, Black Bear Pass, Yungas/Thrumshing La, and
 * Abano/Kolyma/Deosai.
 */
export function classifyRoadArchetype(id: string): ExtremeRoadArchetype {
  const s = id.toLowerCase();
  if (/skippers-canyon/.test(s)) return 'cliffhanger-shelf';
  if (/abano|tanggula|dalton-atigun/.test(s)) return 'permafrost-mud-bog';
  if (/hairpin|loops|bends|turns|stelvio|lysebotn|trollstigen|kelok|zuluk|gata|nujiang|sani|rohtang|chamba-tissa|munsiyari|babusar|furka/.test(s)) {
    return 'zigzag-hairpin';
  }
  if (/tunnel|guoliang|canon-del-pato|rockcut|granite|canyon|slot|gorge|darcha-padum|mustang-kali|turtuk-shyok|kicking-horse|niti-border/.test(s)) {
    return 'window-tunnel-gorge';
  }
  if (/steps|black-bear|imogene|khardung|umling|ticlio|mana|shinku|scree|jalori|pensi-la|chang-la|baralacha|tanglang|grossglockner|gurudongmar|askja/.test(s)) {
    return 'technical-steps';
  }
  if (/waterfall|yungas|cloud|mist|deluge|monsoon|ma-pi-leng|o-quy-ho|thrumshing|cherrapunji|dibang|sinthan-top|denali-ridge|kalatop|milford-alpine/.test(s)) {
    return 'waterfall-cloud-cut';
  }
  if (/mud|bog|kolyma|yamal|deosai|deusai|ushguli|thaw|permafrost|pin-valley|lachung/.test(s)) {
    return 'permafrost-mud-bog';
  }
  return 'cliffhanger-shelf';
}

export function buildProceduralStructuresForLevel(levelId: string): ProceduralStructureSpec[] | null {
  const lvl = getExtremeMapById(levelId);
  if (!lvl || !levelId.startsWith('exp-')) return null;
  const arch = classifyRoadArchetype(levelId);
  const seed = hashSeed(`${levelId}:struct`);
  const jitter = (offset: number, span: number) =>
    Math.round((offset + (((seed >> (offset * 3)) % 100) / 100) * span) * 100) / 100;

  if (arch === 'window-tunnel-gorge') {
    return [
      { id: `${levelId}-t1`, type: 'rock_cut_tunnel', name: `${lvl.name} Window Gallery I`, segmentId: 'seg-main-01', sNorm: jitter(0.46, 0.14), lengthM: 44, clearanceHeightM: 5.9 },
      { id: `${levelId}-b1`, type: 'timber_bridge', name: `${lvl.name} Slot Chasm Span`, segmentId: 'seg-main-02', sNorm: jitter(0.36, 0.18), lengthM: 30 },
      { id: `${levelId}-t2`, type: 'rock_cut_tunnel', name: `${lvl.name} Cliff Cut Gallery II`, segmentId: 'seg-main-03', sNorm: jitter(0.44, 0.16), lengthM: 46, clearanceHeightM: 5.8 },
      { id: `${levelId}-t3`, type: 'rock_cut_tunnel', name: `${lvl.name} Summit Overhang`, segmentId: 'seg-main-05', sNorm: jitter(0.34, 0.18), lengthM: 40, clearanceHeightM: 5.9 },
    ];
  }
  if (arch === 'permafrost-mud-bog') {
    return [
      { id: `${levelId}-b1`, type: 'timber_bridge', name: `${lvl.name} Corduroy Span I`, segmentId: 'seg-main-01', sNorm: jitter(0.50, 0.14), lengthM: 34 },
      { id: `${levelId}-b2`, type: 'timber_bridge', name: `${lvl.name} Bog Causeway II`, segmentId: 'seg-main-03', sNorm: jitter(0.44, 0.16), lengthM: 32 },
      { id: `${levelId}-t1`, type: 'rock_cut_tunnel', name: `${lvl.name} Frost Cut Gallery`, segmentId: 'seg-main-05', sNorm: jitter(0.34, 0.16), lengthM: 38, clearanceHeightM: 5.9 },
    ];
  }
  return [
    { id: `${levelId}-b1`, type: 'timber_bridge', name: `${lvl.name} Gorge Bailey Span`, segmentId: 'seg-main-01', sNorm: jitter(0.52, 0.14), lengthM: 28 },
    { id: `${levelId}-t1`, type: 'rock_cut_tunnel', name: `${lvl.name} Rock-Cut Gallery`, segmentId: 'seg-main-02', sNorm: jitter(0.40, 0.18), lengthM: 42, clearanceHeightM: 5.9 },
    { id: `${levelId}-t2`, type: 'rock_cut_tunnel', name: `${lvl.name} Cornice Half-Tunnel`, segmentId: 'seg-main-04', sNorm: jitter(0.36, 0.18), lengthM: 38, clearanceHeightM: 5.8 },
  ];
}

export function buildProceduralWaterfallsForLevel(levelId: string): ProceduralWaterfallSpec[] | null {
  const lvl = getExtremeMapById(levelId);
  if (!lvl || !levelId.startsWith('exp-')) return null;
  const arch = classifyRoadArchetype(levelId);
  const wet = arch === 'waterfall-cloud-cut' || lvl.weather === 'rain' || lvl.weather === 'storm';
  if (!wet && arch !== 'zigzag-hairpin') return [];
  const seed = hashSeed(`${levelId}:wf`);
  const j = (base: number, idx: number) => Math.round((base + (((seed + idx * 31) % 14) - 7) * 0.01) * 100) / 100;
  const count = arch === 'waterfall-cloud-cut' ? 4 : 2;
  const segs = ['seg-main-01', 'seg-main-02', 'seg-main-03', 'seg-main-04'];
  return Array.from({ length: count }, (_, i) => ({
    id: `${levelId}-wf-${i + 1}`,
    name: `${lvl.name} Cascade ${i + 1}`,
    segmentId: segs[i % segs.length],
    sNorm: j(0.38 + (i % 2) * 0.2, i),
    heightM: 17 + ((seed + i * 7) % 10),
    widthM: Math.round((3.0 + ((seed + i * 3) % 16) * 0.12) * 10) / 10,
  }));
}

export function buildProceduralMudZonesForLevel(levelId: string): ProceduralMudSpec[] | null {
  const lvl = getExtremeMapById(levelId);
  if (!lvl || !levelId.startsWith('exp-')) return null;
  const arch = classifyRoadArchetype(levelId);
  const isSnow = lvl.season === 'winter' || /snow|ice|glacier|frost|blizz|umling|khunjerab|sela|atigun/.test(levelId);
  const kind: 'mud_patch' | 'snow_rut' = isSnow ? 'snow_rut' : 'mud_patch';
  const seed = hashSeed(`${levelId}:mud`);
  const count = arch === 'permafrost-mud-bog' || arch === 'waterfall-cloud-cut' ? 4 : 2;
  const segs = ['seg-main-01', 'seg-main-02', 'seg-main-03', 'seg-main-04'];
  return Array.from({ length: count }, (_, i) => ({
    id: `${levelId}-mud-${i + 1}`,
    kind,
    name: `${lvl.name} ${isSnow ? 'Snow Rut' : 'Deep Mire'} ${i + 1}`,
    segmentId: segs[i % segs.length],
    sNorm: Math.round((0.32 + (((seed + i * 29) % 36) / 100)) * 100) / 100,
    lengthM: arch === 'permafrost-mud-bog' ? 38 + (i % 2) * 6 : 28 + (i % 2) * 6,
    maxDepthM: arch === 'permafrost-mud-bog' ? 0.34 : 0.26,
    maxDragMultiplier: arch === 'permafrost-mud-bog' ? 2.18 : 1.92,
  }));
}

export function buildProceduralHazardsForLevel(levelId: string): ProceduralHazardSpec[] | null {
  const lvl = getExtremeMapById(levelId);
  if (!lvl || !levelId.startsWith('exp-')) return null;
  const arch = classifyRoadArchetype(levelId);
  const seed = hashSeed(`${levelId}:hz`);
  const s = (base: number, i: number) => Math.round((base + (((seed + i * 19) % 14) - 7) * 0.01) * 100) / 100;
  const baseKinds: ProceduralHazardSpec['kind'][] =
    arch === 'technical-steps'
      ? ['boulder_chicane', 'cliff_washout_pinch', 'boulder_chicane', 'ridge_gale_saddle']
      : arch === 'permafrost-mud-bog'
        ? ['corduroy_mud_trap', 'corduroy_mud_trap', 'cliff_washout_pinch', 'ridge_gale_saddle']
        : ['boulder_chicane', 'cliff_washout_pinch', 'corduroy_mud_trap', 'ridge_gale_saddle'];

  return [
    { id: `${levelId}-hz-1`, kind: baseKinds[0], name: `${lvl.name} Sector I`, segmentId: 'seg-main-01', sNorm: s(0.24, 1), lengthM: 46, severity: 1.25 },
    { id: `${levelId}-hz-2`, kind: baseKinds[1], name: `${lvl.name} Sector II`, segmentId: 'seg-main-02', sNorm: s(0.32, 2), lengthM: 44, severity: 1.32 },
    { id: `${levelId}-hz-3`, kind: baseKinds[2], name: `${lvl.name} Sector III`, segmentId: 'seg-main-03', sNorm: s(0.54, 3), lengthM: 44, severity: 1.28 },
    { id: `${levelId}-hz-4`, kind: baseKinds[3], name: `${lvl.name} Summit Gale`, segmentId: 'seg-main-05', sNorm: s(0.62, 4), lengthM: 54, severity: 1.35 },
    { id: `${levelId}-hz-5`, kind: 'boulder_chicane', name: `${lvl.name} Ridge Bypass`, segmentId: 'seg-alt-ridge', sNorm: s(0.50, 5), lengthM: 44, severity: 1.22 },
  ];
}

export function getNextExtremeMap(currentId: string | null | undefined): LevelSpec {
  const idx = currentId ? EXTREME_INDEX_BY_ID.get(currentId) : undefined;
  if (typeof idx !== 'number') return EXTREME_MAPS_100[1] ?? EXTREME_MAPS_100[0];
  return EXTREME_MAPS_100[(idx + 1) % EXTREME_MAPS_100.length];
}
