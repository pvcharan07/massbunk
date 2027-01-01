import React from 'react';

interface MassBunkLogoProps {
  size?: number;
}

/**
 * Custom MassBunk emblem combining a stylized "M" crest with an upward
 * attendance check-tick and academic spark, inheriting adaptive theme ink.
 */
export const MassBunkLogo: React.FC<MassBunkLogoProps> = ({ size = 24 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect
      x="2.25"
      y="2.25"
      width="27.5"
      height="27.5"
      rx="8"
      stroke="currentColor"
      strokeOpacity="0.26"
      strokeWidth="1.5"
    />
    <path
      d="M7 22.5V10.5L13 17.5L19.5 11L21.5 13"
      stroke="currentColor"
      strokeWidth="2.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M17.5 19.2L20.6 22.3L26.5 14.2"
      stroke="currentColor"
      strokeWidth="2.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="24.8" cy="8.2" r="2.1" fill="currentColor" />
  </svg>
);
