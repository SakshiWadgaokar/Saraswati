import React from 'react';

/**
 * Exact geometric brand mark for Shuraya Labs:
 * Crimson red split diamond with silver diagonal blade and dark center keyhole.
 * Renders cleanly on dark or light backgrounds with zero box border.
 */
export function ShurayaLogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Shuraya Labs logo"
    >
      {/* Top crimson chevron */}
      <path d="M50 8L88 46H70L50 26L30 46H12L50 8Z" fill="#E51922" />
      <path d="M50 8L88 46H70L50 26V8Z" fill="#C6111B" />
      {/* Bottom crimson chevron */}
      <path d="M50 92L12 54H30L50 74L70 54H88L50 92Z" fill="#E51922" />
      <path d="M50 92L12 54H30L50 74V92Z" fill="#B80E18" />
      {/* Silver diagonal blade across center */}
      <path
        d="M15 27H32L85 73H68L15 27Z"
        fill="#E5E7EB"
      />
      {/* Center circular silver hub */}
      <circle cx="50" cy="50" r="10.5" fill="#E5E7EB" />
      {/* Dark navy keyhole */}
      <circle cx="50" cy="48" r="2.6" fill="#0B162C" />
      <path d="M48.5 49.5L47.7 54.8H52.3L51.5 49.5H48.5Z" fill="#0B162C" />
    </svg>
  );
}
