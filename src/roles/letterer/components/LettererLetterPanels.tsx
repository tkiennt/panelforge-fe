import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Wand2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useToast } from '@/shared/context/ToastContext';
import type { PageDto } from '@/services/page.service';
import type { BibleEntryDto } from '@/services/bible.service';
import { Button } from '@/shared/ui/Button';
import { Skeleton } from '@/shared/ui/Skeleton';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { toCategoryKey } from '@/shared/features/production/bibleCategory';
import {
  pageLetteringProgress,
  suggestBalloonType,
} from '@/shared/features/lettering/letteringScript';
import type { ScriptLineItem } from '@/shared/features/lettering/types';
import type { LetteringDesk } from '@/shared/features/lettering/useLetteringDesk';
import {
  LettererChangeRequestList,
  type LettererCrItem,
} from '@/roles/letterer/components/LettererChangeRequestList';
import { LettererPropertyPanel } from '@/roles/letterer/components/LettererPropertyPanel';
import { LettererScriptList } from '@/roles/letterer/components/LettererScriptList';

/** `script`: danh sách thoại; `props`: thuộc tính của bóng đang chọn. */
export type LetterPanelTab = 'script' | 'props';

/** Quy tắc phong cách liên quan chữ / SFX (mock: lọc theo "SFX", "chữ"). */
const LETTERING_STYLE_HINT = /sfx|chữ|letter|font|balloon|bóng/i;

export interface LettererLetterPanelsProps {
  page: PageDto;
  seriesId: string;
  scriptLines: ScriptLineItem[];
  desk: LetteringDesk;
  readOnly: boolean;
  canUseAiShorten: boolean;
  originalLang: string;
  tab: LetterPanelTab;
  onTabChange: (tab: LetterPanelTab) => void;
  bibleEntries: BibleEntryDto[];
  changeRequests: LettererCrItem[];
  /** Bóng nằm trong vùng Editor trả sửa. */
  flaggedElementIds?: ReadonlySet<string>;
  onDragLine?: (line: ScriptLineItem | null) => void;
  onOpenPage: (pageNumber: number | null | undefined) => void;
  onObjectChangeRequest?: (changeRequestId: string, reason: string) => Promise<void>;
  onResubmitChangeRequest: (item: LettererCrItem) => Promise<void> | void;
  isResubmitting: boolean;
  /** Lỗi nguồn kịch bản / Bible / dàn nhân vật, hiện trên danh sách thoại. */
  scriptAlerts?: React.ReactNode;
  isScriptLoading?: boolean;
}

/** Cột phải chế độ Đặt chữ: danh sách thoại, chọn bóng thì đổi sang thuộc tính; yêu cầu sửa ghim trên cùng. */
export const LettererLetterPanels: React.FC<LettererLetterPanelsProps> = ({
  page,
  seriesId,
  scriptLines,
  desk,
  readOnly,
  canUseAiShorten,
  originalLang,
  tab,
  onTabChange,
  bibleEntries,
  changeRequests,
  flaggedElementIds,
  onDragLine,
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
    if (!balloons.selectedElementId) {
      onTabChange('script');
      return;
    }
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
  const openChangeRequests = pageChangeRequests.filter((cr) => cr.state !== 'closed');
  const closedChangeRequests = pageChangeRequests.filter((cr) => cr.state === 'closed');

  const orderedElements = useMemo(
    () =>
      [...balloons.pageElements].sort(
        (a, b) => (a.readingOrder ?? Infinity) - (b.readingOrder ?? Infinity) || a.y - b.y,
      ),
    [balloons.pageElements],
  );
  const selectedIndex = selectedBalloon
    ? orderedElements.findIndex((el) => el.elementId === selectedBalloon.elementId)
    : -1;
  const stepBalloon = (step: 1 | -1) => {
    const next = orderedElements[selectedIndex + step];
    if (next) balloons.setSelectedElementId(next.elementId);
  };
  const collidingCount = desk.collidingElementIds.size;
  const showProps = tab === 'props' && Boolean(selectedBalloon);

  const changeRequestList = (items: LettererCrItem[]) => (
    <LettererChangeRequestList
      items={items}
      onOpenPage={onOpenPage}
      onObject={onObjectChangeRequest}
      onResubmit={onResubmitChangeRequest}
      isResubmitting={isResubmitting}
    />
  );

  if (showProps && selectedBalloon) {
    return (
      <div className='flex min-h-0 flex-col'>
        <div className='sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-studio-line-soft bg-studio-paper-pure px-3 py-2'>
          <Button
            size='sm'
            variant='ghost'
            data-testid='letterer-back-to-lines'
            leadingIcon={<ChevronLeft className='h-4 w-4' aria-hidden='true' />}
            onClick={() => balloons.setSelectedElementId(null)}
          >
            {t('production.lettererDesk.backToList')}
          </Button>
          <div className='flex items-center gap-1'>
            <Button
              size='icon'
              variant='ghost'
              aria-label={t('production.lettererDesk.prevBalloon')}
              title={t('production.lettererDesk.prevBalloon')}
              disabled={selectedIndex <= 0}
              onClick={() => stepBalloon(-1)}
            >
              <ChevronLeft className='h-4 w-4' aria-hidden='true' />
            </Button>
            <Button
              size='icon'
              variant='ghost'
              aria-label={t('production.lettererDesk.nextBalloon')}
              title={t('production.lettererDesk.nextBalloon')}
              disabled={selectedIndex < 0 || selectedIndex >= orderedElements.length - 1}
              onClick={() => stepBalloon(1)}
            >
              <ChevronRight className='h-4 w-4' aria-hidden='true' />
            </Button>
          </div>
        </div>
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
          onCommitText={(text) => balloons.updateElementText(selectedBalloon.elementId, text)}
          onSyncScriptText={() => balloons.syncElementText(selectedBalloon.elementId)}
          onChangeStyle={(patch) => balloons.updateElementStyle(selectedBalloon.elementId, patch)}
          onRotate={(deg) => void balloons.rotateElement(selectedBalloon.elementId, deg)}
          onPlaceInPanel={desk.placeSelectedBalloonInPanel}
          onDelete={() => balloons.deleteElement(selectedBalloon.elementId)}
          onSuggestPosition={desk.suggestSelectedBalloonPosition}
          onReloadPage={desk.reloadPage}
          onApplySfxToPage={(scope) =>
            balloons.applySfxStyleToPage(selectedBalloon.elementId, scope)
          }
        />
      </div>
    );
  }

  return (
    <div>
      {openChangeRequests.length > 0 && (
        <div data-testid='letterer-open-changes' className='p-4 pb-0'>
          {changeRequestList(openChangeRequests)}
        </div>
      )}
      {scriptAlerts && <div className='space-y-2 p-4 pb-0'>{scriptAlerts}</div>}
      {!readOnly && collidingCount > 0 && (
        <div
          className={cn(
            'mx-4 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium',
            toneTokens.warn.chip,
          )}
        >
          {t('production.lettererDesk.collisionNotice', { count: collidingCount })}
          <Button
            size='sm'
            variant='secondary'
            data-testid='letterer-suggest-page-positions'
            leadingIcon={<Wand2 className='h-3.5 w-3.5' aria-hidden='true' />}
            onClick={() => void desk.suggestPagePositions()}
          >
            {t('production.lettererDesk.suggestPosition')}
          </Button>
        </div>
      )}
      {isScriptLoading ? (
        <div className='space-y-2 p-4'>
          <Skeleton className='h-8 w-full rounded-lg' />
          <Skeleton className='h-24 w-full rounded-lg' />
        </div>
      ) : (
        <LettererScriptList
          key={page.id}
          page={page}
          scriptLines={scriptLines}
          elements={balloons.pageElements}
          selectedElementId={balloons.selectedElementId}
          linkedScriptLineIds={desk.linkedScriptLineIds}
          flaggedElementIds={flaggedElementIds}
          readOnly={readOnly}
          onOpen={(id) => {
            balloons.setSelectedElementId(id);
            onTabChange('props');
          }}
          onPlace={(type, line) => {
            stayOnTabRef.current = Boolean(line);
            void balloons.addElement(type, line);
          }}
          onRemove={(id) => void balloons.deleteElement(id)}
          onDragLine={onDragLine}
          placeActions={
            readOnly ? undefined : (
              <div className='flex flex-wrap items-center gap-1.5'>
                {unplacedSfx.length > 0 && (
                  <Button
                    size='sm'
                    variant='secondary'
                    loading={placing === 'sfx'}
                    disabled={placing !== null}
                    data-testid='letterer-place-sfx'
                    onClick={() => void placeLines(unplacedSfx, 'sfx')}
                  >
                    {t('production.lettererDesk.placeSfx', { count: unplacedSfx.length })}
                  </Button>
                )}
                {unplacedLines.length > unplacedSfx.length && (
                  <Button
                    size='sm'
                    variant={openChangeRequests.length > 0 ? 'secondary' : 'primary'}
                    loading={placing === 'all'}
                    disabled={placing !== null}
                    data-testid='letterer-place-all'
                    onClick={() => void placeLines(unplacedLines, 'all')}
                  >
                    {t('production.lettererDesk.placeAll', { count: unplacedLines.length })}
                  </Button>
                )}
              </div>
            )
          }
        />
      )}
      {letteringNotes.length > 0 && (
        <details className='mx-4 mb-4 border-t border-studio-line-soft pt-3 text-xs'>
          <summary className='cursor-pointer text-studio-ink-muted'>
            <span className='font-semibold'>{t('production.lettererDesk.notesTitle')}</span>{' '}
            <span className='text-studio-ink-subtle'>
              {t('production.lettererDesk.notesSource')}
            </span>
          </summary>
          <ul className='mt-2 space-y-2'>
            {letteringNotes.map((entry) => (
              <li key={entry.id}>
                <p className='font-semibold text-studio-ink'>{entry.name}</p>
                {entry.description && <p className='text-studio-ink-muted'>{entry.description}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {closedChangeRequests.length > 0 && (
        <details className='mx-4 mb-4 border-t border-studio-line-soft pt-3 text-xs'>
          <summary className='cursor-pointer font-semibold text-studio-ink-muted'>
            {t('production.lettererDesk.closedChanges', { count: closedChangeRequests.length })}
          </summary>
          <div className='mt-2'>{changeRequestList(closedChangeRequests)}</div>
        </details>
      )}
    </div>
  );
};
