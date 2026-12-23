import React from 'react';

interface ReaderLogoProps {
  /** `dark`: chữ sáng cho nền tối (thanh đọc chương). */
  variant?: 'light' | 'dark';
  className?: string;
}

/** Logo chữ PANELFORGE của khu độc giả (mẫu Redesign). */
export const ReaderLogo: React.FC<ReaderLogoProps> = ({ variant = 'light', className }) => {
  const dark = variant === 'dark';
  const accent = dark ? '#8FB0FF' : '#2F6BFF';
  const text = {
    fontFamily: "'Inter', system-ui, sans-serif",
    fontSize: '56px',
    fontWeight: 900,
    letterSpacing: '1px',
  };
  return (
    <svg
      xmlns='http://www.w3.org/2000/svg'
      viewBox='0 0 360 88'
      className={className}
      aria-hidden='true'
      focusable='false'
    >
      <rect x='4' y='10' width='68' height='68' rx='16' fill='#2F6BFF' />
      <g transform='translate(13 19) scale(2.1)'>
        <path
          d='M3.5 5.2c2.7-1.1 5.4-.9 7.6.7v13.2c-2.2-1.4-4.9-1.6-7.6-.6z M20.5 5.2c-2.7-1.1-5.4-.9-7.6.7v13.2c2.2-1.4 4.9-1.6 7.6-.6z'
          fill='#FFFFFF'
        />
      </g>
      <text x='88' y='66' fill={dark ? '#FFFFFF' : '#18181B'} style={text}>
        PANEL
      </text>
      <text x='214' y='66' fill={accent} style={text}>
        FORGE
      </text>
      <path
        d='M216 72 Q264 86 352 70'
        stroke={accent}
        strokeWidth='6'
        fill='none'
        strokeLinecap='round'
      />
    </svg>
  );
};
