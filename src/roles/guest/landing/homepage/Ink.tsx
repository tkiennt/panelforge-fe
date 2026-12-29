import { type ComponentProps, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { BRUSH, FRAME, LINE } from './inkPaths';

const art = {
  className: 'ink-art',
  preserveAspectRatio: 'none',
  'aria-hidden': true,
  focusable: false,
} as const;

/** Vệt cọ cam dùng chung. Chỉ nút Studio ở hero dùng `WetInkButton`. */
export function InkBrush() {
  return (
    <svg {...art} viewBox='0 0 200 56'>
      <path className='flame' d={BRUSH.flame} />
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
  tone?: 'flame' | 'framed';
}
export function BrushButton({ tone = 'flame', children, ...link }: BrushButtonProps) {
  return (
    <Link {...link} className={`btn ${tone}`}>
      {tone === 'framed' ? <InkFrame /> : <InkBrush />}
      {children}
    </Link>
  );
}

/** Gợi ý chỉ mở khi ô tìm có focus, nên bỏ focus là đóng. */
const leaveSearch = () => (document.activeElement as HTMLElement | null)?.blur();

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
        leaveSearch();
        onSubmit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') leaveSearch();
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
      {children && <div className='matches'>{children}</div>}
    </form>
  );
}
