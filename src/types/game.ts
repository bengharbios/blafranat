export type Language = 'ar' | 'fr' | 'en';
export type SteeringMode = 'wheel' | 'arrows';
export type KeyboardLayout = 'azerty' | 'qwerty';
export type CameraMode = 'chase' | 'hood' | 'far';
export type BiomeId =
  | 'coastal-algiers'
  | 'corniche-cliffs'
  | 'port-oran'
  | 'mountain-gorges'
  | 'sahara-highway'
  | 'urban-boulevard';

export interface LocalizedText {
  ar: string;
  fr: string;
  en: string;
}

export interface CarStats {
  topSpeedKmh: number;
  acceleration: number; // m/s^2 factor
  handling: number;     // lateral responsiveness
  braking: number;      // deceleration factor
}

export interface CarConfig {
  id: string;
  name: LocalizedText;
  subtitle: LocalizedText;
  bodyStyle: 'hatchback' | 'sedan' | 'coupe' | 'suv';
  price: number; // 0 = unlocked by default
  colors: string[];
  stats: CarStats;
  /** Optional external .glb URL for custom 3D models */
  modelUrl?: string;
}

export interface WilayaConfig {
  code: string; // e.g. '16', '31', '09'
  name: LocalizedText;
  center: { lat: number; lng: number };
  defaultBiome: BiomeId;
}

export interface RoutePoint {
  x: number; // meters relative to start
  z: number; // meters forward/north-south
  elevation?: number;
  lat?: number;
  lng?: number;
}

export interface RouteConfig {
  id: string;
  wilayaCode: string;
  name: LocalizedText;
  subtitle: LocalizedText;
  biome: BiomeId;
  lanes: number; // e.g. 3 or 4
  laneWidth: number; // meters (default 3.8)
  speedLimitKmh: number;
  trafficDensity: number; // 0.3 to 1.0
  hasWeddingConvoys: boolean;
  hasRoadblocks: boolean;
  /** Curvature profile if procedural, or real-world sampled points if from Google Maps */
  source: 'builtin' | 'google-maps' | 'polyline';
  waypoints?: RoutePoint[];
  originLatLng?: { lat: number; lng: number };
  destLatLng?: { lat: number; lng: number };
  distanceKm?: number;
}

export interface BiomeConfig {
  id: BiomeId;
  name: LocalizedText;
  roadColor: number;
  shoulderColor: number;
  groundColor: number;
  waterColor?: number;
  hasWater: boolean;
  waterSide: 'left' | 'right' | 'both' | 'none';
  propType: 'palms-city' | 'cliffs-palms' | 'port-cranes' | 'mountains-pine' | 'desert-dunes' | 'urban-towers';
  fogDensity: number;
}

export interface GameSettings {
  language: Language;
  steeringMode: SteeringMode;
  keyboardLayout: KeyboardLayout;
  soundEnabled: boolean;
  radioEnabled: boolean;
  quality: 'high' | 'medium';
  sunProgress: number; // 0 (dawn) -> 0.5 (noon) -> 0.78 (sunset) -> 1.0 (night)
  googleMapsApiKey: string;
}

export interface PlayerProgress {
  purseDA: number;
  bestScore: number;
  bestDistanceKm: number;
  unlockedCarIds: string[];
  selectedCarId: string;
  selectedColorIndex: number;
  selectedRouteId: string;
  customRoutes: RouteConfig[];
}

export interface HudSnapshot {
  speedKmh: number;
  score: number;
  combo: number;
  comboTimer: number; // 0..1
  distanceKm: number;
  earnedDA: number;
  nearMissCount: number;
  hazardsOn: boolean;
  highBeamFlash: boolean;
  cameraMode: CameraMode;
  minimapVisible: boolean;
  radioOn: boolean;
  gameOver: boolean;
  crashReason?: string;
}
