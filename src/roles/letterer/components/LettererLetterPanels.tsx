import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { useToast } from '@/shared/context/ToastContext';
import type { PageDto } from '@/services/page.service';
import type { BibleEntryDto } from '@/services/bible.service';
import { Tabs } from '@/shared/ui/Tabs';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Skeleton } from '@/shared/ui/Skeleton';
import { toCategoryKey } from '@/shared/features/production/bibleCategory';
import { LetteringScriptPanel } from '@/shared/features/lettering/LetteringScriptPanel';
import {
  pageLetteringProgress,
  suggestBalloonType,
} from '@/shared/features/lettering/letteringScript';
import type { ChapterPanelRef, ScriptLineItem } from '@/shared/features/lettering/types';
import type { LetteringDesk } from '@/shared/features/lettering/useLetteringDesk';
import {
  LettererChangeRequestList,
  type LettererCrItem,
} from '@/roles/letterer/components/LettererChangeRequestList';
import { LettererPropertyPanel } from '@/roles/letterer/components/LettererPropertyPanel';

export type LetterPanelTab = 'script' | 'props' | 'changes';

/** Quy tắc phong cách liên quan chữ / SFX (mock: lọc theo "SFX", "chữ"). */
const LETTERING_STYLE_HINT = /sfx|chữ|letter|font|balloon|bóng/i;

export interface LettererLetterPanelsProps {
  page: PageDto;
  chapterTitle?: string;
  seriesId: string;
  scriptLines: ScriptLineItem[];
  chapterPanels: ChapterPanelRef[];
  desk: LetteringDesk;
  dialogueTools?: React.ReactNode;
  readOnly: boolean;
  canUseAiShorten: boolean;
  originalLang: string;
  tab: LetterPanelTab;
  onTabChange: (tab: LetterPanelTab) => void;
  bibleEntries: BibleEntryDto[];
  changeRequests: LettererCrItem[];
  onOpenPage: (pageNumber: number | null | undefined) => void;
  onObjectChangeRequest?: (changeRequestId: string, reason: string) => Promise<void>;
  onResubmitChangeRequest: (item: LettererCrItem) => Promise<void> | void;
  isResubmitting: boolean;
  /** Lỗi nguồn kịch bản / Bible / dàn nhân vật, hiện ở tab Thoại & SFX. */
  scriptAlerts?: React.ReactNode;
  isScriptLoading?: boolean;
}

/** Cột phải chế độ Đặt chữ (L09–L11): Thoại & SFX · Thuộc tính · Sửa đổi. */
export const LettererLetterPanels: React.FC<LettererLetterPanelsProps> = ({
  page,
  chapterTitle,
  seriesId,
  scriptLines,
  chapterPanels,
  desk,
  dialogueTools,
  readOnly,
  canUseAiShorten,
  originalLang,
  tab,
  onTabChange,
  bibleEntries,
  changeRequests,
  onOpenPage,
  onObjectChangeRequest,
  onResubmitChangeRequest,
  isResubmitting,
  scriptAlerts,
  isScriptLoading = false,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const { balloons, selectedBalloon } = desk;
  const deskRef = useRef(desk);
  deskRef.current = desk;
  const stayOnTabRef = useRef(false);
  const [placing, setPlacing] = useState<'sfx' | 'all' | null>(null);
  const [selectAfterPlaceLineId, setSelectAfterPlaceLineId] = useState<string | null>(null);

  useEffect(() => {
    if (!balloons.selectedElementId) return;
    if (stayOnTabRef.current) {
      stayOnTabRef.current = false;
      return;
    }
    onTabChange('props');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [balloons.selectedElementId]);

  const pageProgress = useMemo(
    () => pageLetteringProgress(page, scriptLines, balloons.pageElements),
    [page, scriptLines, balloons.pageElements],
  );
  const pageLines = pageProgress.lines.map((line) => ({ line, ...suggestBalloonType(line) }));
  const placedCount = pageProgress.placed;
  const unplacedSfx = pageLines.filter(
    (x) => x.type === 'SOUND_EFFECT' && !pageProgress.placedIds.has(x.line.id),
  );

  useEffect(() => {
    if (!selectAfterPlaceLineId) return;
    const placed = balloons.pageElements.find(
      (el) =>
        el.scriptLineId === selectAfterPlaceLineId && !balloons.pendingElementIds.has(el.elementId),
    );
    if (!placed) return;
    setSelectAfterPlaceLineId(null);
    balloons.setSelectedElementId(placed.elementId);
  }, [selectAfterPlaceLineId, balloons]);

  const unplacedLines = pageLines.filter((x) => !pageProgress.placedIds.has(x.line.id));

  /**
   * Đặt hàng loạt dòng kịch bản chưa có chữ (SFX, hoặc cả lớp chữ: thoại / suy nghĩ / dẫn truyện / SFX). Vị trí, cỡ bóng, đuôi bóng và
   * kiểu SFX lấy theo luật đặt bóng sẵn có; người đặt chữ kéo chỉnh sau. Dừng ở lỗi đầu tiên (vd 409) và báo số đã đặt.
   */
  const placeLines = async (items: typeof pageLines, kind: 'sfx' | 'all') => {
    if (items.length === 0) return;
    setPlacing(kind);
    let successCount = 0;
    let stopReason = '';
    let firstLineId: string | null = null;
    try {
      for (const { line, type } of items) {
        const res = await deskRef.current.balloons.addElement(type, line, { suppressToast: true });
        if (res && !res.ok) {
          stopReason = res.error || '';
          break;
        }
        if (!firstLineId) firstLineId = line.id;
        successCount += 1;
      }
    } finally {
      setPlacing(null);
    }
    const resultMsg = t(
      kind === 'sfx'
        ? 'production.lettererDesk.placedSfxResult'
        : 'production.lettererDesk.placedAllResult',
      { count: successCount, total: items.length },
    );
    if (stopReason) {
      toast.warning(resultMsg, stopReason);
    } else {
      toast.success(resultMsg, '');
    }
    if (firstLineId && successCount > 0) {
      setSelectAfterPlaceLineId(firstLineId);
      onTabChange('props');
    }
  };

  const letteringNotes = useMemo(
    () =>
      bibleEntries.filter((entry) => {
        const key = toCategoryKey(entry.category);
        if (key === 'term') return true;
        return (
          key === 'style' &&
          LETTERING_STYLE_HINT.test(`${entry.name} ${entry.subtitle ?? ''} ${entry.description}`)
        );
      }),
    [bibleEntries],
  );

  const pageChangeRequests = useMemo(
    () => changeRequests.filter((cr) => cr.pageNumber == null || cr.pageNumber === page.pageNumber),
    [changeRequests, page.pageNumber],
  );
  const openChangeCount = pageChangeRequests.filter((cr) => cr.state !== 'closed').length;

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <Tabs
        className='shrink-0 border-b border-studio-line-soft/80 px-2 v3:gap-3 v3:[&_[role=tab]]:text-xs'
        aria-label={t('production.lettererDesk.panelsAria', 'Bảng đặt chữ')}
        value={tab}
        onChange={(id) => onTabChange(id as LetterPanelTab)}
        items={[
          {
            id: 'script',
            label: t('production.lettererDesk.tabs.script', 'Thoại & SFX'),
            count: `${placedCount}/${pageLines.length}`,
          },
          { id: 'props', label: t('production.lettererDesk.tabs.props', 'Thuộc tính') },
          {
            id: 'changes',
            label: t('production.lettererDesk.tabs.changes', 'Sửa đổi'),
            count: openChangeCount > 0 ? openChangeCount : undefined,
          },
        ]}
      />
      <div className='min-h-0 flex-1 overflow-y-auto'>
        {tab === 'script' && (
          <>
            {scriptAlerts && <div className='space-y-2 p-3 pb-0'>{scriptAlerts}</div>}
            {!readOnly && unplacedLines.length > unplacedSfx.length && (
              <div className='p-3 pb-0'>
                <Button
                  size='sm'
                  variant='secondary'
                  className='w-full'
                  loading={placing === 'all'}
                  disabled={placing !== null}
                  data-testid='letterer-place-all'
                  onClick={() => void placeLines(unplacedLines, 'all')}
                >
                  {t('production.lettererDesk.placeAll', { count: unplacedLines.length })}
                </Button>
              </div>
            )}
            {!readOnly && unplacedSfx.length > 0 && (
              <div className='p-3 pb-0'>
                <Button
                  size='sm'
                  variant='secondary'
                  className='w-full'
                  loading={placing === 'sfx'}
                  disabled={placing !== null}
                  data-testid='letterer-place-sfx'
                  onClick={() => void placeLines(unplacedSfx, 'sfx')}
                >
                  {t(
                    'production.lettererDesk.placeSfx',
                    { count: unplacedSfx.length },
                    `Đặt ${unplacedSfx.length} SFX từ kịch bản`,
                  )}
                </Button>
              </div>
            )}
            {isScriptLoading ? (
              <div className='space-y-2 p-3'>
                <Skeleton className='h-8 w-full rounded-lg' />
                <Skeleton className='h-24 w-full rounded-lg' />
              </div>
            ) : (
              <LetteringScriptPanel
                chapterTitle={chapterTitle}
                scriptLines={scriptLines}
                chapterPanels={chapterPanels}
                activePageNumber={page.pageNumber}
                pageId={page.id}
                strictPageScope
                elements={balloons.pageElements}
                headerSlot={dialogueTools}
                selectedElementId={balloons.selectedElementId}
                pendingElementIds={balloons.pendingElementIds}
                onSelectElementId={(id) => {
                  stayOnTabRef.current = id !== balloons.selectedElementId;
                  balloons.setSelectedElementId(id);
                }}
                onAddElement={(type, line) => {
                  stayOnTabRef.current = true;
                  void balloons.addElement(type, line);
                }}
                onRemoveElement={(id) => void balloons.deleteElement(id)}
                onOpenLine={() => onTabChange('props')}
                linkedScriptLineIds={desk.linkedScriptLineIds}
                originalLang={originalLang}
                activeLang={originalLang}
                readOnly={readOnly}
                scrollable={false}
              />
            )}
            {letteringNotes.length > 0 && (
              <details className='mx-3 mb-3 rounded-lg border border-studio-line-soft/80 bg-studio-paper-pure px-3 py-2 text-xs'>
                <summary className='cursor-pointer text-studio-ink-muted'>
                  <span className='font-semibold'>
                    {t('production.lettererDesk.notesTitle', 'Lưu ý chữ')}
                  </span>{' '}
                  <span className='text-studio-ink-subtle'>
                    {t('production.lettererDesk.notesSource', 'từ Series Bible')}
                  </span>
                </summary>
                <ul className='mt-2 space-y-1.5'>
                  {letteringNotes.map((entry) => (
                    <li key={entry.id} className='border-l-2 border-studio-line-soft pl-2'>
                      <p className='font-semibold text-studio-ink'>{entry.name}</p>
                      {entry.description && (
                        <p className='text-studio-ink-muted'>{entry.description}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
        {tab === 'props' &&
          (selectedBalloon ? (
            <LettererPropertyPanel
              element={selectedBalloon}
              scriptLine={desk.selectedScriptLine}
              originalLang={originalLang}
              readOnly={readOnly}
              canUseAiShorten={canUseAiShorten}
              seriesId={seriesId}
              pageId={page.id}
              pageHeight={page.heightPx || 1800}
              keepOutCollision={desk.selectedKeepOutCollision}
              sfxEdgeGap={desk.selectedSfxEdgeGap}
              onClose={() => balloons.setSelectedElementId(null)}
              onCommitText={(text) => balloons.updateElementText(selectedBalloon.elementId, text)}
              onSyncScriptText={() => balloons.syncElementText(selectedBalloon.elementId)}
              onChangeStyle={(patch) =>
                balloons.updateElementStyle(selectedBalloon.elementId, patch)
              }
              onRotate={(deg) => void balloons.rotateElement(selectedBalloon.elementId, deg)}
              onPlaceInPanel={desk.placeSelectedBalloonInPanel}
              onFitBalloon={() => void balloons.fitElementToText(selectedBalloon.elementId)}
              onDelete={() => balloons.deleteElement(selectedBalloon.elementId)}
              onSuggestPosition={desk.suggestSelectedBalloonPosition}
              onReloadPage={desk.reloadPage}
              onApplySfxToPage={(scope) =>
                balloons.applySfxStyleToPage(selectedBalloon.elementId, scope)
              }
            />
          ) : (
            <EmptyState
              title={t(
                'production.lettererDesk.noSelection',
                'Bấm một bóng trên trang hoặc một dòng ở tab Thoại & SFX để chỉnh.',
              )}
            />
          ))}
        {tab === 'changes' && (
          <div className='p-3'>
            <LettererChangeRequestList
              items={pageChangeRequests}
              onOpenPage={onOpenPage}
              onObject={onObjectChangeRequest}
              onResubmit={onResubmitChangeRequest}
              isResubmitting={isResubmitting}
              emptyText={t(
                'production.lettererDesk.noChangeRequests',
                'Không có yêu cầu sửa cho trang này.',
              )}
            />
          </div>
        )}
      </div>
    </div>
  );
};
