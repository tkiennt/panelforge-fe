import { useId } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import './wet-ink-button.css';

type InkProps = { compact?: boolean; children: string };
type ButtonProps = InkProps & Omit<LinkProps, 'children'>;

export function WetInkButton({ to, compact, children, className, ...link }: ButtonProps) {
  return (
    <Link {...link} to={to} className={['pf-wet-link', className].filter(Boolean).join(' ')}>
      <WetInk compact={compact}>{children}</WetInk>
    </Link>
  );
}

export function WetInk({ compact, children }: InkProps) {
  const id = 'pf-wet-' + useId().replace(/\W/g, '');
  const grain = 'url(#' + id + '-grain)';
  return (
    <span className={compact ? 'pf-wet pf-wet-compact' : 'pf-wet'}>
      <span className='pf-wet-bg' aria-hidden='true'>
        <span className='pf-wet-paint'>
          <svg className='pf-wet-noise' focusable='false'>
            <defs>
              <filter id={id + '-grain'} x='0' y='0' width='100%' height='100%'>
                <feTurbulence
                  type='fractalNoise'
                  baseFrequency='2.8'
                  numOctaves='3'
                  stitchTiles='stitch'
                />
                <feColorMatrix type='saturate' values='0' />
                <feComponentTransfer>
                  <feFuncA type='linear' slope='0' intercept='1' />
                </feComponentTransfer>
              </filter>
              <filter id={id + '-soak'} x='-12%' y='-40%' width='124%' height='180%'>
                <feTurbulence
                  type='fractalNoise'
                  baseFrequency='0.08 0.14'
                  numOctaves='2'
                  result='noise'
                />
                <feDisplacementMap
                  in='SourceGraphic'
                  in2='noise'
                  scale='1.5'
                  xChannelSelector='R'
                  yChannelSelector='G'
                  result='ink'
                />
                <feGaussianBlur in='ink' stdDeviation='.85' />
                <feComponentTransfer>
                  <feFuncA type='linear' slope='.4' />
                </feComponentTransfer>
                <feMerge>
                  <feMergeNode />
                  <feMergeNode in='ink' />
                </feMerge>
              </filter>
            </defs>
            <rect width='100%' height='100%' filter={grain} />
          </svg>
        </span>
      </span>
      <span className='pf-wet-content' style={{ filter: 'url(#' + id + '-soak)' }}>
        <svg
          className='pf-wet-nib'
          viewBox='0 0 24 24'
          aria-hidden='true'
          focusable='false'
          fill='none'
          stroke='currentColor'
          strokeWidth='1.35'
          strokeLinecap='round'
          strokeLinejoin='round'
        >
          <path d='M2.2 2.7Q8 5.4 16.4 6.6Q16.7 10.6 19.2 14.1L13.5 20Q10.1 17.2 5.8 16.6Q5.5 10.3 2.2 2.7Z' />
          <path d='M2.5 3L10 10.2M13.1 19.7L15.5 22L21.1 16.2L19 14M15 21.5L16 23M20.7 16L22.5 17.3' />
          <path d='M12.7 10.4C14.3 12.2 11.9 14.4 10.2 12.9C8.3 11.1 11 8.8 12.7 10.4Z' />
        </svg>
        <span className='pf-wet-label'>{children}</span>
      </span>
      <svg className='pf-wet-overlay' aria-hidden='true' focusable='false'>
        <rect width='100%' height='100%' filter={grain} />
      </svg>
    </span>
  );
}
