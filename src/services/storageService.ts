import { GameSettings, PlayerProgress, RouteConfig } from '../types/game';
import { BUILTIN_ROUTES } from '../registries/wilayas';

const PROGRESS_KEY = 'tekhyat.n11.progress.v1';
const SETTINGS_KEY = 'tekhyat.n11.settings.v1';

const DEFAULT_SETTINGS: GameSettings = {
  language: 'ar',
  steeringMode: 'wheel',
  keyboardLayout: 'azerty',
  soundEnabled: true,
  radioEnabled: false,
  quality: 'high',
  sunProgress: 0.35, // bright Mediterranean afternoon
  googleMapsApiKey: '',
};

const DEFAULT_PROGRESS: PlayerProgress = {
  purseDA: 1000,
  bestScore: 0,
  bestDistanceKm: 0,
  unlockedCarIds: ['golf75r'],
  selectedCarId: 'golf75r',
  selectedColorIndex: 0,
  selectedRouteId: BUILTIN_ROUTES[0].id,
  customRoutes: [],
};

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export function loadProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PROGRESS,
      ...parsed,
      unlockedCarIds: Array.isArray(parsed.unlockedCarIds) && parsed.unlockedCarIds.length > 0
        ? parsed.unlockedCarIds
        : ['golf75r'],
      customRoutes: Array.isArray(parsed.customRoutes) ? parsed.customRoutes : [],
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(progress: PlayerProgress): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage quota errors
  }
}

export function getAllRoutes(progress: PlayerProgress): RouteConfig[] {
  return [...BUILTIN_ROUTES, ...progress.customRoutes];
}

export function getRouteById(progress: PlayerProgress, id: string): RouteConfig {
  return getAllRoutes(progress).find((r) => r.id === id) ?? BUILTIN_ROUTES[0];
}
