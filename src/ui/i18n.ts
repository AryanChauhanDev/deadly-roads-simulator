import { useEffect, useState } from 'react';

export type AppLanguage = 'en';

export const LANGUAGE_STORAGE_KEY = 'dr-language-v1';
export const LANGUAGE_CHANGED_EVENT = 'dr-language-changed';

export interface LanguageOption {
  id: AppLanguage;
  label: string;
  nativeLabel: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { id: 'en', label: 'English', nativeLabel: 'English' },
] as const;

const EN_TRANSLATIONS = {
  // Core menu actions
  'menu.continue': 'Continue Drive',
  'menu.drive': 'Drive',
  'menu.contracts': 'Contracts',
  'menu.garage': 'Garage',
  'menu.settings': 'Settings',
  'menu.worldMap': 'World Map',
  'menu.tutorial': 'Survival Guide',
  'menu.touchLayout': 'Touch Layout',
  'menu.language': 'Language',
  'menu.resume': 'Resume',
  'menu.mainMenu': 'Main Menu',
  'menu.close': 'Close',
  'menu.cancel': 'Cancel',
  'menu.apply': 'Apply',
  'menu.reset': 'Reset',
  'menu.confirm': 'Confirm',

  // HUD telemetry labels
  'hud.speed': 'Speed',
  'hud.rpm': 'RPM',
  'hud.gear': 'Gear',
  'hud.fuel': 'Fuel',
  'hud.airPressure': 'Air PSI',
  'hud.brakeHeat': 'Brake Temp',
  'hud.altitude': 'Altitude',
  'hud.grade': 'Grade',
  'hud.cliffDist': 'Cliff Edge',
  'hud.nextStop': 'Next Stop',
  'hud.lowRange': '4L Low',
  'hud.diffLock': 'Diff Lock',
  'hud.awd': 'AWD',
  'hud.retarder': 'Retarder',
  'hud.parkBrake': 'Park Brake',
  'hud.lights': 'Lights',
  'hud.wipers': 'Wipers',
  'hud.doors': 'Doors',
  'hud.horn': 'Horn',
  'hud.hazards': 'Hazards',
  'hud.camera': 'Camera',
  'hud.openMap': 'Map',

  // Critical warnings
  'warn.cliffDanger': 'Cliff drop nearby — keep inboard',
  'warn.lowAir': 'Low air pressure — build PSI before braking',
  'warn.brakeFade': 'Brakes overheating — engage retarder',
  'warn.handbrakeOn': 'Parking brake on — release to move',
  'warn.doorsOpen': 'Doors open — close doors to drive',
  'warn.neutralGear': 'Neutral selected — shift into gear',
  'warn.fuelEmpty': 'Fuel empty — refuel in Garage',
  'warn.rockfallBlocked': 'Road closed ahead — rockfall hazard',
  'warn.steepGrade': 'Steep grade — select 4L low range',

  // World Map modal
  'map.title': 'Expedition World Map',
  'map.subtitle': 'Real route geometry, elevation profile, and live road status',
  'map.closeMap': 'Close Map',
  'map.zoomIn': 'Zoom In',
  'map.zoomOut': 'Zoom Out',
  'map.recenter': 'Recenter',
  'map.clearWaypoint': 'Clear Waypoint',
  'map.customWaypoint': 'Custom Waypoint',
  'map.clickHint': 'Click map to place waypoint · Drag or arrow keys to pan',
  'map.legendTitle': 'Map Legend',
  'map.legendMain': 'Main Corridor',
  'map.legendAlt': 'Alternate Ridge',
  'map.legendClosed': 'Closed · Rockfall',
  'map.legendBay': 'Passing Bay',
  'map.legendNextStop': 'Next Stop',
  'map.legendWaypoint': 'Waypoint',
  'map.legendPlayer': 'Your Vehicle',
  'map.elevationProfile': 'Elevation Profile',
  'map.totalLength': 'Corridor Length',
  'map.elevationSpan': 'Climb Span',
  'map.waypointDist': 'Waypoint Distance',
  'map.statusClear': 'All road segments open',
  'map.statusClosedCount': '{count} segment closed (Rockfall)',
  'map.closedBadge': 'CLOSED',

  // Touch Layout Editor modal
  'touch.title': 'Touch Layout Editor',
  'touch.subtitle': 'Customize safe-area placement, scale, and opacity per orientation',
  'touch.landscape': 'Landscape',
  'touch.portrait': 'Portrait',
  'touch.presets': 'Presets',
  'touch.presetStandard': 'Standard',
  'touch.presetLeftHanded': 'Left-Handed',
  'touch.presetLargeAccessible': 'Large Accessible',
  'touch.presetCompact': 'Compact',
  'touch.groupWheel': 'Steering Wheel',
  'touch.groupPedals': 'Gas & Brake Pedals',
  'touch.groupGears': 'Gear Paddles & Park',
  'touch.groupVehDrawer': 'Vehicle Drawer & Horn',
  'touch.groupCluster': 'Speed / Gear Cluster',
  'touch.selectedControl': 'Selected Control',
  'touch.size': 'Size',
  'touch.opacity': 'Opacity',
  'touch.position': 'Position',
  'touch.snapGrid': '8px Snap Grid',
  'touch.nudge': 'Nudge Position',
  'touch.undo': 'Undo',
  'touch.redo': 'Redo',
  'touch.resetSelected': 'Reset Selected',
  'touch.resetAll': 'Reset All',
  'touch.apply': 'Apply Layout',
  'touch.cancel': 'Cancel',
  'touch.overlapWarning': 'Control overlap detected: {pairs}',
  'touch.safeAreaNotice': 'Clamped inside screen safe area',
  'touch.noOverlaps': 'No control overlaps detected',

  // Tutorial / Survival Guide modal
  'tutorial.title': 'Off-Road Survival Guide',
  'tutorial.subtitle': 'Essential Himalayan heavy-transport briefing',
  'tutorial.stepCounter': 'Step {current} of {total}',
  'tutorial.prev': 'Previous',
  'tutorial.next': 'Next',
  'tutorial.finish': 'Finish Guide',
  'tutorial.step1Title': 'Cliff Driving & Passing Bays',
  'tutorial.step1Lead': 'Mountain shelves run 4.2 to 6.0 m wide with zero outer guardrails.',
  'tutorial.step1Point1': 'Hug the rock wall on blind hairpins and watch your Cliff Edge distance readout.',
  'tutorial.step1Point2': 'Tap the air horn before blind bends so oncoming traffic yields early.',
  'tutorial.step1Point3': 'Pull into wall-side passing bays when meeting heavy convoys on single-lane ledges.',
  'tutorial.step2Title': 'Heavy Drivetrain & Mountain Brakes',
  'tutorial.step2Lead': 'Master torque gearing and pneumatic braking before steep descents.',
  'tutorial.step2Point1': 'Engage 4L low range on climbs above 10% grade and DIFF lock across deep mud or scree.',
  'tutorial.step2Point2': 'Activate AWD on loose gravel or wet shale when rear axles slip.',
  'tutorial.step2Point3': 'Use the Exhaust Retarder downhill to preserve brake temperature and air tank PSI.',
  'tutorial.step3Title': 'Bus Passenger & Cargo Contracts',
  'tutorial.step3Lead': 'Complete scheduled runs cleanly to unlock credits and upgrades.',
  'tutorial.step3Point1': 'For bus contracts, come to a full stop (0 km/h) before opening passenger doors at stops.',
  'tutorial.step3Point2': 'Smooth steering and gentle braking keep cargo intact and boost your S/A/B/C rating.',
  'tutorial.step3Point3': 'Visit the Garage between runs to refuel, repair wear, and fit mountain drivetrain upgrades.',
  'tutorial.step4Title': 'Live Controls & Mobile Multi-Touch',
  'tutorial.step4Lead': 'Bindings below reflect your live keymap from Settings.',
  'tutorial.liveKeymap': 'Current Keyboard Bindings',
  'tutorial.mobileNote': 'Multi-touch supports simultaneous steering wheel drag and brake/gas pedals. Customize positions anytime in Touch Layout Editor.',
} as const;

export type TranslationKey = keyof typeof EN_TRANSLATIONS;


export const TRANSLATIONS: Readonly<Record<AppLanguage, Readonly<Record<TranslationKey, string>>>> = {
  en: EN_TRANSLATIONS,
};

export function isAppLanguage(value: unknown): value is AppLanguage {
  return value === 'en';
}

export function getAllTranslationKeys(): readonly TranslationKey[] {
  return Object.keys(EN_TRANSLATIONS) as TranslationKey[];
}

export function loadLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isAppLanguage(raw)) return raw;
  } catch {
    /* ignore private-mode storage errors */
  }
  return 'en';
}

export function saveLanguage(lang: AppLanguage): void {
  const safeLang: AppLanguage = isAppLanguage(lang) ? lang : 'en';
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, safeLang);
  } catch {
    /* ignore private-mode storage errors */
  }
  window.dispatchEvent(
    new CustomEvent<{ language: AppLanguage }>(LANGUAGE_CHANGED_EVENT, {
      detail: { language: safeLang },
    }),
  );
}

export function t(
  key: TranslationKey,
  lang?: AppLanguage,
  params?: Record<string, string | number>,
): string {
  const activeLang: AppLanguage = lang && isAppLanguage(lang) ? lang : loadLanguage();
  let text = TRANSLATIONS[activeLang][key] ?? TRANSLATIONS.en[key] ?? key;
  if (params) {
    for (const [paramKey, paramValue] of Object.entries(params)) {
      text = text.replaceAll(`{${paramKey}}`, String(paramValue));
    }
  }
  return text;
}

export function useAppLanguage(controlled?: AppLanguage): [AppLanguage, (lang: AppLanguage) => void] {
  const [lang, setLangState] = useState<AppLanguage>(() => controlled ?? loadLanguage());

  useEffect(() => {
    if (controlled && isAppLanguage(controlled)) {
      setLangState(controlled);
    }
  }, [controlled]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onChanged = () => {
      if (!controlled) {
        setLangState(loadLanguage());
      }
    };
    window.addEventListener(LANGUAGE_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(LANGUAGE_CHANGED_EVENT, onChanged);
  }, [controlled]);

  const setLanguage = (next: AppLanguage) => {
    saveLanguage(next);
    setLangState(next);
  };

  return [controlled ?? lang, setLanguage];
}
