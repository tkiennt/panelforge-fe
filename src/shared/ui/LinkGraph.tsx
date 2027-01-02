import React, { useLayoutEffect, useState } from 'react';
import { cn } from '@/lib/utils';

export interface LinkEdge {
  from: string;
  to: string;
  /** Short text drawn at the middle of the line, e.g. beat letters. */
  label?: string;
  /** Nét đứt: liên kết dự kiến, chưa có thật. */
  dashed?: boolean;
  /** Stroke colour class of the line, e.g. the colour of a story thread. Default: accent. */
  strokeClass?: string;
}

export interface LinkNodeProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'onSelect'
> {
  /** Id the connector overlay looks up through `data-link-node`. */
  nodeId: string;
  selected?: boolean;
  /** Linked to the selected node. */
  related?: boolean;
  /** Something else is selected and this node is not linked to it. */
  dimmed?: boolean;
  onSelect: (nodeId: string) => void;
  /** Shown under the node while it is selected, on narrow screens only (no lines there). */
  links?: React.ReactNode;
}

/** A selectable node of a link board. Enter and Space select it (native button). */
export function LinkNode({
  nodeId,
  selected = false,
  related = false,
  dimmed = false,
  onSelect,
  links,
  className,
  children,
  ...props
}: LinkNodeProps) {
  return (
    // `relative` paints the opaque node above the connector lines that cross it.
    <div className='relative min-w-0'>
      <button
        type='button'
        data-link-node={nodeId}
        aria-pressed={selected}
        aria-expanded={links ? selected : undefined}
        onClick={() => onSelect(nodeId)}
        className={cn(
          'w-full min-w-0 rounded-lg border bg-studio-paper-pure px-3 py-2 text-left text-sm text-studio-ink transition-colors hover:bg-studio-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-focus-ring',
          selected
            ? 'border-studio-accent ring-1 ring-studio-accent'
            : related
              ? 'border-studio-accent-border bg-studio-accent-soft'
              : 'border-studio-line',
          className,
        )}
        {...props}
      >
        <span className={cn('block min-w-0 transition-opacity', dimmed && 'opacity-50')}>
          {children}
        </span>
      </button>
      {selected && links && <div className='mt-1 px-1 md:hidden'>{links}</div>}
    </div>
  );
}

interface Path {
  key: string;
  d: string;
  x: number;
  y: number;
  label?: string;
  dashed?: boolean;
  strokeClass?: string;
}

/**
 * Absolutely positioned SVG drawing `edges` between `LinkNode`s inside `containerRef`.
 * The container must be `relative`. Hidden below `md` and from assistive technology.
 */
export function LinkConnectors({
  containerRef,
  edges,
}: {
  containerRef: React.RefObject<HTMLElement | null>;
  edges: LinkEdge[];
}) {
  const [paths, setPaths] = useState<Path[]>([]);
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      const box = container.getBoundingClientRect();
      const nodes = new Map(
        Array.from(container.querySelectorAll<HTMLElement>('[data-link-node]'), (el) => [
          el.dataset.linkNode,
          el,
        ]),
      );
      const rect = (id: string) => nodes.get(id)?.getBoundingClientRect();
      setPaths(
        edges.flatMap(({ from, to, label, dashed, strokeClass }) => {
          const a = rect(from);
          const b = rect(to);
          if (!a || !b) return [];
          const ay = a.top + a.height / 2 - box.top;
          const by = b.top + b.height / 2 - box.top;
          let d: string;
          let x: number;
          if (a.right <= b.left || b.right <= a.left) {
            const [l, r, ly, ry] = a.right <= b.left ? [a, b, ay, by] : [b, a, by, ay];
            const x1 = l.right - box.left;
            const x2 = r.left - box.left;
            const mid = (x1 + x2) / 2;
            d = `M${x1},${ly} C${mid},${ly} ${mid},${ry} ${x2},${ry}`;
            x = mid;
          } else {
            // Same column: bow out to the left of both nodes.
            const left = Math.min(a.left, b.left) - box.left;
            x = left - 16;
            d = `M${left},${ay} C${x},${ay} ${x},${by} ${left},${by}`;
          }
          return [{ key: `${from}|${to}`, d, x, y: (ay + by) / 2, label, dashed, strokeClass }];
        }),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef, edges]);
  return (
    <svg
      aria-hidden='true'
      data-link-connectors=''
      className='pointer-events-none absolute inset-0 hidden size-full overflow-visible md:block'
    >
      {paths.map((path) => (
        <path
          key={path.key}
          d={path.d}
          fill='none'
          strokeWidth={1.5}
          strokeDasharray={path.dashed ? '4 3' : undefined}
          className={path.strokeClass ?? 'stroke-studio-accent'}
        />
      ))}
      {/* After every line, so no line crosses a label. */}
      {paths.map(
        (path) =>
          path.label && (
            <g key={path.key}>
              <rect
                x={path.x - (path.label.length * 8 + 12) / 2}
                y={path.y - 10}
                width={path.label.length * 8 + 12}
                height={20}
                rx={10}
                className={cn('fill-studio-paper-pure', path.strokeClass ?? 'stroke-studio-accent')}
              />
              <text
                x={path.x}
                y={path.y}
                textAnchor='middle'
                dominantBaseline='central'
                className='fill-studio-accent-text text-sm font-semibold'
              >
                {path.label}
              </text>
            </g>
          ),
      )}
    </svg>
  );
}
