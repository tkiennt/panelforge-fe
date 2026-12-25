import React, { useMemo } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ScriptVersionRow } from '@/services/chapter.service';
import { rowLineId } from '@/shared/features/script-versions/versionDiff';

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
 * Màn xem kịch bản thống nhất dùng khung mực vuông và token studio-* để đồng bộ sáng/tối.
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
      <p className='text-xs text-studio-ink-muted'>
        {emptyText ?? t('production.scriptTab.noScriptAvailable', 'Chưa có nội dung kịch bản.')}
      </p>
    );
  }

  return (
    <div
      data-testid='unified-script-reader'
      className='border border-studio-ink bg-studio-paper-pure px-5 py-6 text-[14px] leading-relaxed text-studio-ink sm:px-8'
    >
      {pages.map(({ pageNumber, panels }, pageIdx) => (
        <section
          key={pageNumber}
          className={cn(pageIdx > 0 && 'mt-10 border-t-2 border-studio-line pt-4')}
        >
          {showPageHeaders && (
            <div className='mb-3 flex items-baseline justify-between gap-2'>
              <h3 className='text-base font-extrabold uppercase tracking-wider text-studio-ink'>
                {t('production.scriptTab.pageHeading', { page: pageNumber }, `Trang ${pageNumber}`)}
              </h3>
              <span className='text-xs font-medium text-studio-ink-muted'>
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
                  panelIdx > 0 && 'mt-5 border-t border-dashed border-studio-line-soft pt-3.5',
                )}
              >
                {panelNumber > 0 && (
                  <h4 className='text-sm font-extrabold uppercase tracking-wide text-studio-ink'>
                    {t(
                      'production.lettererScript.panel',
                      { n: panelNumber },
                      `Khung ${panelNumber}`,
                    )}
                  </h4>
                )}

                <div className='mt-2 space-y-2'>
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
                          className='break-words text-studio-ink'
                        >
                          {row.text}
                        </p>
                      );
                    }

                    if (kind === 'sfx') {
                      return (
                        <div
                          key={row.key || `row-${pageNumber}-${panelNumber}-${idx}`}
                          className='grid grid-cols-1 items-baseline gap-x-4 sm:grid-cols-[10rem_minmax(0,1fr)]'
                        >
                          <span className='font-extrabold uppercase text-studio-accent-text'>
                            {t('production.lettererScript.kind.sfx', 'SFX')}:
                          </span>
                          <div className='flex min-w-0 flex-wrap items-baseline justify-between gap-2'>
                            <span className='break-words font-bold text-studio-accent-text'>
                              {row.text}
                            </span>
                            {showSfxPlacement && (
                              <span
                                className={cn(
                                  'shrink-0 text-xs font-medium',
                                  isPlaced ? 'text-studio-ink' : 'text-studio-ink-muted',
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
                          className='grid grid-cols-1 items-baseline gap-x-4 sm:grid-cols-[10rem_minmax(0,1fr)]'
                        >
                          <span className='font-bold uppercase text-studio-ink-muted'>
                            {t('production.lettererScript.kind.narration', 'Dẫn truyện')}:
                          </span>
                          <span className='break-words text-studio-ink'>{row.text}</span>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={row.key || `row-${pageNumber}-${panelNumber}-${idx}`}
                        className='grid grid-cols-1 items-baseline gap-x-4 sm:grid-cols-[10rem_minmax(0,1fr)]'
                      >
                        <div className='min-w-0 truncate'>
                          {charName ? (
                            onSelectCharacter ? (
                              <button
                                type='button'
                                onClick={() => onSelectCharacter(charName)}
                                className={cn(
                                  'focus-ring max-w-full cursor-pointer truncate text-left font-bold uppercase hover:underline',
                                  showWarning ? 'text-studio-danger' : 'text-studio-ink',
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
                              <span className='font-bold uppercase text-studio-ink'>
                                {charName}
                              </span>
                            )
                          ) : null}
                        </div>
                        <div className='break-words text-studio-ink'>{row.text}</div>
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
