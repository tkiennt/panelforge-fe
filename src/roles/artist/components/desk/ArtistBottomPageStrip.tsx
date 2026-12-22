import React from 'react';
import { Badge } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import {
  BookOpen,
  LayoutGrid,
  MessageSquare,
  Maximize2,
  Minimize2,
  Plus,
  Trash2,
  Copy,
  ZoomIn,
  ZoomOut,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { PageDto } from '@/services/page.service';

export interface ArtistBottomPageStripProps {
  pages: PageDto[];
  selectedPageId: string | null;
  onSelectPage: (page: PageDto) => void;
  onAddPage?: () => void;
  onDeletePage?: (pageId: string) => void;
  onDuplicatePage?: (page: PageDto) => void;
  /** Danh sách trang đã hiện ở cột trái: ẩn dải trang và nút mở dải. */
  hidePages?: boolean;
  isFilmstripOpen: boolean;
  onToggleFilmstrip: () => void;
  zoomScale: number;
  onZoomChange: (newZoom: number) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  canEdit?: boolean;
  onOpenReader?: () => void;
  /** Bật/tắt lớp bóng thoại trên tranh (mặc định mờ cho Artist). Không truyền thì không hiện nút. */
  dialogueVisible?: boolean;
  onToggleDialogue?: () => void;
  dirtyPageIds?: ReadonlySet<string>;
  visionDeviationPageIds?: ReadonlySet<string>;
  expectedPanelCounts?: Record<number, number>;
  panelCountsByPageId?: Record<string, number>;
}

/**
 * ArtistBottomPageStrip - Quản lý trang kiểu Canva (Bottom Filmstrip & Utility Bar)
 * - Background TRONG SUỐT (bg-transparent), không viền cắt ngang, hòa nhập hoàn toàn vào nền workspace.
 * - CĂN GIỮA MÀN HÌNH TUYỆT ĐỐI (tất cả thẻ trang và thanh tiện ích đều căn giữa theo trục ngang).
 * - Hiệu ứng mở mượt mà (smooth spring transition).
 */
export const ArtistBottomPageStrip: React.FC<ArtistBottomPageStripProps> = ({
  pages,
  selectedPageId,
  onSelectPage,
  onAddPage,
  onDeletePage,
  onDuplicatePage,
  hidePages = false,
  isFilmstripOpen,
  onToggleFilmstrip,
  zoomScale,
  onZoomChange,
  isFullscreen,
  onToggleFullscreen,
  canEdit = true,
  onOpenReader,
  dialogueVisible = false,
  onToggleDialogue,
  dirtyPageIds,
  visionDeviationPageIds,
  expectedPanelCounts,
  panelCountsByPageId,
}) => {
  const { t } = useTranslation('artist');
  const selectedIndex = pages.findIndex((p) => p.id === selectedPageId);
  const activePageNumber = selectedIndex >= 0 ? pages[selectedIndex].pageNumber : 1;
  const totalPages = pages.length;

  return (
    <footer
      className='w-full h-16 shrink-0 bg-studio-paper-pure border-t border-studio-line-soft px-2 flex items-center justify-between gap-1.5 select-none z-20'
      data-testid='canva-bottom-page-manager'
    >
      {/* 1. HÀNG THUMBNAIL CÁC TRANG (COMPACT STITCH STRIP) */}
      <div
        className='flex-1 min-w-0 flex items-center justify-start gap-1.5 overflow-x-auto py-1'
        data-testid='canva-page-filmstrip'
      >
        {!hidePages && isFilmstripOpen && (
          <>
            {pages.map((page, index) => {
              const isSelected = page.id === selectedPageId;
              const expectedCount = expectedPanelCounts?.[page.pageNumber];
              const actualCount = panelCountsByPageId?.[page.id] ?? 0;
              const hasPanelMismatch = expectedCount !== undefined && actualCount !== expectedCount;
              const hasVisionDeviation = Boolean(visionDeviationPageIds?.has(page.id));
              return (
                <div
                  key={page.id || index}
                  className='relative flex flex-col items-center gap-0.5 shrink-0 group'
                  data-testid={`canva-page-card-${page.pageNumber}`}
                >
                  <div
                    role='button'
                    tabIndex={0}
                    onClick={() => onSelectPage(page)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        if (e.nativeEvent?.isComposing || (e as any).keyCode === 229) return;
                        e.preventDefault();
                        onSelectPage(page);
                      }
                    }}
                    className={`relative w-7 h-8 rounded-sm cursor-pointer transition-colors flex items-center justify-center text-xs ${
                      isSelected
                        ? 'bg-studio-accent-soft border-2 border-studio-accent-hover font-bold text-studio-accent-hover'
                        : 'bg-studio-paper-warm border border-studio-line-soft text-studio-ink-faint group-hover:border-studio-line-control group-hover:text-studio-ink-muted'
                    }`}
                    aria-label={t('bottomPageStrip.pageAria', { pageNumber: page.pageNumber })}
                  >
                    <span>{page.pageNumber}</span>
                    {dirtyPageIds?.has(page.id) && (
                      <span
                        aria-label={t('bottomPageStrip.unsavedChanges')}
                        className='absolute -left-1 -top-1 h-2 w-2 rounded-full border border-white bg-studio-accent'
                      />
                    )}
                    {hasPanelMismatch && (
                      <span
                        data-testid={`panel-mismatch-badge-${page.pageNumber}`}
                        title={t('bottomPageStrip.panelMismatchTitle', {
                          page: page.pageNumber,
                          actual: actualCount,
                          expected: expectedCount,
                        })}
                        className='absolute -bottom-1 -right-1 px-1 rounded text-xs font-semibold bg-studio-warning-soft text-studio-warning border border-studio-warning-line leading-none shadow-xs'
                      >
                        {actualCount}≠{expectedCount}
                      </span>
                    )}

                    {/* Nút tác vụ nhanh khi hover (Xóa / Nhân bản) */}
                    {canEdit && (
                      <div className='absolute -top-1 -right-1 opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-center gap-0.5 bg-[#1C1917]/85 rounded p-0.5 z-10'>
                        {onDuplicatePage && (
                          <button
                            type='button'
                            title={t('bottomPageStrip.duplicatePageTitle')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDuplicatePage(page);
                            }}
                            className='p-0.5 text-white hover:text-orange-300 rounded cursor-pointer'
                          >
                            <Copy className='w-2.5 h-2.5' />
                          </button>
                        )}
                        {onDeletePage && pages.length > 1 && (
                          <button
                            type='button'
                            title={t('bottomPageStrip.deletePageTitle')}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeletePage(page.id);
                            }}
                            className='p-0.5 text-white hover:text-studio-danger rounded cursor-pointer'
                          >
                            <Trash2 className='w-2.5 h-2.5' />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <span
                    className={`text-xs leading-tight whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'font-semibold text-studio-accent-hover'
                        : 'text-studio-ink-muted group-hover:text-studio-ink'
                    }`}
                  >
                    {t('bottomPageStrip.pageAria', { pageNumber: page.pageNumber })}
                  </span>
                  {hasVisionDeviation && (
                    <Badge
                      tone='warning'
                      size='sm'
                      data-testid={`vision-deviation-badge-${page.pageNumber}`}
                      title={t('visualConsistency.badgeTooltip', { page: page.pageNumber })}
                    >
                      {t('visualConsistency.badgeLabel')}
                    </Badge>
                  )}
                </div>
              );
            })}

            {/* Nút Thêm trang mới (+) */}
            {canEdit && onAddPage && (
              <button
                type='button'
                onClick={onAddPage}
                title={t('bottomPageStrip.addPageTitle')}
                data-testid='canva-add-page-btn'
                className='flex flex-col items-center gap-0.5 shrink-0 group cursor-pointer'
              >
                <div className='w-7 h-8 rounded-sm border border-dashed border-studio-line group-hover:border-studio-accent-hover group-hover:bg-studio-accent-soft/50 text-studio-ink-faint group-hover:text-studio-accent-hover flex items-center justify-center transition-colors'>
                  <Plus className='w-3.5 h-3.5' />
                </div>
                <span className='text-xs leading-tight text-studio-ink-subtle group-hover:text-studio-accent-hover whitespace-nowrap'>
                  {t('bottomPageStrip.addPageShort')}
                </span>
              </button>
            )}
          </>
        )}

        {!hidePages && !isFilmstripOpen && (
          <button
            type='button'
            onClick={onToggleFilmstrip}
            data-testid='canva-toggle-pages-btn'
            className='inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-studio-paper-warm border border-studio-line-soft text-xs font-medium text-studio-ink-muted hover:text-studio-accent-hover cursor-pointer'
            title={t('bottomPageStrip.expandFilmstrip')}
          >
            <LayoutGrid className='w-3.5 h-3.5' />
            <span>
              {t('bottomPageStrip.pagesLabel')} ({activePageNumber} / {totalPages || 1})
            </span>
            <ChevronUp className='w-3 h-3 opacity-70' />
          </button>
        )}
      </div>

      {/* 2. ZOOM & FULLSCREEN CONTROLS (STITCH PILL) */}
      <div className='flex items-center gap-2 shrink-0'>
        {onToggleDialogue && (
          <button
            type='button'
            onClick={onToggleDialogue}
            aria-pressed={dialogueVisible}
            data-testid='artist-dialogue-toggle'
            title={t('bottomPageStrip.dialogueToggleTitle')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-medium transition-colors cursor-pointer shadow-2xs ${
              dialogueVisible
                ? 'border-accent bg-accent-soft text-accent-dark'
                : 'border-studio-line-soft bg-studio-paper-warm text-studio-ink-muted hover:border-studio-accent-border'
            }`}
          >
            <MessageSquare className='w-3.5 h-3.5' aria-hidden='true' />
            <span>{t('bottomPageStrip.dialogueToggle')}</span>
          </button>
        )}
        {onOpenReader && (
          <button
            type='button'
            onClick={onOpenReader}
            data-testid='artist-bottom-strip-read-btn'
            className='inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-studio-paper-warm border border-studio-line-soft text-xs font-medium text-studio-ink-muted hover:text-studio-accent-hover hover:border-studio-accent-border transition-colors cursor-pointer shadow-2xs'
            title={t('bottomPageStrip.readChapterTooltip', 'Đọc thử toàn bộ chương')}
          >
            <BookOpen className='w-3.5 h-3.5 text-studio-accent-text' />
            <span>{t('bottomPageStrip.readChapterLabel', 'Đọc thử')}</span>
          </button>
        )}

        <div
          className='flex items-center gap-0.5 shrink-0 bg-studio-paper-warm border border-studio-line-soft px-1.5 py-1 rounded text-xs text-studio-ink-muted'
          data-testid='canva-bottom-bar'
        >
          <span className='sr-only' data-testid='canva-page-counter'>
            {activePageNumber} / {totalPages || 1}
          </span>

          <button
            type='button'
            onClick={() => onZoomChange(Math.max(0.3, Math.round((zoomScale - 0.1) * 100) / 100))}
            className='w-5 h-5 flex items-center justify-center rounded text-studio-ink-muted hover:bg-studio-paper-pure transition-colors font-bold text-xs cursor-pointer'
            title={t('bottomPageStrip.zoomOutTitle')}
            aria-label={t('bottomPageStrip.zoomOutTitle')}
          >
            −
          </button>

          <span className='font-mono text-xs font-semibold text-studio-ink px-1 min-w-[36px] text-center'>
            {Math.round(zoomScale * 100)}%
          </span>

          <button
            type='button'
            onClick={() => onZoomChange(Math.min(4.0, Math.round((zoomScale + 0.1) * 100) / 100))}
            className='w-5 h-5 flex items-center justify-center rounded text-studio-ink-muted hover:bg-studio-paper-pure transition-colors font-bold text-xs cursor-pointer'
            title={t('bottomPageStrip.zoomInTitle')}
            aria-label={t('bottomPageStrip.zoomInTitle')}
          >
            +
          </button>

          {onToggleFullscreen && (
            <>
              <span className='w-px h-3.5 bg-studio-line-control mx-0.5' aria-hidden='true' />
              <button
                type='button'
                onClick={onToggleFullscreen}
                className='w-5 h-5 flex items-center justify-center rounded text-studio-ink-muted hover:bg-studio-paper-pure transition-colors cursor-pointer'
                title={
                  isFullscreen
                    ? t('bottomPageStrip.exitFullscreen')
                    : t('bottomPageStrip.fullscreen')
                }
                aria-label={
                  isFullscreen
                    ? t('bottomPageStrip.exitFullscreen')
                    : t('bottomPageStrip.fullscreen')
                }
              >
                {isFullscreen ? (
                  <Minimize2 className='w-3 h-3' />
                ) : (
                  <Maximize2 className='w-3 h-3' />
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </footer>
  );
};

export default ArtistBottomPageStrip;
