import { useId, type ComponentProps, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { BRUSH, FRAME, LINE } from './inkPaths';

const art = {
  className: 'ink-art',
  preserveAspectRatio: 'none',
  'aria-hidden': true,
  focusable: false,
} as const;

/** Vệt cọ làm nền; `ink` là mực đen cháy dần sang cam ở đuôi, ló nhẹ vệt cam bên dưới. */
export function InkBrush({ tone, compact }: { tone: 'flame' | 'ink'; compact?: boolean }) {
  const burn = `ink-burn-${useId().replace(/\W/g, '')}`;
  return (
    <svg {...art} viewBox='0 0 200 56'>
      {tone === 'flame' ? (
        <path className='flame' d={BRUSH.flame} />
      ) : (
        <>
          <defs>
            <linearGradient id={burn}>
              <stop offset='65%' stopColor='#141414' />
              <stop offset='88%' stopColor='#5C220B' />
              <stop offset='100%' stopColor='#C84B11' />
            </linearGradient>
          </defs>
          <path className='flame' d={BRUSH.under} transform='translate(2.6 3)' opacity='0.85' />
          <path className='flame' d={compact ? BRUSH.dot : BRUSH.drops} />
          <path d={BRUSH.ink} fill={`url(#${burn})`} />
          <g fill='none' stroke='#D95B16' strokeLinecap='round' opacity='0.35'>
            <path d='M62 48.4Q112 46.8 150 45.4T191 40.6' strokeWidth='1.8' />
            <path d='M128 43.4Q164 41.6 192 33.4' strokeWidth='1.1' />
          </g>
        </>
      )}
    </svg>
  );
}

/** Khung viền bút mực: một nét chính dày mỏng không đều và một nét phác mảnh. */
export function InkFrame({ shape = 'mid' }: { shape?: keyof typeof FRAME }) {
  const { box, paper, line, sketch } = FRAME[shape];
  return (
    <svg {...art} viewBox={box}>
      <path className='paper' d={paper} />
      <path className='pen' fillRule='evenodd' d={line} />
      <path className='pen' d={sketch} />
    </svg>
  );
}

/** Nét gạch chân, hiện khi rê chuột hoặc chọn bằng bàn phím. */
export function InkUnderline() {
  return (
    <svg {...art} className='ink-line' viewBox='0 0 100 9'>
      <path d={LINE} />
    </svg>
  );
}

interface BrushButtonProps extends ComponentProps<typeof Link> {
  tone?: 'flame' | 'ink' | 'framed';
  /** Bản gọn cho thanh điều hướng. */
  compact?: boolean;
}
export function BrushButton({ tone = 'flame', compact, children, ...link }: BrushButtonProps) {
  return (
    <Link {...link} className={`btn ${tone}${compact ? ' small' : ''}`}>
      {tone === 'framed' ? <InkFrame /> : <InkBrush tone={tone} compact={compact} />}
      {children}
    </Link>
  );
}

interface InkSearchInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  children?: ReactNode;
}
export function InkSearchInput({
  label,
  value,
  onChange,
  onSubmit,
  children,
}: InkSearchInputProps) {
  return (
    <form
      role='search'
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <InkFrame shape='wide' />
      <Search />
      <input
        type='search'
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        aria-label={label}
      />
      {children}
    </form>
  );
}
