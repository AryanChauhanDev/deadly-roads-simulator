import React from 'react';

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

export const IconTouchWheelGraphic: React.FC<{ steer: number }> = ({ steer }) => {
  const angleDeg = steer * 135;
  return (
    <svg
      viewBox="0 0 120 120"
      className="dr-wheel-svg"
      style={{ transform: `rotate(${angleDeg.toFixed(1)}deg)` }}
      aria-hidden="true"
      focusable="false"
    >
      {/* Outer rim */}
      <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="10" opacity="0.92" />
      {/* Grip inner edge */}
      <circle cx="60" cy="60" r="44" fill="none" stroke="rgba(16,23,25,0.55)" strokeWidth="1.5" />
      {/* Top 12-o'clock sandstone center marker */}
      <rect x="55" y="5" width="10" height="12" rx="2" fill="var(--dr-color-accent)" />
      {/* Heavy-truck 3 spokes */}
      <path
        d="M14 57h34M72 57h34M60 72v36"
        stroke="currentColor"
        strokeWidth="9"
        strokeLinecap="round"
        opacity="0.82"
      />
      {/* Hub */}
      <circle cx="60" cy="60" r="15" fill="#1C2629" stroke="currentColor" strokeWidth="3" />
      <circle cx="60" cy="60" r="5" fill="var(--dr-color-accent)" />
    </svg>
  );
};
