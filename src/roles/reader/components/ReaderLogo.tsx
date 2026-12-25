import React from 'react';

interface ReaderLogoProps {
  className?: string;
}

/** Logo chữ PANELFORGE trên thanh đọc chương; màu lấy từ `styles/tokens/reader-chapter.css`. */
export const ReaderLogo: React.FC<ReaderLogoProps> = ({ className }) => {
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
      <rect x='4' y='10' width='68' height='68' rx='16' fill='var(--chapter-logo-mark)' />
      <g transform='translate(13 19) scale(2.1)'>
        <path
          d='M3.5 5.2c2.7-1.1 5.4-.9 7.6.7v13.2c-2.2-1.4-4.9-1.6-7.6-.6z M20.5 5.2c-2.7-1.1-5.4-.9-7.6.7v13.2c2.2-1.4 4.9-1.6 7.6-.6z'
          fill='var(--chapter-fg)'
        />
      </g>
      <text x='88' y='66' fill='var(--chapter-fg)' style={text}>
        PANEL
      </text>
      <text x='214' y='66' fill='var(--chapter-logo-accent)' style={text}>
        FORGE
      </text>
      <path
        d='M216 72 Q264 86 352 70'
        stroke='var(--chapter-logo-accent)'
        strokeWidth='6'
        fill='none'
        strokeLinecap='round'
      />
    </svg>
  );
};
