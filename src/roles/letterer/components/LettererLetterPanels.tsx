import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import type { PageDto } from '@/services/page.service';
import { Tabs } from '@/shared/ui/Tabs';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Skeleton } from '@/shared/ui/Skeleton';
import { LetteringScriptPanel } from '@/shared/features/lettering/LetteringScriptPanel';
import { LetteringPropertyPanel } from '@/shared/features/lettering/LetteringPropertyPanel';
import { suggestBalloonType } from '@/shared/features/lettering/letteringScript';
import type { ChapterPanelRef, ScriptLineItem } from '@/shared/features/lettering/types';
import type { LetteringDesk } from '@/shared/features/lettering/useLetteringDesk';
import {
  LettererChangeRequestList,
  type LettererCrItem,
} from '@/roles/letterer/components/LettererChangeRequestList';

type PanelTab = 'script' | 'props' | 'changes';

export interface LettererLetterPanelsProps {
  page: PageDto;
  chapterTitle?: string;
  seriesId: string;
  scriptLines: ScriptLineItem[];
  chapterPanels: ChapterPanelRef[];
  desk: LetteringDesk;
  readOnly: boolean;
  canUseAiShorten: boolean;
  originalLang: string;
  changeRequests: LettererCrItem[];
  onOpenPage: (pageNumber: number | null | undefined) => void;
  onObjectChangeRequest?: (changeRequestId: string, reason: string) => Promise<void>;
  /** Lỗi nguồn kịch bản / Bible / dàn nhân vật, hiện ở tab Thoại & SFX. */
  scriptAlerts?: React.ReactNode;
  isScriptLoading?: boolean;
}

/** Cột phải chế độ Đặt chữ: Thoại & SFX · Thuộc tính · Sửa đổi (nội dung giữ như bàn vẽ, lt-04 đổi theo mock). */
export const LettererLetterPanels: React.FC<LettererLetterPanelsProps> = ({
  page,
  chapterTitle,
  seriesId,
  scriptLines,
  chapterPanels,
  desk,
  readOnly,
  canUseAiShorten,
  originalLang,
  changeRequests,
  onOpenPage,
  onObjectChangeRequest,
  scriptAlerts,
  isScriptLoading = false,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<PanelTab>('script');
  const { balloons, selectedBalloon } = desk;

  useEffect(() => {
    if (balloons.selectedElementId) setTab('props');
  }, [balloons.selectedElementId]);

  const lineCounts = useMemo(() => {
    const onPage = scriptLines.filter(
      (l) =>
        (l.pageNumber === page.pageNumber || l.pageId === page.id) &&
        suggestBalloonType(l).letterable,
    );
    return {
      placed: onPage.filter((l) => desk.linkedScriptLineIds.has(l.id)).length,
      total: onPage.length,
    };
  }, [scriptLines, page, desk.linkedScriptLineIds]);

  const pageChangeRequests = useMemo(
    () => changeRequests.filter((cr) => cr.pageNumber == null || cr.pageNumber === page.pageNumber),
    [changeRequests, page.pageNumber],
  );

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <Tabs
        className='shrink-0 border-b border-stone-200/80 px-2'
        aria-label={t('production.lettererDesk.panelsAria', 'Bảng đặt chữ')}
        value={tab}
        onChange={(id) => setTab(id as PanelTab)}
        items={[
          {
            id: 'script',
            label: t('production.lettererDesk.tabs.script', 'Thoại & SFX'),
            count: `${lineCounts.placed}/${lineCounts.total}`,
          },
          { id: 'props', label: t('production.lettererDesk.tabs.props', 'Thuộc tính') },
          {
            id: 'changes',
            label: t('production.lettererDesk.tabs.changes', 'Sửa đổi'),
            count: pageChangeRequests.length,
          },
        ]}
      />
      <div className='min-h-0 flex-1 overflow-y-auto'>
        {tab === 'script' && scriptAlerts && (
          <div className='space-y-2 p-3 pb-0'>{scriptAlerts}</div>
        )}
        {tab === 'script' && isScriptLoading && (
          <div className='space-y-2 p-3'>
            <Skeleton className='h-8 w-full rounded-lg' />
            <Skeleton className='h-24 w-full rounded-lg' />
          </div>
        )}
        {tab === 'script' && !isScriptLoading && (
          <LetteringScriptPanel
            chapterTitle={chapterTitle}
            scriptLines={scriptLines}
            chapterPanels={chapterPanels}
            activePageNumber={page.pageNumber}
            pageId={page.id}
            elements={balloons.pageElements}
            selectedElementId={balloons.selectedElementId}
            pendingElementIds={balloons.pendingElementIds}
            onSelectElementId={balloons.setSelectedElementId}
            onAddElement={balloons.addElement}
            linkedScriptLineIds={desk.linkedScriptLineIds}
            originalLang={originalLang}
            activeLang={originalLang}
            readOnly={readOnly}
          />
        )}
        {tab === 'props' &&
          (selectedBalloon ? (
            <LetteringPropertyPanel
              element={selectedBalloon}
              scriptLine={desk.selectedScriptLine}
              activeLang={originalLang}
              originalLang={originalLang}
              textReadOnly={readOnly}
              styleReadOnly={readOnly}
              onCommitText={(text) => balloons.updateElementText(selectedBalloon.elementId, text)}
              onSyncScriptText={() => balloons.syncElementText(selectedBalloon.elementId)}
              onChangeStyle={(patch) =>
                balloons.updateElementStyle(selectedBalloon.elementId, patch)
              }
              onFitBalloon={() => void balloons.fitElementToText(selectedBalloon.elementId)}
              lineNumber={desk.selectedLineNumber}
              displayNumber={
                (selectedBalloon.readingOrder ??
                  balloons.pageElements.indexOf(selectedBalloon) + 1) ||
                undefined
              }
              onDelete={
                !readOnly ? () => balloons.deleteElement(selectedBalloon.elementId) : undefined
              }
              onClose={() => balloons.setSelectedElementId(null)}
              seriesId={seriesId}
              pageId={page.id}
              canUseAiShorten={canUseAiShorten}
              onReloadPage={desk.reloadPage}
              keepOutCollision={desk.selectedKeepOutCollision}
              onSuggestPosition={!readOnly ? desk.suggestSelectedBalloonPosition : undefined}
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
