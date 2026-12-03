import React, { useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { StoryboardLayout } from '@/services/aiAgents.service';
import { LineInfo } from './aiViewUtils';

const PAGE_W = 600;
const PAGE_H = 900; // tỉ lệ Page 1200×1800
const WEBTOON_W = 540;
const WEBTOON_H = 960; // tỉ lệ WebtoonLongstrip 1080×1920

/** Vẽ bố cục Storyboard: bbox page-normalized (0..1) → hình chữ nhật, số lớn = thứ tự đọc. */
export const LayoutPreview: React.FC<{
  layout: StoryboardLayout;
  lines: Record<string, LineInfo>;
  nameById: Record<string, string>;
}> = ({ layout, lines, nameById }) => {
  const { t } = useTranslation('features');
  const [pageIdx, setPageIdx] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const page = layout.pages[pageIdx] ?? layout.pages[0];
  if (!page) return null;
  const vertical = layout.readingDirection === 'Vertical';
  const rtl = layout.readingDirection === 'RightToLeft';
  const viewW = vertical ? WEBTOON_W : PAGE_W;
  const viewH = vertical ? WEBTOON_H : PAGE_H;
  const directionLabel = vertical
    ? t('aiAgents.layoutPreview.directionVertical')
    : rtl
      ? t('aiAgents.layoutPreview.directionRtl')
      : t('aiAgents.layoutPreview.directionLtr');

  return (
    <div className='flex flex-col gap-3 md:flex-row'>
      <div className='shrink-0'>
        {layout.pages.length > 1 && (
          <div className='mb-2 flex gap-1'>
            {layout.pages.map((p, i) => (
              <button
                key={p.pageNumber}
                type='button'
                onClick={() => setPageIdx(i)}
                className={`rounded border-[1.5px] border-[#171717] px-2 py-0.5 text-xs font-semibold ${
                  i === pageIdx ? 'bg-[#171717] text-white' : 'bg-studio-paper-pure'
                }`}
              >
                {t('aiAgents.layoutPreview.pageLabel', { page: p.pageNumber })}
              </button>
            ))}
          </div>
        )}
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className='w-[240px] rounded border-[1.5px] border-[#171717] bg-[#FFFDF8]'
          role='img'
          aria-label={t('aiAgents.layoutPreview.pageLayoutAria', { page: page.pageNumber })}
        >
          {page.panels.map((p) => {
            const x = p.bbox.x * viewW + 3;
            const y = p.bbox.y * viewH + 3;
            const w = p.bbox.w * viewW - 6;
            const h = p.bbox.h * viewH - 6;
            const active = hover === p.readingOrder;
            return (
              <g
                key={p.panelNumber}
                onMouseEnter={() => setHover(p.readingOrder)}
                onMouseLeave={() => setHover(null)}
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={4}
                  fill={active ? '#FED7AA' : '#FFF7ED'}
                  stroke='#171717'
                  strokeWidth={3}
                />
                <text
                  x={x + w / 2}
                  y={y + h / 2 + 22}
                  textAnchor='middle'
                  fontSize={Math.min(w, h) * 0.5}
                  fontWeight={800}
                  fill='#171717'
                  opacity={0.85}
                >
                  {p.readingOrder}
                </text>
                <text x={x + 8} y={y + 20} fontSize={15} fill='#525252'>
                  {p.camera
                    ? p.camera.length > 22
                      ? `${p.camera.slice(0, 21)}…`
                      : p.camera
                    : null}
                </text>
              </g>
            );
          })}
        </svg>
        <div className='mt-1 text-center text-xs font-semibold text-studio-ink-muted'>
          {t('aiAgents.layoutPreview.readingDirectionLabel', { direction: directionLabel })}
        </div>
      </div>

      <ul className='flex-1 space-y-2'>
        {[...page.panels]
          .sort((a, b) => a.readingOrder - b.readingOrder)
          .map((p) => (
            <li
              key={p.panelNumber}
              onMouseEnter={() => setHover(p.readingOrder)}
              onMouseLeave={() => setHover(null)}
              className={`rounded-lg border-[1.5px] p-2 text-xs ${
                hover === p.readingOrder
                  ? 'border-studio-accent bg-studio-accent-soft'
                  : 'border-studio-line-soft bg-studio-paper-pure'
              }`}
            >
              <div className='flex flex-wrap items-center gap-2'>
                <span className='flex h-5 w-5 items-center justify-center rounded-full bg-[#171717] text-xs font-bold text-white'>
                  {p.readingOrder}
                </span>
                <span className='font-semibold'>Panel {p.panelNumber}</span>
                <span className='rounded bg-[#EAE6DF] px-1.5 py-0.5 text-xs font-semibold'>
                  {p.camera}
                </span>
                <span className='font-mono text-xs text-studio-ink-subtle'>
                  bbox {p.bbox.x.toFixed(2)}, {p.bbox.y.toFixed(2)}, {p.bbox.w.toFixed(2)}×
                  {p.bbox.h.toFixed(2)}
                </span>
              </div>
              <p className='mt-1 text-[#404040]'>{p.description}</p>
              <div className='mt-1 flex flex-wrap gap-1'>
                {(p.sourceScriptLineIds || []).map((id) => (
                  <span
                    key={id}
                    title={lines[id]?.text}
                    className='rounded border border-studio-accent-border bg-studio-accent-soft px-1 text-xs text-studio-accent-text'
                  >
                    {t('aiAgents.layoutPreview.lineOrder', { order: lines[id]?.order ?? '?' })}
                  </span>
                ))}
                {(p.characterIds || []).map((id) => (
                  <span
                    key={id}
                    className='rounded border border-[#DDD6FE] bg-[#F5F3FF] px-1 text-xs text-[#6D28D9]'
                  >
                    {nameById[id] ?? t('aiAgents.layoutPreview.characterFallback')}
                  </span>
                ))}
              </div>
            </li>
          ))}
      </ul>
    </div>
  );
};
