import React, { useId } from 'react';

export interface IconProps {
  size?: number;
  className?: string;
}

const baseProps = (size: number, className?: string): React.SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
  className,
});

export const IconSteeringWheel: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="9.2" />
    <circle cx="12" cy="12" r="2.3" />
    <path d="M3.2 10.5h6.6M14.2 10.5h6.6M12 14.3v6.9" />
  </svg>
);

export const IconPause: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="6" y="4.5" width="4" height="15" rx="1" />
    <rect x="14" y="4.5" width="4" height="15" rx="1" />
  </svg>
);

export const IconCamera: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 8.5A2 2 0 0 1 6 6.5h2.2l1.4-2h4.8l1.4 2H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
    <circle cx="12" cy="13" r="3.2" />
  </svg>
);

export const IconHeadlights: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M13 6a6 6 0 0 0 0 12h1.5V6z" />
    <path d="M17.5 8h3M17.5 12h3.5M17.5 16h3" />
  </svg>
);

export const IconWipers: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3.5 16a10 10 0 0 1 17 0l-2.5 3a6.5 6.5 0 0 0-12 0z" />
    <path d="M12 18.5l4-9.5" />
    <circle cx="12" cy="18.5" r="1.2" fill="currentColor" stroke="none" />
  </svg>
);

export const IconHorn: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 10v4h3.5l5.5 3.5V6.5L7.5 10z" />
    <path d="M16.5 9.2a4 4 0 0 1 0 5.6M19 6.8a7.4 7.4 0 0 1 0 10.4" />
  </svg>
);

export const IconParkBrake: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="7" />
    <path d="M4.2 7.5a9.5 9.5 0 0 0 0 9M19.8 7.5a9.5 9.5 0 0 1 0 9" />
    <path d="M10.2 15.5v-7h2.4a2 2 0 0 1 0 4h-2.4" />
  </svg>
);

export const IconHazard: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 4L3.5 19h17z" />
    <path d="M12 9.5v4.5M12 16.8v.2" />
  </svg>
);

export const IconChevronLeft: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M15 5l-7 7 7 7" />
  </svg>
);

export const IconChevronRight: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M9 5l7 7-7 7" />
  </svg>
);

export const IconChevronUp: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M5 15l7-7 7 7" />
  </svg>
);

export const IconChevronDown: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M5 9l7 7 7-7" />
  </svg>
);

export const IconSliders: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 7h16M4 12h16M4 17h16" />
    <circle cx="9" cy="7" r="2" fill="currentColor" />
    <circle cx="15" cy="12" r="2" fill="currentColor" />
    <circle cx="11" cy="17" r="2" fill="currentColor" />
  </svg>
);

export const IconFullscreen: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </svg>
);

export const IconRotateDevice: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="7" y="3.5" width="10" height="17" rx="2" />
    <path d="M11 17.5h2" />
  </svg>
);

export const IconDoors: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="4" y="4" width="7" height="16" rx="1" />
    <rect x="13" y="4" width="7" height="16" rx="1" />
    <path d="M8.5 12h-1M16.5 12h-1" />
  </svg>
);

export const IconAudio: React.FC<{ muted?: boolean; size?: number; className?: string }> = ({
  muted = false,
  size = 18,
  className,
}) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" />
    {muted ? (
      <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" />
    ) : (
      <path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 7a7 7 0 0 1 0 10" />
    )}
  </svg>
);

export const IconSettings: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3.5v2.2M12 18.3v2.2M4.8 7.8l1.9 1.1M17.3 15.1l1.9 1.1M3.5 12h2.2M18.3 12h2.2M4.8 16.2l1.9-1.1M17.3 8.9l1.9-1.1" />
  </svg>
);

export const IconGarage: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 10.5L12 4l9 6.5V20H3z" />
    <path d="M7 20v-7h10v7M7 16h10" />
  </svg>
);

export const IconMenu: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

const WHEEL_ARC_R = 74;
const WHEEL_ARC_MAX_DEG = 135;
const WHEEL_CX = 80;
const WHEEL_CY = 80;

const LOCK_TICKS = [-135, -67.5, 0, 67.5, 135].map((deg) => {
  const rad = (deg * Math.PI) / 180;
  const isCenter = deg === 0;
  const isEnd = Math.abs(deg) === 135;
  const rIn = isCenter ? 69.5 : isEnd ? 70.6 : 71.2;
  const rOut = isCenter ? 78.2 : isEnd ? 77.6 : 76.8;
  return {
    deg,
    isCenter,
    x1: WHEEL_CX + rIn * Math.sin(rad),
    y1: WHEEL_CY - rIn * Math.cos(rad),
    x2: WHEEL_CX + rOut * Math.sin(rad),
    y2: WHEEL_CY - rOut * Math.cos(rad),
  };
});

const GRIP_RIB_ANGLES = [-20, -14, -8, -2, 4, 10, 16, 22];

function polarPoint(cx: number, cy: number, r: number, svgDeg: number): [number, number] {
  const rad = (svgDeg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

export const IconTouchWheelGraphic: React.FC<{ steer: number }> = ({ steer }) => {
  const rawId = useId();
  const uid = `drw-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const safeSteer = Number.isFinite(steer) ? Math.max(-1, Math.min(1, steer)) : 0;
  const angleDeg = safeSteer * 270;

  // Outer progressive lock-arc path starting at exact 12 o'clock.
  const arcDeg = safeSteer * WHEEL_ARC_MAX_DEG;
  const arcRad = (arcDeg * Math.PI) / 180;
  const showActiveArc = Math.abs(arcDeg) >= 0.75;
  const arcEndX = WHEEL_CX + WHEEL_ARC_R * Math.sin(arcRad);
  const arcEndY = WHEEL_CY - WHEEL_ARC_R * Math.cos(arcRad);
  const activeArcD = showActiveArc
    ? `M ${WHEEL_CX} ${WHEEL_CY - WHEEL_ARC_R} A ${WHEEL_ARC_R} ${WHEEL_ARC_R} 0 0 ${arcDeg > 0 ? 1 : 0} ${arcEndX.toFixed(2)} ${arcEndY.toFixed(2)}`
    : '';
  const lockColor = Math.abs(safeSteer) >= 0.85 ? '#ff8276' : '#f2b14c';

  return (
    <>
      {/* Static outer progressive lock-arc gauge ring */}
      <svg
        viewBox="0 0 160 160"
        className="dr-wheel-arc-svg"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M 27.67 132.33 A 74 74 0 1 1 132.33 132.33"
          fill="none"
          stroke="rgba(10, 14, 16, 0.72)"
          strokeWidth="5.2"
          strokeLinecap="round"
        />
        <path
          d="M 27.67 132.33 A 74 74 0 1 1 132.33 132.33"
          fill="none"
          stroke="rgba(244, 242, 235, 0.16)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {LOCK_TICKS.map((t) => (
          <line
            key={t.deg}
            x1={t.x1.toFixed(2)}
            y1={t.y1.toFixed(2)}
            x2={t.x2.toFixed(2)}
            y2={t.y2.toFixed(2)}
            stroke={t.isCenter ? '#f4be61' : 'rgba(244, 242, 235, 0.34)'}
            strokeWidth={t.isCenter ? 2.4 : 1.3}
            strokeLinecap="round"
          />
        ))}
        {showActiveArc && (
          <>
            <path
              d={activeArcD}
              fill="none"
              stroke={lockColor}
              strokeWidth="6.4"
              strokeLinecap="round"
              opacity="0.22"
            />
            <path
              d={activeArcD}
              fill="none"
              stroke={lockColor}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <circle cx={arcEndX.toFixed(2)} cy={arcEndY.toFixed(2)} r="3.1" fill="#fff3d6" />
            <circle cx={arcEndX.toFixed(2)} cy={arcEndY.toFixed(2)} r="1.8" fill={lockColor} />
          </>
        )}
      </svg>

      {/* Rotating heavy-truck 4-spoke sculpted matte-leather steering wheel (±270°) */}
      <svg
        viewBox="0 0 160 160"
        className="dr-wheel-svg"
        style={{ transform: `rotate(${angleDeg.toFixed(1)}deg)` }}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <radialGradient id={`${uid}-rim`} cx="38%" cy="22%" r="76%">
            <stop offset="0%" stopColor="#42494e" />
            <stop offset="34%" stopColor="#262b2f" />
            <stop offset="72%" stopColor="#161a1d" />
            <stop offset="100%" stopColor="#0b0e10" />
          </radialGradient>
          <linearGradient id={`${uid}-rim-hi`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(255,250,240,0.34)" />
            <stop offset="42%" stopColor="rgba(255,250,240,0.08)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.18)" />
          </linearGradient>
          <linearGradient id={`${uid}-grip`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#171b1e" />
            <stop offset="48%" stopColor="#353b40" />
            <stop offset="100%" stopColor="#14181a" />
          </linearGradient>
          <linearGradient id={`${uid}-spoke`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b4247" />
            <stop offset="48%" stopColor="#202528" />
            <stop offset="100%" stopColor="#111417" />
          </linearGradient>
          <linearGradient id={`${uid}-metal`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6f797f" />
            <stop offset="30%" stopColor="#cfd6da" />
            <stop offset="56%" stopColor="#5e686e" />
            <stop offset="82%" stopColor="#aab3b8" />
            <stop offset="100%" stopColor="#434b4f" />
          </linearGradient>
          <linearGradient id={`${uid}-metal-v`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#aeb7bc" />
            <stop offset="45%" stopColor="#5b656b" />
            <stop offset="100%" stopColor="#2c3337" />
          </linearGradient>
          <radialGradient id={`${uid}-pad`} cx="40%" cy="28%" r="74%">
            <stop offset="0%" stopColor="#3c4348" />
            <stop offset="46%" stopColor="#22272a" />
            <stop offset="86%" stopColor="#14171a" />
            <stop offset="100%" stopColor="#0d1012" />
          </radialGradient>
          <linearGradient id={`${uid}-amber`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffe091" />
            <stop offset="42%" stopColor="#e8a136" />
            <stop offset="100%" stopColor="#a86312" />
          </linearGradient>
          <radialGradient id={`${uid}-badge`} cx="35%" cy="28%" r="70%">
            <stop offset="0%" stopColor="#2b3136" />
            <stop offset="100%" stopColor="#0b0e10" />
          </radialGradient>
        </defs>

        {/* Sculpted 4-Spoke Heavy-Truck/Bus Frame (tucked under rim lip & airbag) */}
        {/* Left horizontal upper spoke */}
        <path
          d="M 22 65 Q 35 66 59 68 L 59 90 Q 38 92 22 93 Z"
          fill={`url(#${uid}-spoke)`}
          stroke="#090b0d"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M 26 70.5 Q 40 71 56 72.5 L 56 76.2 Q 40 75.2 26 74.8 Z"
          fill={`url(#${uid}-metal)`}
          opacity="0.9"
        />
        {/* Recessed thumb control rocker pad on left spoke */}
        <rect x="36" y="78.2" width="15" height="8.5" rx="2.2" fill="#131719" stroke="#4c565c" strokeWidth="0.8" />
        <line x1="43.5" y1="79.2" x2="43.5" y2="85.8" stroke="#2d3439" strokeWidth="0.9" />
        <circle cx="39.8" cy="82.5" r="1.2" fill="#6f7a80" />
        <circle cx="47.2" cy="82.5" r="1.2" fill="#6f7a80" />
        <path d="M 26 67 Q 41 67.5 56 69" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.9" />

        {/* Right horizontal upper spoke */}
        <path
          d="M 138 65 Q 125 66 101 68 L 101 90 Q 122 92 138 93 Z"
          fill={`url(#${uid}-spoke)`}
          stroke="#090b0d"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M 134 70.5 Q 120 71 104 72.5 L 104 76.2 Q 120 75.2 134 74.8 Z"
          fill={`url(#${uid}-metal)`}
          opacity="0.9"
        />
        {/* Recessed thumb control rocker pad on right spoke */}
        <rect x="109" y="78.2" width="15" height="8.5" rx="2.2" fill="#131719" stroke="#4c565c" strokeWidth="0.8" />
        <line x1="116.5" y1="79.2" x2="116.5" y2="85.8" stroke="#2d3439" strokeWidth="0.9" />
        <circle cx="112.8" cy="82.5" r="1.2" fill="#6f7a80" />
        <circle cx="120.2" cy="82.5" r="1.2" fill="#6f7a80" />
        <path d="M 134 67 Q 119 67.5 104 69" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.9" />

        {/* Lower-left twin-V spoke */}
        <path
          d="M 60 91 L 74 96 L 56 130 L 42 123 Z"
          fill={`url(#${uid}-spoke)`}
          stroke="#090b0d"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M 63.5 96.5 L 69.2 99 L 54.4 125.5 L 49 122.8 Z"
          fill={`url(#${uid}-metal-v)`}
          opacity="0.9"
        />
        <circle cx="54.2" cy="119.5" r="1.2" fill="#1a1f22" stroke="#9aa4aa" strokeWidth="0.5" />

        {/* Lower-right twin-V spoke */}
        <path
          d="M 100 91 L 86 96 L 104 130 L 118 123 Z"
          fill={`url(#${uid}-spoke)`}
          stroke="#090b0d"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M 96.5 96.5 L 90.8 99 L 105.6 125.5 L 111 122.8 Z"
          fill={`url(#${uid}-metal-v)`}
          opacity="0.9"
        />
        <circle cx="105.8" cy="119.5" r="1.2" fill="#1a1f22" stroke="#9aa4aa" strokeWidth="0.5" />

        {/* Outer matte-leather heavy rim layers */}
        <circle cx="80" cy="80" r="57.5" fill="none" stroke="#07090b" strokeWidth="18.8" />
        <circle cx="80" cy="80" r="57.5" fill="none" stroke={`url(#${uid}-rim)`} strokeWidth="16.4" />
        {/* Cab skylight top bevel highlight */}
        <circle cx="80" cy="80" r="63.8" fill="none" stroke={`url(#${uid}-rim-hi)`} strokeWidth="1.4" />
        {/* Inner deep leather crease shadow */}
        <circle cx="80" cy="80" r="50.4" fill="none" stroke="rgba(0,0,0,0.7)" strokeWidth="1.8" />
        {/* Subtle top rim specular crown */}
        <path
          d="M 34 46 A 57.5 57.5 0 0 1 126 46"
          fill="none"
          stroke="rgba(255,250,240,0.12)"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        {/* Saddle-stitched inner leather seam */}
        <circle
          cx="80"
          cy="80"
          r="53.2"
          fill="none"
          stroke="rgba(222, 178, 108, 0.44)"
          strokeWidth="0.9"
          strokeDasharray="2.2 2.9"
        />

        {/* Sculpted inner thumb-rest swells at ~9:45 and ~2:15 */}
        <path
          d="M 32.5 60.5 C 37.5 62.5 39 67.5 34 71.5"
          fill="#262c30"
          stroke="#0a0c0e"
          strokeWidth="1.2"
        />
        <path
          d="M 127.5 60.5 C 122.5 62.5 121 67.5 126 71.5"
          fill="#262c30"
          stroke="#0a0c0e"
          strokeWidth="1.2"
        />

        {/* Reinforced ribbed leather grip sleeves at 9 & 3 o'clock */}
        <path
          d="M 131.68 54.79 A 57.5 57.5 0 0 1 131.68 105.21"
          fill="none"
          stroke="#0a0c0e"
          strokeWidth="19.6"
          strokeLinecap="butt"
        />
        <path
          d="M 131.68 54.79 A 57.5 57.5 0 0 1 131.68 105.21"
          fill="none"
          stroke={`url(#${uid}-grip)`}
          strokeWidth="17.2"
          strokeLinecap="butt"
        />
        <path
          d="M 28.32 105.21 A 57.5 57.5 0 0 1 28.32 54.79"
          fill="none"
          stroke="#0a0c0e"
          strokeWidth="19.6"
          strokeLinecap="butt"
        />
        <path
          d="M 28.32 105.21 A 57.5 57.5 0 0 1 28.32 54.79"
          fill="none"
          stroke={`url(#${uid}-grip)`}
          strokeWidth="17.2"
          strokeLinecap="butt"
        />

        {/* Horizontal tactile grip ribs & micro seams along 9 & 3 o'clock */}
        {GRIP_RIB_ANGLES.map((deg) => {
          const [rx1, ry1] = polarPoint(WHEEL_CX, WHEEL_CY, 50.2, deg);
          const [rx2, ry2] = polarPoint(WHEEL_CX, WHEEL_CY, 64.8, deg);
          const lDeg = 180 - deg;
          const [lx1, ly1] = polarPoint(WHEEL_CX, WHEEL_CY, 50.2, lDeg);
          const [lx2, ly2] = polarPoint(WHEEL_CX, WHEEL_CY, 64.8, lDeg);
          return (
            <React.Fragment key={deg}>
              <line
                x1={rx1.toFixed(1)}
                y1={ry1.toFixed(1)}
                x2={rx2.toFixed(1)}
                y2={ry2.toFixed(1)}
                stroke="rgba(8,10,12,0.72)"
                strokeWidth="1.25"
              />
              <line
                x1={lx1.toFixed(1)}
                y1={ly1.toFixed(1)}
                x2={lx2.toFixed(1)}
                y2={ly2.toFixed(1)}
                stroke="rgba(8,10,12,0.72)"
                strokeWidth="1.25"
              />
            </React.Fragment>
          );
        })}
        {/* Grip leather saddle-stitch seams */}
        <path
          d="M 127.1 56.8 A 52.4 52.4 0 0 1 127.1 103.2"
          fill="none"
          stroke="rgba(222, 178, 108, 0.45)"
          strokeWidth="0.9"
          strokeDasharray="1.9 2.6"
        />
        <path
          d="M 32.9 103.2 A 52.4 52.4 0 0 1 32.9 56.8"
          fill="none"
          stroke="rgba(222, 178, 108, 0.45)"
          strokeWidth="0.9"
          strokeDasharray="1.9 2.6"
        />

        {/* Bold Amber 12-o'clock top-center leather stripe */}
        <path
          d="M 73.2 14.2 Q 80 13.4 86.8 14.2 L 85.4 31.1 Q 80 30.5 74.6 31.1 Z"
          fill={`url(#${uid}-amber)`}
          stroke="#0a0c0e"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M 74.6 16.0 Q 80 15.4 85.4 16.0"
          fill="none"
          stroke="rgba(255,250,235,0.62)"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        <line x1="74.8" y1="14.5" x2="75.8" y2="30.6" stroke="rgba(90,48,8,0.55)" strokeWidth="0.8" />
        <line x1="85.2" y1="14.5" x2="84.2" y2="30.6" stroke="rgba(90,48,8,0.55)" strokeWidth="0.8" />

        {/* Embossed Hexagonal Center Airbag / Horn Pad */}
        <path
          d="M 80 55.2 L 101.6 62 Q 106.8 64 107.6 70 L 105.4 87.2 Q 104.2 92.6 99 96.8 L 87.5 105.6 Q 80 110 72.5 105.6 L 61 96.8 Q 55.8 92.6 54.6 87.2 L 52.4 70 Q 53.2 64 58.4 62 Z"
          fill="#07090b"
        />
        <path
          d="M 80 56.6 L 100.2 63 Q 104.8 64.8 105.6 70.2 L 103.6 86.2 Q 102.5 91.2 97.8 95 L 86.8 103.6 Q 80 107.6 73.2 103.6 L 62.2 95 Q 57.5 91.2 56.4 86.2 L 54.4 70.2 Q 55.2 64.8 59.8 63 Z"
          fill={`url(#${uid}-pad)`}
          stroke="#464f54"
          strokeWidth="1"
        />
        {/* Molded airbag seam bevel */}
        <path
          d="M 80 59.5 L 98.2 65.4 Q 101.8 66.8 102.5 71 L 100.7 85.4 Q 99.8 89.6 95.8 92.8 L 85.8 100.6 Q 80 104 74.2 100.6 L 64.2 92.8 Q 60.2 89.6 59.3 85.4 L 57.5 71 Q 58.2 66.8 61.8 65.4 Z"
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="0.9"
        />
        {/* Top light catch on pad crest */}
        <path
          d="M 62 63.2 L 80 57.5 L 98 63.2"
          fill="none"
          stroke="rgba(255,250,240,0.2)"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        {/* Subtle corner Torx-style molded dimples */}
        <circle cx="62.2" cy="69.5" r="1.2" fill="#101417" stroke="#454e53" strokeWidth="0.5" />
        <circle cx="97.8" cy="69.5" r="1.2" fill="#101417" stroke="#454e53" strokeWidth="0.5" />
        <circle cx="64.5" cy="91.2" r="1.1" fill="#101417" stroke="#454e53" strokeWidth="0.5" />
        <circle cx="95.5" cy="91.2" r="1.1" fill="#101417" stroke="#454e53" strokeWidth="0.5" />

        {/* Center Metallic Horn Emblem Ring & Original Himalayan Peak Crest */}
        <circle cx="80" cy="80.5" r="15.2" fill="#090c0e" />
        <circle cx="80" cy="80.5" r="14.2" fill={`url(#${uid}-badge)`} stroke={`url(#${uid}-metal)`} strokeWidth="2.1" />
        <circle cx="80" cy="80.5" r="11.4" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="0.7" />
        {/* Original geometric expedition peak emblem */}
        <path
          d="M 70.6 85.2 L 77.6 73.8 L 81.4 80 L 84 76.2 L 89.4 85.2 Z"
          fill="none"
          stroke="#d5b278"
          strokeWidth="1.7"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <line x1="72.4" y1="87.2" x2="87.6" y2="87.2" stroke="rgba(244,242,235,0.38)" strokeWidth="1" strokeLinecap="round" />
        {/* Top center amber diamond pip on badge */}
        <polygon points="80,68.2 82,70.2 80,72.2 78,70.2" fill="#f2b14c" />

        {/* Embossed horn indent groove below emblem */}
        <path
          d="M 74 99.6 Q 80 101.6 86 99.6"
          fill="none"
          stroke="rgba(244,242,235,0.22)"
          strokeWidth="1"
          strokeLinecap="round"
        />
      </svg>
    </>
  );
};
