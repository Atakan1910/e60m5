import { memo } from 'react';

export type WatermarkIconName =
  | 'turbo'
  | 'ecu'
  | 'exhaust'
  | 'intake'
  | 'brake'
  | 'suspension'
  | 'gearbox'
  | 'paint'
  | 'finish'
  | 'wheel'
  | 'spoiler'
  | 'tint'
  | 'headlight'
  | 'door'
  | 'seat'
  | 'garage'
  | 'mountain'
  | 'highway'
  | 'track'
  | 'dyno'
  | 'showroom'
  | 'sun'
  | 'sunset'
  | 'moon'
  | 'rain'
  | 'fog'
  | 'snow'
  | 'steering'
  | 'drift'
  | 'stopwatch'
  | 'ghost'
  | 'audio'
  | 'graphics'
  | 'controls'
  | 'traffic';

interface WatermarkIconProps {
  name: WatermarkIconName;
  size?: number;
  className?: string;
}

/**
 * High-precision automotive watermark SVG icon set (NFS / Forza Horizon menu card style).
 * Rendered behind button/card content with pointer-events: none and GPU transform transitions.
 */
export const WatermarkIcon = memo(function WatermarkIcon({
  name,
  size = 44,
  className = 'wm-bg',
}: WatermarkIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {name === 'turbo' && (
        <>
          <path d="M26 10c8.8 0 15 6.2 15 14s-6.2 14-14 14H10v-8h9" />
          <circle cx="26" cy="24" r="9.5" />
          <circle cx="26" cy="24" r="3" />
          <path d="M26 15v5M26 28v5M17 24h5M30 24h5M20 18l3.5 3.5M28.5 26.5 32 30M32 18l-3.5 3.5M23.5 26.5 20 30" />
        </>
      )}
      {name === 'ecu' && (
        <>
          <rect x="13" y="13" width="22" height="22" rx="3" />
          <path d="M18 8v5M24 8v5M30 8v5M18 35v5M24 35v5M30 35v5M8 18h5M8 24h5M8 30h5M35 18h5M35 24h5M35 30h5" />
          <path d="M17 29l5-7 4 3 5-8" strokeWidth="2.2" />
        </>
      )}
      {name === 'exhaust' && (
        <>
          <path d="M6 21h18l5-4h7v8h-7l-5-4" />
          <path d="M6 31h18l5-4h7v8h-7l-5-4" />
          <path d="M38 19c3-2 6 0 6 2s-3 4-6 2" />
          <path d="M38 29c3-2 6 0 6 2s-3 4-6 2" />
        </>
      )}
      {name === 'intake' && (
        <>
          <path d="M10 18 28 12v24L10 30Z" />
          <rect x="28" y="19" width="12" height="10" rx="2" />
          <line x1="15" y1="16.5" x2="15" y2="31.5" />
          <line x1="20" y1="14.8" x2="20" y2="33.2" />
          <line x1="25" y1="13" x2="25" y2="35" />
        </>
      )}
      {name === 'brake' && (
        <>
          <circle cx="24" cy="24" r="15" />
          <circle cx="24" cy="24" r="6" />
          <path d="M33 11a16 16 0 0 1 6 13h-7a9 9 0 0 0-3-7Z" strokeWidth="2.2" />
          <circle cx="17" cy="17" r="1.1" fill="currentColor" />
          <circle cx="15" cy="24" r="1.1" fill="currentColor" />
          <circle cx="17" cy="31" r="1.1" fill="currentColor" />
          <circle cx="24" cy="33" r="1.1" fill="currentColor" />
        </>
      )}
      {name === 'suspension' && (
        <>
          <rect x="20" y="6" width="8" height="5" rx="1.5" />
          <rect x="20" y="37" width="8" height="5" rx="1.5" />
          <line x1="24" y1="11" x2="24" y2="37" />
          <path d="M16 15 32 19 16 23 32 27 16 31 32 35" strokeWidth="2.2" />
        </>
      )}
      {name === 'gearbox' && (
        <>
          <line x1="12" y1="10" x2="12" y2="38" strokeWidth="2.4" />
          <line x1="24" y1="10" x2="24" y2="38" strokeWidth="2.4" />
          <line x1="36" y1="10" x2="36" y2="26" strokeWidth="2.4" />
          <line x1="12" y1="24" x2="36" y2="24" strokeWidth="2.4" />
          <circle cx="12" cy="10" r="2.5" />
          <circle cx="24" cy="10" r="2.5" />
          <circle cx="36" cy="10" r="2.5" />
          <circle cx="12" cy="38" r="2.5" />
          <circle cx="24" cy="38" r="2.5" />
        </>
      )}
      {name === 'paint' && (
        <>
          <path d="M12 20h18l4 6-14 12-8-10Z" />
          <path d="M18 14h10v6H18Z" />
          <path d="M34 28c2.5 2.5 4 5 4 7a4 4 0 0 1-8 0c0-2 1.5-4.5 4-7Z" />
        </>
      )}
      {name === 'finish' && (
        <>
          <path d="M24 8 28 19 39 23 28 27 24 38 20 27 9 23 20 19Z" />
          <path d="M37 10v6M34 13h6" />
        </>
      )}
      {name === 'wheel' && (
        <>
          <circle cx="24" cy="24" r="16" />
          <circle cx="24" cy="24" r="11.5" />
          <circle cx="24" cy="24" r="3.5" />
          <line x1="24" y1="12.5" x2="24" y2="20.5" />
          <line x1="24" y1="27.5" x2="24" y2="35.5" />
          <line x1="13" y1="18" x2="20.5" y2="22" />
          <line x1="27.5" y1="26" x2="35" y2="30" />
          <line x1="35" y1="18" x2="27.5" y2="22" />
          <line x1="20.5" y1="26" x2="13" y2="30" />
        </>
      )}
      {name === 'spoiler' && (
        <>
          <path d="M6 18 42 14 40 21 8 23Z" strokeWidth="2.1" />
          <path d="M14 23v12M34 21v14" strokeWidth="2.2" />
          <line x1="9" y1="35" x2="39" y2="35" />
        </>
      )}
      {name === 'tint' && (
        <>
          <path d="M8 32 16 14h22v18Z" />
          <line x1="16" y1="28" x2="26" y2="18" />
          <line x1="23" y1="28" x2="33" y2="18" />
        </>
      )}
      {name === 'headlight' && (
        <>
          <circle cx="17" cy="24" r="7.5" />
          <circle cx="31" cy="24" r="7.5" />
          <circle cx="17" cy="24" r="3" />
          <circle cx="31" cy="24" r="3" />
          <path d="M6 18l4 2M6 24h4M6 30l4-2" />
        </>
      )}
      {name === 'door' && (
        <>
          <path d="M10 36V20l10-8h18v24Z" />
          <path d="M14 22l7-6h13v9H14Z" />
          <line x1="27" y1="29" x2="33" y2="29" strokeWidth="2.4" />
        </>
      )}
      {name === 'seat' && (
        <>
          <path d="M16 10h8l4 16h10v6H18l-4-16Z" />
          <line x1="18" y1="32" x2="16" y2="38" />
          <line x1="34" y1="32" x2="36" y2="38" />
        </>
      )}
      {name === 'garage' && (
        <>
          <path d="M6 20 24 8l18 12" />
          <path d="M10 20v18h28V20" />
          <line x1="15" y1="25" x2="33" y2="25" />
          <line x1="15" y1="30" x2="33" y2="30" />
          <line x1="15" y1="35" x2="33" y2="35" />
        </>
      )}
      {name === 'mountain' && (
        <>
          <path d="M6 36 19 14l8 12 5-7 10 17Z" />
          <path d="M15 21l4 3 4-3" />
        </>
      )}
      {name === 'highway' && (
        <>
          <path d="M16 10 6 38M32 10 42 38" strokeWidth="2.2" />
          <line x1="24" y1="12" x2="24" y2="17" />
          <line x1="24" y1="22" x2="24" y2="28" />
          <line x1="24" y1="33" x2="24" y2="38" />
        </>
      )}
      {name === 'track' && (
        <>
          <line x1="12" y1="10" x2="12" y2="38" strokeWidth="2.2" />
          <path d="M12 12h24v14H12" />
          <path d="M18 12v14M24 12v14M30 12v14M12 19h24" />
        </>
      )}
      {name === 'dyno' && (
        <>
          <path d="M8 34h32" />
          <path d="M10 30c6-2 10-14 16-16s8 2 12-4" strokeWidth="2.2" />
          <circle cx="16" cy="36" r="3" />
          <circle cx="32" cy="36" r="3" />
        </>
      )}
      {name === 'showroom' && (
        <>
          <path d="M8 16 24 9l16 7" />
          <line x1="12" y1="18" x2="12" y2="35" />
          <line x1="24" y1="18" x2="24" y2="35" />
          <line x1="36" y1="18" x2="36" y2="35" />
          <line x1="8" y1="35" x2="40" y2="35" />
        </>
      )}
      {name === 'sun' && (
        <>
          <circle cx="24" cy="24" r="8" />
          <path d="M24 8v4M24 36v4M8 24h4M36 24h4M13 13l3 3M32 32l3 3M35 13l-3 3M16 32l-3 3" />
        </>
      )}
      {name === 'sunset' && (
        <>
          <path d="M14 28a10 10 0 0 1 20 0" />
          <line x1="6" y1="28" x2="42" y2="28" />
          <line x1="12" y1="34" x2="36" y2="34" />
          <path d="M24 10v4M13 15l2.5 2.5M35 15l-2.5 2.5" />
        </>
      )}
      {name === 'moon' && (
        <>
          <path d="M31 12a13 13 0 1 0 5 22 10 10 0 1 1-5-22Z" />
          <path d="M35 12v4M33 14h4" />
        </>
      )}
      {name === 'rain' && (
        <>
          <path d="M14 26h20a6 6 0 0 0 1-11.9A9 9 0 0 0 17.5 12 7 7 0 0 0 14 26Z" />
          <path d="M16 31l-2 5M24 31l-2 5M32 31l-2 5" />
        </>
      )}
      {name === 'fog' && (
        <>
          <line x1="8" y1="17" x2="36" y2="17" />
          <line x1="12" y1="24" x2="40" y2="24" />
          <line x1="8" y1="31" x2="34" y2="31" />
        </>
      )}
      {name === 'snow' && (
        <>
          <line x1="24" y1="8" x2="24" y2="40" />
          <line x1="10" y1="16" x2="38" y2="32" />
          <line x1="38" y1="16" x2="10" y2="32" />
          <circle cx="24" cy="24" r="3" />
        </>
      )}
      {name === 'steering' && (
        <>
          <circle cx="24" cy="24" r="15" />
          <circle cx="24" cy="24" r="4" />
          <line x1="10" y1="22" x2="20" y2="23" />
          <line x1="28" y1="23" x2="38" y2="22" />
          <line x1="24" y1="28" x2="24" y2="39" />
        </>
      )}
      {name === 'drift' && (
        <>
          <path d="M12 36c6-4 12-4 20-2M8 30c6-4 14-4 22-1" strokeDasharray="3 3" />
          <path d="M16 17h14l6 6-4 5H14l-3-5Z" />
        </>
      )}
      {name === 'stopwatch' && (
        <>
          <circle cx="24" cy="26" r="12" />
          <line x1="24" y1="26" x2="30" y2="20" strokeWidth="2.2" />
          <line x1="20" y1="10" x2="28" y2="10" />
          <line x1="24" y1="10" x2="24" y2="14" />
        </>
      )}
      {name === 'ghost' && (
        <>
          <path d="M14 36V22a10 10 0 0 1 20 0v14l-4-3-3 3-3-3-3 3-3-3Z" />
          <circle cx="20.5" cy="22" r="1.5" fill="currentColor" />
          <circle cx="27.5" cy="22" r="1.5" fill="currentColor" />
        </>
      )}
      {name === 'audio' && (
        <>
          <path d="M10 20h7l9-7v22l-9-7h-7Z" />
          <path d="M31 18a8 8 0 0 1 0 12M35 14a13 13 0 0 1 0 20" />
        </>
      )}
      {name === 'graphics' && (
        <>
          <rect x="8" y="11" width="32" height="22" rx="3" />
          <line x1="18" y1="37" x2="30" y2="37" />
          <line x1="24" y1="33" x2="24" y2="37" />
          <path d="M14 27l6-7 5 4 7-8" />
        </>
      )}
      {name === 'controls' && (
        <>
          <rect x="8" y="14" width="32" height="20" rx="3" />
          <line x1="14" y1="20" x2="17" y2="20" />
          <line x1="21" y1="20" x2="24" y2="20" />
          <line x1="28" y1="20" x2="34" y2="20" />
          <line x1="16" y1="28" x2="32" y2="28" />
        </>
      )}
      {name === 'traffic' && (
        <>
          <rect x="10" y="14" width="11" height="20" rx="3" />
          <rect x="27" y="18" width="11" height="16" rx="3" />
        </>
      )}
    </svg>
  );
});
