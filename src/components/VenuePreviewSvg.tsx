import { memo } from 'react';
import type { VenueId } from '../store/useConfiguratorStore';

/**
 * Lightweight procedural SVG landscape previews for Harita & Mod venue cards.
 * Zero external image requests, crisp at any DPR, 60 FPS GPU-friendly.
 */
export const VenuePreviewSvg = memo(function VenuePreviewSvg({ venue }: { venue: VenueId }) {
  return (
    <svg
      viewBox="0 0 240 112"
      preserveAspectRatio="xMidYMid slice"
      className="venue-preview-svg"
      aria-hidden="true"
    >
      {venue === 'mountain' && (
        <>
          <defs>
            <linearGradient id="vp-mtn-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f293a" />
              <stop offset="55%" stopColor="#1c4b5a" />
              <stop offset="100%" stopColor="#e8a849" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          <rect width="240" height="112" fill="url(#vp-mtn-sky)" />
          <circle cx="186" cy="28" r="14" fill="#ffb84d" fillOpacity="0.72" />
          <path d="M0 78 L46 34 L88 68 L138 22 L192 64 L240 38 L240 112 L0 112 Z" fill="#10212d" />
          <path d="M138 22 L152 38 L139 34 L126 40 Z" fill="#dbeafe" fillOpacity="0.55" />
          <path d="M0 90 L64 56 L124 84 L182 54 L240 82 L240 112 L0 112 Z" fill="#0b151e" />
          <path d="M78 112 Q112 88 128 74 Q142 64 126 58" fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeOpacity="0.75" />
          <path d="M84 112 Q117 88 132 74" fill="none" stroke="#f5a623" strokeWidth="1.2" strokeDasharray="4 4" />
        </>
      )}

      {venue === 'highway' && (
        <>
          <defs>
            <linearGradient id="vp-hwy-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#070d1c" />
              <stop offset="100%" stopColor="#16284c" />
            </linearGradient>
          </defs>
          <rect width="240" height="112" fill="url(#vp-hwy-sky)" />
          <path d="M0 64 L240 64 L240 112 L0 112 Z" fill="#0b101b" />
          <polygon points="94,64 146,64 218,112 22,112" fill="#141a28" />
          <line x1="120" y1="64" x2="120" y2="112" stroke="#f5a623" strokeWidth="2" strokeDasharray="5 5" />
          <line x1="104" y1="64" x2="54" y2="112" stroke="#38bdf8" strokeWidth="1.6" strokeOpacity="0.75" />
          <line x1="136" y1="64" x2="186" y2="112" stroke="#ef4444" strokeWidth="1.8" strokeOpacity="0.85" />
          <circle cx="52" cy="46" r="3" fill="#ffb84d" />
          <circle cx="84" cy="54" r="2.2" fill="#ffb84d" />
          <circle cx="156" cy="54" r="2.2" fill="#ffb84d" />
          <circle cx="188" cy="46" r="3" fill="#ffb84d" />
        </>
      )}

      {venue === 'topspeed' && (
        <>
          <defs>
            <linearGradient id="vp-spd-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1b0d18" />
              <stop offset="65%" stopColor="#5c1d24" />
              <stop offset="100%" stopColor="#f5a623" stopOpacity="0.65" />
            </linearGradient>
          </defs>
          <rect width="240" height="112" fill="url(#vp-spd-sky)" />
          <rect y="64" width="240" height="48" fill="#0d0e15" />
          <polygon points="106,64 134,64 212,112 28,112" fill="#191b26" />
          <line x1="120" y1="64" x2="120" y2="112" stroke="#ffffff" strokeWidth="2" strokeDasharray="6 4" />
          <line x1="18" y1="36" x2="96" y2="36" stroke="#38bdf8" strokeWidth="1.6" strokeOpacity="0.6" />
          <line x1="148" y1="26" x2="226" y2="26" stroke="#f5a623" strokeWidth="1.6" strokeOpacity="0.6" />
          <rect x="108" y="42" width="24" height="22" fill="none" stroke="#f5a623" strokeWidth="1.5" />
        </>
      )}

      {venue === 'dyno' && (
        <>
          <rect width="240" height="112" fill="#09131d" />
          <path d="M0 28 H240 M0 56 H240 M0 84 H240 M48 0 V112 M96 0 V112 M144 0 V112 M192 0 V112" stroke="#38bdf8" strokeOpacity="0.14" strokeWidth="1" />
          <path d="M18 92 C66 86, 102 52, 148 36 C176 26, 200 22, 224 18" fill="none" stroke="#38bdf8" strokeWidth="3" />
          <path d="M18 96 C74 88, 114 68, 162 56 C188 49, 206 46, 224 44" fill="none" stroke="#f5a623" strokeWidth="2.2" strokeDasharray="5 3" />
          <circle cx="148" cy="36" r="4" fill="#5eead4" />
          <circle cx="224" cy="18" r="4" fill="#38bdf8" />
        </>
      )}

      {venue === 'borusan' && (
        <>
          <defs>
            <linearGradient id="vp-brs" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1e1b18" />
              <stop offset="55%" stopColor="#2c2419" />
              <stop offset="100%" stopColor="#0d1017" />
            </linearGradient>
          </defs>
          <rect width="240" height="112" fill="url(#vp-brs)" />
          <ellipse cx="120" cy="88" rx="92" ry="18" fill="#f5a623" fillOpacity="0.14" />
          <line x1="36" y1="18" x2="96" y2="18" stroke="#ffffff" strokeWidth="3" strokeOpacity="0.7" />
          <line x1="144" y1="18" x2="204" y2="18" stroke="#ffffff" strokeWidth="3" strokeOpacity="0.7" />
          <line x1="60" y1="18" x2="42" y2="112" stroke="#f5a623" strokeWidth="1" strokeOpacity="0.22" />
          <line x1="180" y1="18" x2="198" y2="112" stroke="#f5a623" strokeWidth="1" strokeOpacity="0.22" />
        </>
      )}

      {venue === 'parking' && (
        <>
          <rect width="240" height="112" fill="#0f131b" />
          <rect x="24" y="14" width="54" height="4" rx="2" fill="#38bdf8" fillOpacity="0.75" />
          <rect x="162" y="14" width="54" height="4" rx="2" fill="#38bdf8" fillOpacity="0.75" />
          <rect x="18" y="24" width="16" height="88" fill="#1a2130" />
          <rect x="206" y="24" width="16" height="88" fill="#1a2130" />
          <path d="M0 78 H240" stroke="#f5a623" strokeWidth="1.5" strokeOpacity="0.45" />
          <path d="M44 112 L78 78 M196 112 L162 78" stroke="#ffffff" strokeWidth="1.2" strokeOpacity="0.22" />
        </>
      )}

      {venue === 'studio' && (
        <>
          <defs>
            <radialGradient id="vp-std" cx="50%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#334155" />
              <stop offset="100%" stopColor="#090c12" />
            </radialGradient>
          </defs>
          <rect width="240" height="112" fill="url(#vp-std)" />
          <ellipse cx="120" cy="86" rx="86" ry="16" fill="#38bdf8" fillOpacity="0.14" stroke="#38bdf8" strokeOpacity="0.35" strokeWidth="1" />
          <rect x="64" y="14" width="112" height="10" rx="5" fill="#e2e8f0" fillOpacity="0.72" />
        </>
      )}
    </svg>
  );
});
