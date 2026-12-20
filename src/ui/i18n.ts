import { useEffect, useState } from 'react';

export type AppLanguage = 'en' | 'hi';

export const LANGUAGE_STORAGE_KEY = 'dr-language-v1';
export const LANGUAGE_CHANGED_EVENT = 'dr-language-changed';

export interface LanguageOption {
  id: AppLanguage;
  label: string;
  nativeLabel: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { id: 'en', label: 'English', nativeLabel: 'English' },
  { id: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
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

const HI_TRANSLATIONS: Record<TranslationKey, string> = {
  // Core menu actions
  'menu.continue': 'यात्रा जारी रखें',
  'menu.drive': 'ड्राइव',
  'menu.contracts': 'अनुबंध',
  'menu.garage': 'गैराज',
  'menu.settings': 'सेटिंग्स',
  'menu.worldMap': 'मार्ग मानचित्र',
  'menu.tutorial': 'पहाड़ी गाइड',
  'menu.touchLayout': 'टच लेआउट',
  'menu.language': 'भाषा',
  'menu.resume': 'फिर शुरू करें',
  'menu.mainMenu': 'मुख्य मेनू',
  'menu.close': 'बंद करें',
  'menu.cancel': 'रद्द करें',
  'menu.apply': 'लागू करें',
  'menu.reset': 'रीसेट',
  'menu.confirm': 'पुष्टि करें',

  // HUD telemetry labels
  'hud.speed': 'गति',
  'hud.rpm': 'आरपीएम',
  'hud.gear': 'गियर',
  'hud.fuel': 'ईंधन',
  'hud.airPressure': 'एयर पीएसआई',
  'hud.brakeHeat': 'ब्रेक ताप',
  'hud.altitude': 'ऊंचाई',
  'hud.grade': 'ढलान',
  'hud.cliffDist': 'खाई दूरी',
  'hud.nextStop': 'अगला पड़ाव',
  'hud.lowRange': '4L लो',
  'hud.diffLock': 'डिफ लॉक',
  'hud.awd': 'AWD',
  'hud.retarder': 'रिटार्डर',
  'hud.parkBrake': 'पार्क ब्रेक',
  'hud.lights': 'लाइट्स',
  'hud.wipers': 'वाइपर',
  'hud.doors': 'दरवाज़े',
  'hud.horn': 'हॉर्न',
  'hud.hazards': 'हैज़र्ड',
  'hud.camera': 'कैमरा',
  'hud.openMap': 'नक्शा',

  // Critical warnings
  'warn.cliffDanger': 'खाई करीब है — पहाड़ी दीवार की ओर रहें',
  'warn.lowAir': 'एयर प्रेशर कम है — ब्रेक से पहले दबाव बनने दें',
  'warn.brakeFade': 'ब्रेक गर्म हो रहे हैं — रिटार्डर चालू करें',
  'warn.handbrakeOn': 'पार्किंग ब्रेक लगा है — चलने के लिए हटाएँ',
  'warn.doorsOpen': 'दरवाज़े खुले हैं — चलने से पहले बंद करें',
  'warn.neutralGear': 'न्यूट्रल में है — गियर लगाएँ',
  'warn.fuelEmpty': 'ईंधन समाप्त — गैराज में ईंधन भरें',
  'warn.rockfallBlocked': 'आगे मार्ग बंद — भूस्खलन खतरा',
  'warn.steepGrade': 'तीखी चढ़ाई — 4L लो रेंज लगाएँ',

  // World Map modal
  'map.title': 'अभियान मार्ग मानचित्र',
  'map.subtitle': 'वास्तविक मार्ग ज्यामिति, ऊंचाई प्रोफ़ाइल और लाइव स्थिति',
  'map.closeMap': 'मानचित्र बंद करें',
  'map.zoomIn': 'ज़ूम इन',
  'map.zoomOut': 'ज़ूम आउट',
  'map.recenter': 'केंद्रित करें',
  'map.clearWaypoint': 'वेपॉइंट हटाएँ',
  'map.customWaypoint': 'कस्टम वेपॉइंट',
  'map.clickHint': 'वेपॉइंट हेतु क्लिक करें · खिसकाने हेतु ड्रैग या तीर कुंजी',
  'map.legendTitle': 'मानचित्र संकेत',
  'map.legendMain': 'मुख्य मार्ग',
  'map.legendAlt': 'वैकल्पिक रिज',
  'map.legendClosed': 'बंद · भूस्खलन',
  'map.legendBay': 'पासिंग बे',
  'map.legendNextStop': 'अगला पड़ाव',
  'map.legendWaypoint': 'वेपॉइंट',
  'map.legendPlayer': 'आपका वाहन',
  'map.elevationProfile': 'ऊंचाई प्रोफ़ाइल',
  'map.totalLength': 'मार्ग लंबाई',
  'map.elevationSpan': 'ऊंचाई अंतर',
  'map.waypointDist': 'वेपॉइंट दूरी',
  'map.statusClear': 'सभी मार्ग खंड खुले हैं',
  'map.statusClosedCount': '{count} मार्ग खंड बंद (भूस्खलन)',
  'map.closedBadge': 'बंद',

  // Touch Layout Editor modal
  'touch.title': 'टच लेआउट संपादक',
  'touch.subtitle': 'दिशा के अनुसार सुरक्षित स्थान, आकार और पारदर्शिता सेट करें',
  'touch.landscape': 'लैंडस्केप',
  'touch.portrait': 'पोर्ट्रेट',
  'touch.presets': 'प्रीसेट',
  'touch.presetStandard': 'मानक',
  'touch.presetLeftHanded': 'बायाँ हाथ',
  'touch.presetLargeAccessible': 'बड़ा सुलभ',
  'touch.presetCompact': 'कॉम्पैक्ट',
  'touch.groupWheel': 'स्टीयरिंग व्हील',
  'touch.groupPedals': 'गैस व ब्रेक पेडल',
  'touch.groupGears': 'गियर व पार्क ब्रेक',
  'touch.groupVehDrawer': 'वाहन पैनल व हॉर्न',
  'touch.groupCluster': 'गति / गियर मीटर',
  'touch.selectedControl': 'चयनित नियंत्रण',
  'touch.size': 'आकार',
  'touch.opacity': 'पारदर्शिता',
  'touch.position': 'स्थान',
  'touch.snapGrid': '8px ग्रिड स्नैप',
  'touch.nudge': 'हल्का खिसकाएँ',
  'touch.undo': 'पूर्ववत',
  'touch.redo': 'पुनः करें',
  'touch.resetSelected': 'चयन रीसेट',
  'touch.resetAll': 'सभी रीसेट',
  'touch.apply': 'लेआउट लागू करें',
  'touch.cancel': 'रद्द करें',
  'touch.overlapWarning': 'नियंत्रण ओवरलैप मिला: {pairs}',
  'touch.safeAreaNotice': 'स्क्रीन सुरक्षित क्षेत्र में समायोजित',
  'touch.noOverlaps': 'कोई ओवरलैप नहीं है',

  // Tutorial / Survival Guide modal
  'tutorial.title': 'पहाड़ी ड्राइविंग गाइड',
  'tutorial.subtitle': 'हिमालयी भारी वाहन संचालन निर्देश',
  'tutorial.stepCounter': 'चरण {current} / {total}',
  'tutorial.prev': 'पिछला',
  'tutorial.next': 'अगला',
  'tutorial.finish': 'गाइड समाप्त करें',
  'tutorial.step1Title': 'खाई मार्ग और पासिंग बे',
  'tutorial.step1Lead': 'पहाड़ी सड़कें 4.2 से 6.0 मीटर चौड़ी हैं और बाहर कोई रेलिंग नहीं है।',
  'tutorial.step1Point1': 'अंधे मोड़ों पर पहाड़ी दीवार के करीब चलें और खाई दूरी मीटर पर नज़र रखें।',
  'tutorial.step1Point2': 'तीखे मोड़ से पहले एयर हॉर्न बजाएँ ताकि सामने वाला वाहन समय पर रुक सके।',
  'tutorial.step1Point3': 'सामने से बड़े ट्रक आने पर दीवार की ओर बने पासिंग बे में रुककर रास्ता दें।',
  'tutorial.step2Title': 'हेवी ड्राइवट्रेन और पहाड़ी ब्रेक',
  'tutorial.step2Lead': 'तीखी ढलान से पहले लो-रेंज गियर और एयर ब्रेक समझ लें।',
  'tutorial.step2Point1': '10% से अधिक चढ़ाई पर 4L लो रेंज और कीचड़ या बजरी में DIFF लॉक लगाएँ।',
  'tutorial.step2Point2': 'पिछले पहिए फिसलने पर गीले या ढीले मार्ग पर AWD चालू करें।',
  'tutorial.step2Point3': 'उतराई में ब्रेक गर्म होने से बचाने और एयर PSI बनाए रखने हेतु रिटार्डर चलाएँ।',
  'tutorial.step3Title': 'बस यात्री और माल अनुबंध',
  'tutorial.step3Lead': 'क्रेडिट और अपग्रेड पाने के लिए अनुबंध सुरक्षित पूरा करें।',
  'tutorial.step3Point1': 'बस मार्गों में पड़ाव पर दरवाज़े खोलने से पहले वाहन को पूर्णतः (0 km/h) रोकें।',
  'tutorial.step3Point2': 'संतुलित स्टीयरिंग और कोमल ब्रेकिंग से माल सुरक्षित रहता है व S/A रेटिंग मिलती है।',
  'tutorial.step3Point3': 'यात्राओं के बीच गैराज में ईंधन भरवाएँ, मरम्मत कराएँ और अपग्रेड लगाएँ।',
  'tutorial.step4Title': 'लाइव नियंत्रण और मोबाइल मल्टी-टच',
  'tutorial.step4Lead': 'नीचे दी गई कुंजियाँ आपकी वर्तमान सेटिंग्स से लाइव ली गई हैं।',
  'tutorial.liveKeymap': 'वर्तमान कीबोर्ड नियंत्रण',
  'tutorial.mobileNote': 'मल्टी-टच एक साथ स्टीयरिंग और ब्रेक/गैस पेडल संभालता है। टच लेआउट संपादक से बटन स्थान कभी भी बदलें।',
};

export const TRANSLATIONS: Readonly<Record<AppLanguage, Readonly<Record<TranslationKey, string>>>> = {
  en: EN_TRANSLATIONS,
  hi: HI_TRANSLATIONS,
};

export function isAppLanguage(value: unknown): value is AppLanguage {
  return value === 'en' || value === 'hi';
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
