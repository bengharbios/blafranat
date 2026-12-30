import { CarConfig } from '../types/game';

/**
 * Extensible Car Registry.
 * Add new vehicles here — either procedural 3D (using bodyStyle) or external GLB (using modelUrl).
 */
export const CAR_REGISTRY: CarConfig[] = [
  {
    id: 'golf75r',
    name: {
      ar: 'Golf 7.5 R',
      fr: 'Volkswagen Golf 7.5 R',
      en: 'Volkswagen Golf 7.5 R',
    },
    subtitle: {
      ar: 'أسطورة الصابلات · دفع رباعي',
      fr: 'Légende des Sablettes · 4Motion',
      en: 'Sablettes Legend · 4Motion',
    },
    bodyStyle: 'hatchback',
    price: 0,
    colors: ['#1d4ed8', '#f8fafc', '#111827', '#dc2626', '#e9b44c', '#0f766e'],
    stats: {
      topSpeedKmh: 255,
      acceleration: 1.0,
      handling: 1.0,
      braking: 1.0,
    },
  },
  {
    id: 'clio5rs',
    name: {
      ar: 'Clio 5 RS Line',
      fr: 'Renault Clio 5 RS Line',
      en: 'Renault Clio 5 RS Line',
    },
    subtitle: {
      ar: 'خفيفة وسريعة في التخياط',
      fr: 'Agile et vive dans le trafic',
      en: 'Agile traffic weaver',
    },
    bodyStyle: 'hatchback',
    price: 1500,
    colors: ['#f97316', '#f8fafc', '#1e293b', '#2563eb', '#dc2626'],
    stats: {
      topSpeedKmh: 235,
      acceleration: 0.96,
      handling: 1.15,
      braking: 1.05,
    },
  },
  {
    id: 'leon-cupra',
    name: {
      ar: 'Seat Leon Cupra',
      fr: 'SEAT Leon Cupra',
      en: 'SEAT Leon Cupra',
    },
    subtitle: {
      ar: 'توازن مثالي على الطريق السريع',
      fr: 'Équilibre parfait sur autoroute',
      en: 'Highway balance & punch',
    },
    bodyStyle: 'hatchback',
    price: 3500,
    colors: ['#111827', '#dc2626', '#e2e8f0', '#0284c7', '#ca8a04'],
    stats: {
      topSpeedKmh: 270,
      acceleration: 1.1,
      handling: 1.06,
      braking: 1.08,
    },
  },
  {
    id: 'a45-amg',
    name: {
      ar: 'Mercedes A45 S AMG',
      fr: 'Mercedes-AMG A45 S',
      en: 'Mercedes-AMG A45 S',
    },
    subtitle: {
      ar: 'وحش الكورنيش · تسارع خارق',
      fr: 'Monstre de la Corniche',
      en: 'Corniche beast · Turbocharged',
    },
    bodyStyle: 'coupe',
    price: 7500,
    colors: ['#eab308', '#0f172a', '#f1f5f9', '#b91c1c', '#334155'],
    stats: {
      topSpeedKmh: 295,
      acceleration: 1.25,
      handling: 1.12,
      braking: 1.18,
    },
  },
  {
    id: 'rs3-sedan',
    name: {
      ar: 'Audi RS3 Sedan',
      fr: 'Audi RS3 Berline',
      en: 'Audi RS3 Sedan',
    },
    subtitle: {
      ar: '5 أسطوانات · ملك الطريق الوطني 11',
      fr: '5 cylindres · Roi de la N11',
      en: '5-Cylinder · King of N11',
    },
    bodyStyle: 'sedan',
    price: 12000,
    colors: ['#16a34a', '#1e293b', '#f8fafc', '#dc2626', '#3b82f6'],
    stats: {
      topSpeedKmh: 310,
      acceleration: 1.34,
      handling: 1.14,
      braking: 1.22,
    },
  },
];

export function getCarById(id: string): CarConfig {
  return CAR_REGISTRY.find((c) => c.id === id) ?? CAR_REGISTRY[0];
}
