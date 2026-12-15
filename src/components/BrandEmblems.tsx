import { memo } from 'react';
import { BMW_FLEET, getCarBrand, type BmwCarSpec, type BrandId } from '../config/bmwFleet';

export type ShowroomBrandKey =
  | 'bmw'
  | 'mercedes'
  | 'audi'
  | 'porsche'
  | 'jdm'
  | 'renault'
  | 'vw'
  | 'tofas'
  | 'ferrari'
  | 'lambo'
  | 'bugatti'
  | 'muscle';

export interface BrandCountryTheme {
  countryCode: 'DE' | 'TR' | 'JP' | 'FR' | 'IT' | 'US';
  countryLabel: string;
  /** 3 ordered flag stripe colors for diagonal card ribbons & mini badges */
  stripes: readonly [string, string, string];
  /** Active garage card border color */
  border: string;
  /** Active garage card outer glow */
  glow: string;
  /** Active garage card dark metallic surface gradient */
  cardBg: string;
  /** Diagonal country flag ribbon overlay inside active garage card */
  ribbonBg: string;
  /** Active [SEÇİLEN] tag color (high contrast on dark surface) */
  tagColor: string;
  /** Car silhouette studio floor reflection glow */
  floorGlow: string;
}

const GERMANY_THEME: BrandCountryTheme = {
  countryCode: 'DE',
  countryLabel: 'ALMANYA',
  stripes: ['#1b1f26', '#dd0000', '#ffce00'],
  border: '#ffce00',
  glow: '0 0 0 1px rgba(221, 0, 0, 0.55), 0 0 22px rgba(255, 206, 0, 0.28)',
  cardBg:
    'linear-gradient(135deg, rgba(16, 18, 22, 0.96) 0%, rgba(44, 14, 18, 0.9) 56%, rgba(88, 66, 12, 0.68) 100%)',
  ribbonBg:
    'linear-gradient(118deg, transparent 54%, rgba(10, 12, 16, 0.88) 54% 65%, rgba(221, 0, 0, 0.44) 65% 76%, rgba(255, 206, 0, 0.46) 76% 87%, transparent 87%)',
  tagColor: '#ffd43b',
  floorGlow: 'rgba(255, 206, 0, 0.34)',
};

const TURKEY_THEME: BrandCountryTheme = {
  countryCode: 'TR',
  countryLabel: 'TÜRKİYE',
  stripes: ['#e30a17', '#ffffff', '#e30a17'],
  border: '#ff4d58',
  glow: '0 0 0 1px rgba(255, 255, 255, 0.42), 0 0 24px rgba(227, 10, 23, 0.42)',
  cardBg:
    'linear-gradient(135deg, rgba(96, 12, 20, 0.94) 0%, rgba(48, 12, 18, 0.94) 58%, rgba(128, 16, 26, 0.78) 100%)',
  ribbonBg:
    'linear-gradient(118deg, transparent 54%, rgba(227, 10, 23, 0.46) 54% 65%, rgba(255, 255, 255, 0.42) 65% 76%, rgba(227, 10, 23, 0.46) 76% 87%, transparent 87%)',
  tagColor: '#ff7a82',
  floorGlow: 'rgba(227, 10, 23, 0.42)',
};

const JAPAN_THEME: BrandCountryTheme = {
  countryCode: 'JP',
  countryLabel: 'JAPONYA',
  stripes: ['#f8fafc', '#bc002d', '#f8fafc'],
  border: '#f43f5e',
  glow: '0 0 0 1px rgba(248, 250, 252, 0.48), 0 0 22px rgba(188, 0, 45, 0.36)',
  cardBg:
    'linear-gradient(135deg, rgba(36, 40, 48, 0.94) 0%, rgba(26, 22, 30, 0.95) 55%, rgba(112, 14, 34, 0.72) 100%)',
  ribbonBg:
    'linear-gradient(118deg, transparent 54%, rgba(248, 250, 252, 0.34) 54% 65%, rgba(188, 0, 45, 0.54) 65% 76%, rgba(248, 250, 252, 0.34) 76% 87%, transparent 87%)',
  tagColor: '#fda4af',
  floorGlow: 'rgba(244, 63, 94, 0.36)',
};

const FRANCE_THEME: BrandCountryTheme = {
  countryCode: 'FR',
  countryLabel: 'FRANSA',
  stripes: ['#0055a4', '#ffffff', '#ef4135'],
  border: '#60a5fa',
  glow: '0 0 0 1px rgba(239, 65, 53, 0.48), 0 0 22px rgba(0, 85, 164, 0.4)',
  cardBg:
    'linear-gradient(135deg, rgba(14, 38, 84, 0.94) 0%, rgba(20, 26, 40, 0.95) 55%, rgba(110, 24, 28, 0.72) 100%)',
  ribbonBg:
    'linear-gradient(118deg, transparent 54%, rgba(0, 85, 164, 0.48) 54% 65%, rgba(255, 255, 255, 0.38) 65% 76%, rgba(239, 65, 53, 0.46) 76% 87%, transparent 87%)',
  tagColor: '#93c5fd',
  floorGlow: 'rgba(96, 165, 250, 0.36)',
};

const ITALY_THEME: BrandCountryTheme = {
  countryCode: 'IT',
  countryLabel: 'İTALYA',
  stripes: ['#009246', '#ffffff', '#ce2b37'],
  border: '#34d399',
  glow: '0 0 0 1px rgba(206, 43, 55, 0.5), 0 0 22px rgba(0, 146, 70, 0.36)',
  cardBg:
    'linear-gradient(135deg, rgba(10, 56, 36, 0.94) 0%, rgba(18, 24, 30, 0.95) 55%, rgba(104, 20, 28, 0.72) 100%)',
  ribbonBg:
    'linear-gradient(118deg, transparent 54%, rgba(0, 146, 70, 0.46) 54% 65%, rgba(255, 255, 255, 0.38) 65% 76%, rgba(206, 43, 55, 0.46) 76% 87%, transparent 87%)',
  tagColor: '#6ee7b7',
  floorGlow: 'rgba(52, 211, 153, 0.35)',
};

const USA_THEME: BrandCountryTheme = {
  countryCode: 'US',
  countryLabel: 'ABD',
  stripes: ['#1d4ed8', '#ffffff', '#dc2626'],
  border: '#60a5fa',
  glow: '0 0 0 1px rgba(220, 38, 38, 0.52), 0 0 22px rgba(29, 78, 216, 0.38)',
  cardBg:
    'linear-gradient(135deg, rgba(20, 34, 78, 0.94) 0%, rgba(22, 24, 36, 0.95) 55%, rgba(112, 20, 28, 0.76) 100%)',
  ribbonBg:
    'linear-gradient(118deg, transparent 54%, rgba(29, 78, 216, 0.48) 54% 65%, rgba(255, 255, 255, 0.36) 65% 76%, rgba(220, 38, 38, 0.48) 76% 87%, transparent 87%)',
  tagColor: '#93c5fd',
  floorGlow: 'rgba(96, 165, 250, 0.36)',
};

export const BRAND_COUNTRY_THEMES: Record<ShowroomBrandKey, BrandCountryTheme> = {
  bmw: GERMANY_THEME,
  mercedes: GERMANY_THEME,
  audi: GERMANY_THEME,
  porsche: GERMANY_THEME,
  vw: GERMANY_THEME,
  tofas: TURKEY_THEME,
  jdm: JAPAN_THEME,
  renault: FRANCE_THEME,
  bugatti: FRANCE_THEME,
  ferrari: ITALY_THEME,
  lambo: ITALY_THEME,
  muscle: USA_THEME,
};

export function getBrandCountryTheme(brand: ShowroomBrandKey): BrandCountryTheme {
  return BRAND_COUNTRY_THEMES[brand] ?? GERMANY_THEME;
}

export interface ShowroomBrandGroup {
  id: ShowroomBrandKey;
  label: string;
  division: string;
  country: BrandCountryTheme;
  cars: BmwCarSpec[];
}

const BRAND_ORDER: Array<{ id: ShowroomBrandKey; label: string; division: string }> = [
  { id: 'bmw', label: 'BMW', division: 'M DIVISION' },
  { id: 'mercedes', label: 'MERCEDES-BENZ', division: 'AMG AFFALTERBACH' },
  { id: 'porsche', label: 'PORSCHE', division: 'WEISSACH GT' },
  { id: 'audi', label: 'AUDI', division: 'AUDI SPORT' },
  { id: 'jdm', label: 'JDM', division: 'JAPAN LEGENDS' },
  { id: 'renault', label: 'RENAULT', division: 'RENAULT SPORT' },
  { id: 'vw', label: 'VOLKSWAGEN', division: 'TDI & GTI' },
  { id: 'tofas', label: 'TOFAŞ', division: 'TR EFSANE' },
  { id: 'ferrari', label: 'FERRARI', division: 'MARANELLO' },
  { id: 'lambo', label: 'LAMBORGHINI', division: 'SANT’AGATA' },
  { id: 'bugatti', label: 'BUGATTI', division: 'MOLSHEIM' },
  { id: 'muscle', label: 'FORD', division: 'SHELBY PERFORMANCE' },
];

export function getShowroomBrandKey(car: BmwCarSpec): ShowroomBrandKey {
  const brand: BrandId = getCarBrand(car);
  return brand;
}

export const SHOWROOM_BRAND_GROUPS: ShowroomBrandGroup[] = BRAND_ORDER.map((meta) => ({
  ...meta,
  country: getBrandCountryTheme(meta.id),
  cars: BMW_FLEET.filter((car) => getShowroomBrandKey(car) === meta.id),
})).filter((g) => g.cars.length > 0);

/** Crisp vector brand emblems for top header & MARKALAR brand strip */
export const BrandEmblemSvg = memo(function BrandEmblemSvg({
  brand,
  size = 30,
}: {
  brand: ShowroomBrandKey;
  size?: number;
}) {
  switch (brand) {
    case 'bmw':
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <circle cx="20" cy="20" r="18.5" fill="#0b0e14" stroke="#dce4f0" strokeWidth="1.8" />
          <circle cx="20" cy="20" r="12.2" fill="#ffffff" stroke="#8a96ab" strokeWidth="1" />
          <path d="M20 7.8 A12.2 12.2 0 0 0 7.8 20 L20 20 Z" fill="#1c88e5" />
          <path d="M20 32.2 A12.2 12.2 0 0 0 32.2 20 L20 20 Z" fill="#1c88e5" />
          <line x1="20" y1="7.8" x2="20" y2="32.2" stroke="#0b0e14" strokeWidth="0.9" />
          <line x1="7.8" y1="20" x2="32.2" y2="20" stroke="#0b0e14" strokeWidth="0.9" />
        </svg>
      );
    case 'mercedes':
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <circle cx="20" cy="20" r="17.5" stroke="#d5dde8" strokeWidth="2" />
          <path
            d="M20 3.5 L22.2 18.6 L34.4 28.2 L20 22.6 L5.6 28.2 L17.8 18.6 Z"
            fill="#e2e8f0"
          />
        </svg>
      );
    case 'audi':
      return (
        <svg width={size * 1.35} height={size} viewBox="0 0 56 32" fill="none" aria-hidden="true">
          <circle cx="11" cy="16" r="8.2" stroke="#e2e8f0" strokeWidth="2.2" />
          <circle cx="22.3" cy="16" r="8.2" stroke="#e2e8f0" strokeWidth="2.2" />
          <circle cx="33.7" cy="16" r="8.2" stroke="#e2e8f0" strokeWidth="2.2" />
          <circle cx="45" cy="16" r="8.2" stroke="#e2e8f0" strokeWidth="2.2" />
        </svg>
      );
    case 'porsche':
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <path
            d="M8 6 H32 V21 C32 29.5 26 34.5 20 36.5 C14 34.5 8 29.5 8 21 Z"
            fill="#d4a039"
            stroke="#f5e3b0"
            strokeWidth="1.5"
          />
          <rect x="9.5" y="13.5" width="10" height="8" fill="#c92a2a" />
          <rect x="20.5" y="22" width="10" height="7" fill="#c92a2a" />
          <rect x="20.5" y="13.5" width="10" height="8" fill="#141821" />
          <rect x="9.5" y="22" width="10" height="7" fill="#141821" />
          <rect x="9.5" y="7.8" width="21" height="4.5" fill="#141821" />
          <path d="M16 17 L24 17 L20 26 Z" fill="#f5e3b0" />
        </svg>
      );
    case 'jdm':
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <rect x="4" y="8" width="32" height="24" rx="4" fill="#121620" stroke="#e2e8f0" strokeWidth="1.6" />
          <circle cx="20" cy="20" r="6.8" fill="#e63946" />
          <text
            x="20"
            y="22.8"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="7.5"
            fontWeight="700"
            fontFamily="var(--font-display)"
          >
            JDM
          </text>
        </svg>
      );
    case 'renault':
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <path d="M20 4 L31 20 L20 36 L9 20 Z" stroke="#e8eef7" strokeWidth="2.4" fill="none" />
          <path d="M20 10.5 L26 20 L20 29.5 L14 20 Z" stroke="#e8a849" strokeWidth="1.8" fill="none" />
        </svg>
      );
    case 'vw':
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <circle cx="20" cy="20" r="17" stroke="#dbe5f2" strokeWidth="2.1" />
          <path d="M11 10 L17 25 L20 18 L23 25 L29 10" stroke="#dbe5f2" strokeWidth="2.3" strokeLinejoin="round" />
          <path d="M13.5 18 L20 31 L26.5 18" stroke="#dbe5f2" strokeWidth="2.1" strokeLinejoin="round" />
        </svg>
      );
    case 'tofas':
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <rect x="5" y="7" width="30" height="26" rx="5" fill="#991b1b" stroke="#f5d0d0" strokeWidth="1.6" />
          <path d="M12 14 H28 M20 14 V28" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );
    case 'ferrari':
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <path
            d="M9 6 H31 V22 C31 29.5 25.5 34.5 20 36.5 C14.5 34.5 9 29.5 9 22 Z"
            fill="#facc15"
            stroke="#fef08a"
            strokeWidth="1.4"
          />
          <rect x="9.8" y="6.8" width="20.4" height="3.2" fill="#16a34a" />
          <rect x="9.8" y="10" width="20.4" height="2.4" fill="#ffffff" />
          <rect x="9.8" y="12.4" width="20.4" height="2.6" fill="#dc2626" />
          <path d="M18 29 L19.5 22 L16 19.5 L22 17 L24 21 L22 25 L24 30 Z" fill="#111318" />
        </svg>
      );
    case 'lambo':
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <path
            d="M9 6 H31 V22 C31 29.5 25.5 34.5 20 36.5 C14.5 34.5 9 29.5 9 22 Z"
            fill="#111318"
            stroke="#eab308"
            strokeWidth="1.8"
          />
          <path d="M13 24 L19 18 L26 20 L27 26 L21 25 L16 28 Z" fill="#eab308" />
          <path d="M17 18 L14 14 M20 17 L18 13" stroke="#eab308" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'bugatti':
      return (
        <svg width={size * 1.25} height={size} viewBox="0 0 48 32" fill="none" aria-hidden="true">
          <ellipse cx="24" cy="16" rx="21" ry="12.5" fill="#dc2626" stroke="#f8fafc" strokeWidth="2" />
          <text
            x="24"
            y="20.5"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="11"
            fontWeight="700"
            fontFamily="var(--font-display)"
            letterSpacing="0.06em"
          >
            EB
          </text>
        </svg>
      );
    case 'muscle':
      return (
        <svg width={size * 1.3} height={size} viewBox="0 0 52 32" fill="none" aria-hidden="true">
          <ellipse cx="26" cy="16" rx="23" ry="12" fill="#1d4ed8" stroke="#e2e8f0" strokeWidth="1.8" />
          <text
            x="26"
            y="20"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="11"
            fontWeight="700"
            fontStyle="italic"
            fontFamily="var(--font-display)"
          >
            FORD
          </text>
        </svg>
      );
  }
});

/** Sleek stylized vector car silhouette for horizontal Garage Carousel cards */
export const CarSilhouetteSvg = memo(function CarSilhouetteSvg({
  car,
  paintHex,
  active,
  floorGlow = 'rgba(255, 206, 0, 0.34)',
}: {
  car: BmwCarSpec;
  paintHex: string;
  active: boolean;
  floorGlow?: string;
}) {
  const isHatch = car.id === 'clio-13tce' || car.id === 'vw-golf7' || car.id === 'civic-fl5';
  const isVan = car.id === 'vw-t5';
  const isSuper = car.seriesGroup === 'super_hyper' && car.id !== 'mustang-gt500';
  const isWagon = car.seriesGroup === 'audi_rs6';
  const isCoupe = car.bodyStyle === 'coupe' || car.seriesGroup === 'porsche_911';

  const bodyPath = isVan
    ? 'M18 46 L20 21 C21 17 25 15 31 15 L92 15 C98 15 103 19 108 28 L120 32 C124 34 125 38 125 46 Z'
    : isSuper
      ? 'M14 46 L18 33 L38 29 L58 19 C67 16 80 17 91 25 L118 32 C124 34 126 39 125 46 Z'
      : isHatch
        ? 'M19 46 L23 23 C26 18 33 17 44 17 L76 17 C86 17 94 23 101 29 L118 33 C123 35 125 40 124 46 Z'
        : isWagon
          ? 'M16 46 L20 22 C23 18 30 17 42 17 L82 17 C91 17 98 23 104 29 L121 33 C125 35 126 40 125 46 Z'
          : isCoupe
            ? 'M15 46 L19 33 L35 28 L55 18 C67 16 81 17 93 26 L118 32 C124 34 126 40 125 46 Z'
            : 'M15 46 L18 32 L33 29 L48 18 C60 16 78 16 90 25 L118 32 C124 34 126 40 125 46 Z';

  const cabinPath = isVan
    ? 'M25 28 L26 19 L91 19 L101 28 Z'
    : isSuper
      ? 'M47 29 L61 21 L86 22 L95 29 Z'
      : isHatch
        ? 'M29 28 L33 20 L75 20 L92 28 Z'
        : isWagon
          ? 'M26 28 L30 20 L80 20 L96 28 Z'
          : 'M40 28 L53 20 L82 20 L95 28 Z';

  return (
    <svg viewBox="0 0 140 58" className="carousel-car-svg" aria-hidden="true">
      <defs>
        <linearGradient id={`body-${car.id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={paintHex} stopOpacity="1" />
          <stop offset="55%" stopColor={paintHex} stopOpacity="0.88" />
          <stop offset="100%" stopColor="#0e131d" stopOpacity="0.96" />
        </linearGradient>
        <linearGradient id={`glass-${car.id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8fb4d8" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#0c1320" stopOpacity="0.9" />
        </linearGradient>
      </defs>

      {/* Studio floor reflection line */}
      <ellipse
        cx="70"
        cy="50"
        rx="54"
        ry="3.5"
        fill={active ? floorGlow : 'rgba(0, 0, 0, 0.52)'}
      />

      {/* Body shell */}
      <path
        d={bodyPath}
        fill={`url(#body-${car.id})`}
        stroke={active ? 'rgba(255,255,255,0.62)' : 'rgba(255,255,255,0.28)'}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Cabin greenhouse */}
      <path
        d={cabinPath}
        fill={`url(#glass-${car.id})`}
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="0.9"
      />

      {/* Headlight DRL & Rear LED Tail signature */}
      <path d="M116 35 L123 36.5" stroke="#e0f2fe" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M17 34.5 L23 35.5" stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" />

      {/* Wheels & Alloy Rims */}
      <g>
        <circle cx="38" cy="46" r="8.2" fill="#0d1016" stroke="#2c3445" strokeWidth="1.6" />
        <circle cx="38" cy="46" r="4.6" fill="none" stroke="#b8c4d9" strokeWidth="1.5" />
        <circle cx="38" cy="46" r="1.4" fill="#e8a849" />
      </g>
      <g>
        <circle cx="102" cy="46" r="8.2" fill="#0d1016" stroke="#2c3445" strokeWidth="1.6" />
        <circle cx="102" cy="46" r="4.6" fill="none" stroke="#b8c4d9" strokeWidth="1.5" />
        <circle cx="102" cy="46" r="1.4" fill="#e8a849" />
      </g>
    </svg>
  );
});
