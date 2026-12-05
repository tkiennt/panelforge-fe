import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, History, PanelsTopLeft, ScanSearch, Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Drawer, Tabs, type TabItem } from '@/shared/ui';
import type { AiImageTool } from '@/services/pipeline.service';
import type { AiImageLevel } from '@/services/series.service';
import type { ReadingDirection } from '@/services/aiAgents.service';
import type {
  AssetReferenceDto,
  ImageConsistencyResultDto,
  PanelDto,
  VisualDeviationDto,
} from '@/types/pipeline';
import { PanelAiTools } from '@/shared/features/ai-agents/PanelAiTools';
import { SplitPanelStrip } from './SplitPanelStrip';
import { ArtworkVersionStrip } from './ArtworkVersionStrip';
import { ArtistVisualConsistencyPanel } from './ArtistVisualConsistencyPanel';
import type { PanelArtworkData } from './PanelFrameOverlay';

type PageInspectorTab = 'panels' | 'vision';
type PanelInspectorTab = 'versions' | 'ai' | 'vision';

export interface ArtistDeskInspectorProps {
  /** Breakpoint <1280px: mở/đóng Drawer bên phải. */
  isDrawerOpen: boolean;
  onCloseDrawer: () => void;

  pageNumber: number;
  selectedPanelId: string | null;
  selectedPanelNumber: number | null;
  onSelectPanel: (panelId: string | null) => void;

  panels: PanelDto[];
  artworks: Record<string, PanelArtworkData>;
  canEditArtwork: boolean;
  canSaveLayout: boolean;
  isSavingLayout: boolean;
  saveLayoutLabel: string;
  flaggedPanelIds?: ReadonlySet<string>;
  onPreviewArtwork: (preview: { imageUrl: string; title: string }) => void;
  onRemoveArtwork: (panelId: string, panelNumber: number) => void;
  onSaveLayout: () => void;

  /** Dữ liệu phiên bản ảnh (hợp nhất ArtworkVersionStrip + Thủ công & Bản chính). */
  chapterId: string | null;
  stageArtworks: AssetReferenceDto[];
  isApprovedCell: boolean;
  onRestoredVersion: () => Promise<void> | void;
  onVersionToast: (kind: 'success' | 'error', title: string, desc?: string) => void;

  /** Dữ liệu tab AI cho khung đang chọn. */
  aiPanel: PanelDto | null;
  canUsePanelAi: boolean;
  seriesId?: string;
  chapterVersion: number;
  readingDirection: ReadingDirection | number;
  aiNameById: Record<string, string>;
  aiImageLevel: AiImageLevel;
  currentStageId?: string | null;
  currentStageName?: string | null;
  currentStageTool?: AiImageTool;
  onReloadArtworks: () => Promise<void> | void;

  /** Dữ liệu tab Vision. */
  visualDeviations: VisualDeviationDto[];
  selectedPanelForVisionCheck: { id: string; panelNumber: number } | null;
  selfCheckLoading: boolean;
  selfCheckResult: ImageConsistencyResultDto | null;
  selfCheckError: string | null;
  onSelfCheckPanel?: (panelId: string) => void;
}

function useIsNarrowViewport(): boolean {
  const [isNarrow, setIsNarrow] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 1279px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 1279px)');
    const onChange = (e: MediaQueryListEvent) => setIsNarrow(e.matches);
    setIsNarrow(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return isNarrow;
}

const isOpenDeviation = (d: VisualDeviationDto): boolean => {
  const st = String(d.status);
  return st !== 'Ignored' && st !== 'Rejected' && st !== 'Resolved';
};

/**
 * TASK-429: Cột Inspector bên phải (w-96 cuộn độc lập ở >=1280px, Drawer phải ở <1280px).
 * - Chưa chọn khung: tab "Khung" + "Vision (n)"
 * - Đã chọn khung: breadcrumb "Trang N › Khung M" + nút "← Về cả trang" + tab "Phiên bản" / "AI" / "Vision (n)"
 */
export const ArtistDeskInspector: React.FC<ArtistDeskInspectorProps> = ({
  isDrawerOpen,
  onCloseDrawer,
  pageNumber,
  selectedPanelId,
  selectedPanelNumber,
  onSelectPanel,
  panels,
  artworks,
  canEditArtwork,
  canSaveLayout,
  isSavingLayout,
  saveLayoutLabel,
  flaggedPanelIds,
  onPreviewArtwork,
  onRemoveArtwork,
  onSaveLayout,
  chapterId,
  stageArtworks,
  isApprovedCell,
  onRestoredVersion,
  onVersionToast,
  aiPanel,
  canUsePanelAi,
  seriesId,
  chapterVersion,
  readingDirection,
  aiNameById,
  aiImageLevel,
  currentStageId,
  currentStageName,
  currentStageTool,
  onReloadArtworks,
  visualDeviations,
  selectedPanelForVisionCheck,
  selfCheckLoading,
  selfCheckResult,
  selfCheckError,
  onSelfCheckPanel,
}) => {
  const { t } = useTranslation('artist');
  const isXlDesktop = !useIsNarrowViewport();
  const [pageTab, setPageTab] = useState<PageInspectorTab>('panels');
  const [panelTab, setPanelTab] = useState<PanelInspectorTab>('versions');

  const isPanelMode = Boolean(selectedPanelId);

  const openPageDeviations = useMemo(
    () => visualDeviations.filter(isOpenDeviation),
    [visualDeviations],
  );
  const openPanelDeviations = useMemo(
    () =>
      selectedPanelId
        ? openPageDeviations.filter((d) => !d.panelId || d.panelId === selectedPanelId)
        : openPageDeviations,
    [openPageDeviations, selectedPanelId],
  );

  const panelVersionsCount = useMemo(() => {
    if (!selectedPanelId) return 0;
    const panelList = stageArtworks.filter((v) => v.panelId === selectedPanelId);
    if (panelList.length > 0) return panelList.length;
    return stageArtworks.filter((v) => !v.panelId).length;
  }, [stageArtworks, selectedPanelId]);

  const pageTabs: TabItem[] = useMemo(
    () => [
      {
        id: 'panels',
        label: t('inspector.tabPanels'),
        icon: <PanelsTopLeft className='h-4 w-4' aria-hidden='true' />,
        count: panels.length,
        testId: 'inspector-tab-panels',
      },
      {
        id: 'vision',
        label: t('inspector.tabVision'),
        icon: <ScanSearch className='h-4 w-4' aria-hidden='true' />,
        count: openPageDeviations.length,
        testId: 'inspector-tab-vision',
      },
    ],
    [t, panels.length, openPageDeviations.length],
  );

  const panelTabs: TabItem[] = useMemo(
    () => [
      {
        id: 'versions',
        label: t('inspector.tabVersions'),
        icon: <History className='h-4 w-4' aria-hidden='true' />,
        count: panelVersionsCount,
        testId: 'inspector-tab-versions',
      },
      {
        id: 'ai',
        label: t('inspector.tabAi'),
        icon: <Sparkles className='h-4 w-4 text-violet-600' aria-hidden='true' />,
        testId: 'inspector-tab-ai',
      },
      {
        id: 'vision',
        label: t('inspector.tabVision'),
        icon: <ScanSearch className='h-4 w-4' aria-hidden='true' />,
        count: openPanelDeviations.length,
        testId: 'inspector-tab-vision',
      },
    ],
    [t, panelVersionsCount, openPanelDeviations.length],
  );

  const resolvedPanelNum = selectedPanelNumber ?? 1;
  const breadcrumbText = t('inspector.breadcrumb', {
    page: pageNumber,
    panel: resolvedPanelNum,
  });

  const inspectorBody = (
    <div className='flex h-full min-h-0 flex-col bg-white'>
      {isPanelMode && (
        <div className='shrink-0 flex items-center justify-between gap-2 border-b border-head-line bg-head-wash px-3 py-2.5'>
          <span
            data-testid='inspector-panel-breadcrumb'
            className='truncate text-xs font-bold text-stone-900'
          >
            {breadcrumbText}
          </span>
          <button
            type='button'
            data-testid='inspector-back-to-page-btn'
            onClick={() => onSelectPanel(null)}
            className='focus-ring inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-800 hover:bg-stone-50'
          >
            <ArrowLeft className='h-3.5 w-3.5' aria-hidden='true' />
            <span>{t('inspector.backToPage')}</span>
          </button>
        </div>
      )}

      <div className='shrink-0 bg-white px-2'>
        {isPanelMode ? (
          <Tabs
            aria-label={t('inspector.ariaLabel')}
            items={panelTabs}
            value={panelTab}
            onChange={(id) => setPanelTab(id as PanelInspectorTab)}
          />
        ) : (
          <Tabs
            aria-label={t('inspector.ariaLabel')}
            items={pageTabs}
            value={pageTab}
            onChange={(id) => setPageTab(id as PageInspectorTab)}
          />
        )}
      </div>

      <div className='min-h-0 flex-1 overflow-y-auto custom-scrollbar'>
        {!isPanelMode ? (
          pageTab === 'panels' ? (
            panels.length > 0 ? (
              <SplitPanelStrip
                embedded
                panels={panels}
                artworks={artworks}
                canEdit={canEditArtwork}
                canSave={canSaveLayout}
                isSaving={isSavingLayout}
                saveLabel={saveLayoutLabel}
                selectedPanelId={selectedPanelId}
                flaggedPanelIds={flaggedPanelIds}
                onSelectPanel={onSelectPanel}
                onPreviewArtwork={onPreviewArtwork}
                onRemoveArtwork={onRemoveArtwork}
                onSave={onSaveLayout}
              />
            ) : (
              <div className='p-4'>
                <div className='rounded-xl border border-dashed border-stone-300 bg-[#FAF9F5] p-6 text-center text-xs text-stone-500'>
                  {t('inspector.panelsEmpty')}
                </div>
              </div>
            )
          ) : (
            <ArtistVisualConsistencyPanel
              embedded
              deviations={visualDeviations}
              panels={panels}
              selectedPanel={selectedPanelForVisionCheck}
              selfCheckLoading={selfCheckLoading}
              selfCheckResult={selfCheckResult}
              selfCheckError={selfCheckError}
              onSelfCheckPanel={onSelfCheckPanel}
              onPreviewArtwork={onPreviewArtwork}
            />
          )
        ) : panelTab === 'versions' ? (
          chapterId ? (
            <ArtworkVersionStrip
              layout='vertical'
              chapterId={chapterId}
              versions={stageArtworks}
              selectedPanelId={selectedPanelId}
              panels={panels}
              canRestore={canEditArtwork}
              isApprovedCell={isApprovedCell}
              onRestored={onRestoredVersion}
              onPreviewArtwork={onPreviewArtwork}
              onToast={onVersionToast}
            />
          ) : (
            <div className='p-4'>
              <div className='rounded-xl border border-dashed border-stone-300 bg-[#FAF9F5] p-6 text-center text-xs text-stone-500'>
                {t('inspector.versionsEmpty')}
              </div>
            </div>
          )
        ) : panelTab === 'ai' ? (
          aiPanel && seriesId && chapterId && canUsePanelAi ? (
            <PanelAiTools
              layout='inspector'
              seriesId={seriesId}
              chapterId={chapterId}
              panelId={aiPanel.id}
              panelLabel={`Khung #${aiPanel.panelNumber || aiPanel.readingOrder || 1}`}
              sceneId={aiPanel.sceneId}
              chapterVersion={chapterVersion}
              readingDirection={readingDirection}
              nameById={aiNameById}
              aiImageLevel={aiImageLevel}
              currentStageId={currentStageId}
              currentStageName={currentStageName}
              currentStageTool={currentStageTool}
              manualVersions={stageArtworks}
              pagePanels={panels}
              canRestoreArtwork={canEditArtwork}
              onPreviewArtwork={onPreviewArtwork}
              onReload={onReloadArtworks}
            />
          ) : (
            <div className='p-4'>
              <div className='rounded-xl border border-dashed border-stone-300 bg-[#FAF9F5] p-6 text-center text-xs text-stone-500'>
                {t('inspector.aiUnavailable')}
              </div>
            </div>
          )
        ) : (
          <ArtistVisualConsistencyPanel
            embedded
            filterPanelId={selectedPanelId}
            deviations={visualDeviations}
            panels={panels}
            selectedPanel={selectedPanelForVisionCheck}
            selfCheckLoading={selfCheckLoading}
            selfCheckResult={selfCheckResult}
            selfCheckError={selfCheckError}
            onSelfCheckPanel={onSelfCheckPanel}
            onPreviewArtwork={onPreviewArtwork}
          />
        )}
      </div>
    </div>
  );

  if (isXlDesktop) {
    return (
      <aside
        data-testid='artist-desk-inspector'
        aria-label={t('inspector.ariaLabel')}
        className='flex h-full w-96 shrink-0 flex-col overflow-hidden border-l border-stone-200 bg-white'
      >
        {inspectorBody}
      </aside>
    );
  }

  return (
    <Drawer
      isOpen={isDrawerOpen}
      onClose={onCloseDrawer}
      placement='right'
      size='md'
      closeLabel={t('inspector.closeDrawer')}
      title={t('inspector.openDrawerBtn')}
      data-testid='artist-desk-inspector-drawer'
    >
      {inspectorBody}
    </Drawer>
  );
};
