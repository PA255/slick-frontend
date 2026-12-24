import React, { useId } from 'react'

/* Slick logo: three-stroke mark on an indigo app tile + wordmark.
   Same artwork as the marketing site. */
export function LogoMark({ size = 32 }) {
  const id = useId()
  return (
    <svg className="logo-mark" viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6d6aff" />
          <stop offset="1" stopColor="#2b28b8" />
        </linearGradient>
        <linearGradient id={`${id}-shine`} x1="0" y1="0" x2="0" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${id}-tile)`} />
      <rect width="40" height="40" rx="11" fill={`url(#${id}-shine)`} />
      <g stroke="#fff" strokeWidth="3.6" strokeLinecap="round">
        <line x1="10.8" y1="24.2" x2="24.2" y2="10.8" />
        <line x1="15.4" y1="26.7" x2="28.8" y2="13.3" opacity="0.85" />
        <line x1="20" y1="29.2" x2="29.2" y2="20" opacity="0.7" />
      </g>
    </svg>
  )
}

export default function Logo({ size = 32, showName = true, className = '' }) {
  return (
    <span className={`logo ${className}`}>
      <LogoMark size={size} />
      {showName && <span className="logo-name">Slick</span>}
    </span>
  )
}
