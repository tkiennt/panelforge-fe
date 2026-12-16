import React, { useMemo } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ScriptVersionRow } from '@/services/chapter.service';
import { rowLineId } from '@/shared/features/script-versions/versionDiff';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';

export interface UnifiedScriptReaderProps {
  rows: ScriptVersionRow[];
  /** Hiện tiêu đề "TRANG N" (bật khi xem cả chương như ở tab Kịch bản Producer). */
  showPageHeaders?: boolean;
  /** Bấm tên nhân vật (vd mở Series Bible ở tab Producer). */
  onSelectCharacter?: (name: string) => void;
  /** Tên nhân vật viết thường chưa khớp Series Bible để hiện cảnh báo. */
  warningCharacterNames?: Set<string>;
  /** Các lineId đã đặt SFX trên trang (dùng ở tab Kịch bản Letterer). */
  placedLineIds?: Set<string>;
  showSfxPlacement?: boolean;
  /** Thông báo khi không có dòng nào. */
  emptyText?: string;
}

type LineKind = 'art' | 'sfx' | 'narration' | 'dialogue';

function classifyRow(row: ScriptVersionRow): LineKind | null {
  const t = (row.type || '').trim();
  if (t === 'page') return null;
  if (t === 'panel') return row.text?.trim() ? 'art' : null;
  if (t === 'Action' || t.toLowerCase() === 'action') return 'art';
  if (t === 'Sfx' || t.toLowerCase() === 'sfx') return 'sfx';
  if (t === 'Narration' || t.toLowerCase() === 'narration') return 'narration';
  if (
    t === 'Dialogue' ||
    t === 'Thought' ||
    t.toLowerCase() === 'dialogue' ||
    t.toLowerCase() === 'thought'
  ) {
    return 'dialogue';
  }
  return row.text?.trim() ? 'art' : null;
}

/**
 * Màn xem kịch bản thống nhất theo đúng định dạng trang giấy của Writer (`ScreenplayFlowEditor`):
 * TRANG N → KHUNG N (nét đứt) → Action toàn chiều rộng / Nhân vật (10rem in hoa) + Thoại / DẪN TRUYỆN / SFX (#EA580C).
 */
export const UnifiedScriptReader: React.FC<UnifiedScriptReaderProps> = ({
  rows,
  showPageHeaders = true,
  onSelectCharacter,
  warningCharacterNames,
  placedLineIds,
  showSfxPlacement = false,
  emptyText,
}) => {
  const { t } = useTranslation('production');

  const pages = useMemo(() => {
    const pageMap = new Map<
      number,
      Map<number, Array<{ row: ScriptVersionRow; kind: LineKind }>>
    >();
    for (const row of rows) {
      const kind = classifyRow(row);
      if (!kind) continue;
      const pNum = row.page > 0 ? row.page : 1;
      const kNum = row.panel > 0 ? row.panel : 0;
      let panels = pageMap.get(pNum);
      if (!panels) {
        panels = new Map();
        pageMap.set(pNum, panels);
      }
      const list = panels.get(kNum) ?? [];
      list.push({ row, kind });
      panels.set(kNum, list);
    }
    return [...pageMap.entries()]
      .sort(([a], [b]) => a - b)
      .map(([pageNumber, panels]) => ({
        pageNumber,
        panels: [...panels.entries()].sort(([a], [b]) => a - b),
      }));
  }, [rows]);

  if (pages.length === 0) {
    return (
      <p className='text-xs text-studio-ink-subtle dark:text-stone-400'>
        {emptyText ?? t('production.scriptTab.noScriptAvailable', 'Chưa có nội dung kịch bản.')}
      </p>
    );
  }

  return (
    <div
      data-testid='unified-script-reader'
      className='rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-studio-paper-pure shadow-xs px-6 sm:px-9 py-6 text-[14px] leading-relaxed text-[#18181B] dark:text-stone-100'
    >
      {pages.map(({ pageNumber, panels }, pageIdx) => (
        <section
          key={pageNumber}
          className={cn(
            pageIdx > 0 && 'mt-10 pt-4 border-t-2 border-[#D4CBBF] dark:border-stone-700',
          )}
        >
          {showPageHeaders && (
            <div className='flex items-baseline justify-between gap-2 mb-3'>
              <h3 className='font-extrabold text-base tracking-wider uppercase text-[#18181B] dark:text-stone-100'>
                {t('production.scriptTab.pageHeading', { page: pageNumber }, `Trang ${pageNumber}`)}
              </h3>
              <span className='text-xs font-medium text-stone-500 dark:text-stone-400'>
                {t(
                  'production.scriptTab.panelsCount',
                  { count: panels.length },
                  `${panels.length} khung`,
                )}
              </span>
            </div>
          )}

          <div>
            {panels.map(([panelNumber, items], panelIdx) => (
              <div
                key={`${pageNumber}-${panelNumber}`}
                className={cn(
                  panelIdx > 0 &&
                    'mt-5 pt-3.5 border-t border-dashed border-[#E7E5E4] dark:border-stone-800',
                )}
              >
                {panelNumber > 0 && (
                  <h4 className='font-extrabold text-sm tracking-wide uppercase text-[#18181B] dark:text-stone-100'>
                    {t(
                      'production.lettererScript.panel',
                      { n: panelNumber },
                      `Khung ${panelNumber}`,
                    )}
                  </h4>
                )}

                <div className='space-y-2 mt-2'>
                  {items.map(({ row, kind }, idx) => {
                    const charName = (row.label || '').trim();
                    const showWarning =
                      Boolean(charName) &&
                      Boolean(warningCharacterNames?.has(charName.toLowerCase()));
                    const lineId = rowLineId(row);
                    const isPlaced = lineId ? Boolean(placedLineIds?.has(lineId)) : false;

                    if (kind === 'art') {
                      return (
                        <p
                          key={row.key || `row-${pageNumber}-${panelNumber}-${idx}`}
                          className='text-[#18181B] dark:text-stone-200 break-words'
                        >
                          {row.text}
                        </p>
                      );
                    }

                    if (kind === 'sfx') {
                      return (
                        <div
                          key={row.key || `row-${pageNumber}-${panelNumber}-${idx}`}
                          className='grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 items-baseline'
                        >
                          <span className='font-extrabold uppercase text-[#EA580C]'>
                            {t('production.lettererScript.kind.sfx', 'SFX')}:
                          </span>
                          <div className='flex flex-wrap items-baseline justify-between gap-2 min-w-0'>
                            <span className='font-bold text-[#EA580C] break-words'>{row.text}</span>
                            {showSfxPlacement && (
                              <span
                                className={cn(
                                  'shrink-0 text-xs font-medium',
                                  isPlaced ? toneTokens.ok.text : 'text-studio-ink-subtle',
                                )}
                              >
                                {isPlaced
                                  ? t('production.lettererScript.placed', 'đã đặt trên trang')
                                  : t('production.lettererScript.notPlaced', 'chưa đặt')}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    }

                    if (kind === 'narration') {
                      return (
                        <div
                          key={row.key || `row-${pageNumber}-${panelNumber}-${idx}`}
                          className='grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 items-baseline'
                        >
                          <span className='font-bold uppercase text-stone-600 dark:text-stone-400'>
                            {t('production.lettererScript.kind.narration', 'Dẫn truyện')}:
                          </span>
                          <span className='text-[#18181B] dark:text-stone-200 break-words'>
                            {row.text}
                          </span>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={row.key || `row-${pageNumber}-${panelNumber}-${idx}`}
                        className='grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 items-baseline'
                      >
                        <div className='min-w-0 truncate'>
                          {charName ? (
                            onSelectCharacter ? (
                              <button
                                type='button'
                                onClick={() => onSelectCharacter(charName)}
                                className={cn(
                                  'font-bold uppercase text-left cursor-pointer hover:underline truncate max-w-full',
                                  showWarning
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-[#18181B] dark:text-stone-100',
                                )}
                                title={t(
                                  'production.scriptTab.viewInBibleTitle',
                                  { name: charName },
                                  `Xem ${charName} trong Series Bible`,
                                )}
                              >
                                {charName}
                                {showWarning && ' !'}
                              </button>
                            ) : (
                              <span className='font-bold uppercase text-[#18181B] dark:text-stone-100'>
                                {charName}
                              </span>
                            )
                          ) : null}
                        </div>
                        <div className='text-[#18181B] dark:text-stone-100 break-words'>
                          {row.text}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};
