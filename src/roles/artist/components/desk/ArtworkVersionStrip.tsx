import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, Eye, History, Lock, RotateCcw } from 'lucide-react';
import { translate, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import type { AssetReferenceDto, PanelDto, VisualDeviationDto } from '@/types/pipeline';
import { Spinner } from '@/shared/ui';
import { InputFreshnessBadge } from '@/shared/components/InputFreshnessBadge';
import { resolveVersionScope } from '../../lib/artistDeskHelpers';
import { ArtworkVersionOrigin } from './ArtworkVersionOrigin';

const COLLAPSED_COUNT = 4;

export interface ArtworkVersionStripProps {
  chapterId: string;
  /** Các phiên bản artwork thuộc công đoạn hiện tại của trang đang mở. */
  versions: AssetReferenceDto[];
  /** Panel đang chọn; null = ưu tiên ảnh cả trang, hoặc panel đầu tiên có ảnh. */
  selectedPanelId?: string | null;
  panels: PanelDto[];
  /** Ảnh cả trang đang được dùng: hiện phiên bản cả trang trước, ảnh riêng của khung xuống mục ảnh cũ. */
  pageIsCurrent?: boolean;
  /** Quyền ghi ảnh trên trang/công đoạn hiện tại (người giữ ô). false → ẩn/khóa nút khôi phục. */
  canRestore: boolean;
  /** Ô lưới của trang ở công đoạn hiện tại đã Approved (cần Editor mở lại). */
  isApprovedCell?: boolean;
  workspaceId?: string | null;
  /** Ô lưới của trang ở công đoạn này, để tra lần nộp của từng phiên bản. */
  taskId?: string | null;
  /** Cảnh báo Vision chấm trên ảnh đã bị thay; hiện trong đúng phiên bản bị chấm. */
  replacedFindings?: VisualDeviationDto[];
  onRestored: (restored?: AssetReferenceDto) => Promise<void> | void;
  onPreviewArtwork?: (preview: { imageUrl: string; title: string; artworkId?: string }) => void;
  onToast?: (kind: 'success' | 'error', title: string, desc?: string) => void;
}

/**
 * ART-16: Dải phiên bản ảnh (v1, v2, …) của Page/Panel ở công đoạn hiện tại trên bàn vẽ Artist.
 * Bấm một phiên bản để mở nguồn gốc của nó ngay tại chỗ (TASK-488).
 * Cho phép xem lại bản cũ và bấm "Dùng lại bản này" (POST .../artwork/{id}/restore) mà không cần tải lại file.
 */
export const ArtworkVersionStrip: React.FC<ArtworkVersionStripProps> = ({
  chapterId,
  versions,
  selectedPanelId = null,
  panels,
  pageIsCurrent = false,
  canRestore,
  isApprovedCell = false,
  workspaceId,
  taskId,
  replacedFindings = [],
  onRestored,
  onPreviewArtwork,
  onToast,
}) => {
  const { t, lang } = useTranslation('artist');
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [openVersionId, setOpenVersionId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const panelNumberById = useMemo(() => {
    const map = new Map<string, number>();
    panels.forEach((p, idx) => map.set(p.id, p.panelNumber || p.readingOrder || idx + 1));
    return map;
  }, [panels]);

  const {
    scoped: scopedVersions,
    scopePanelId,
    replaced: replacedPanelVersions,
  } = useMemo(
    () => resolveVersionScope({ versions, selectedPanelId, panels, pageIsCurrent }),
    [versions, selectedPanelId, panels, pageIsCurrent],
  );
  const scopePageId = scopedVersions[0]?.pageId;
  const panelLabel = (panelId: string) =>
    t('artworkVersions.scopePanel', { panelNum: panelNumberById.get(panelId) ?? 1 });
  const scopeLabel = scopePanelId ? panelLabel(scopePanelId) : t('artworkVersions.scopePage');

  // Reset cảnh báo lỗi khi đổi chương hoặc đổi mục tiêu Page/Panel
  useEffect(() => {
    setConflictMessage(null);
    setForbidden(false);
    setOpenVersionId(null);
    setShowAll(false);
  }, [chapterId, scopePanelId, scopePageId]);

  if (scopedVersions.length === 0) return null;

  const latestVersion = scopedVersions[0];
  const shownVersions = showAll ? scopedVersions : scopedVersions.slice(0, COLLAPSED_COUNT);
  const hiddenCount = scopedVersions.length - shownVersions.length;
  const allowRestore = canRestore && !forbidden;

  const handlePreviewVersion = async (ver: AssetReferenceDto) => {
    if (!onPreviewArtwork || previewingId || !artworkService?.getArtworkAccessLink) return;
    setPreviewingId(ver.id);
    const label = ver.panelId ? panelLabel(ver.panelId) : t('artworkVersions.scopePage');
    try {
      const link = await artworkService.getArtworkAccessLink(chapterId, ver.id);
      if (link?.url) {
        onPreviewArtwork({
          artworkId: ver.id,
          imageUrl: resolveArtworkUrl(link.url),
          title: `${label} · v${ver.versionNumber}${ver.fileName ? ` — ${ver.fileName}` : ''}`,
        });
      }
    } catch {
      onToast?.(
        'error',
        t('artworkVersions.restoreErrorTitle'),
        t('artworkVersions.restoreFailed'),
      );
    } finally {
      setPreviewingId(null);
    }
  };

  const formatTime = (iso: string) => {
    const parsed = Date.parse(iso);
    if (!Number.isFinite(parsed)) return '';
    return new Date(parsed).toLocaleString(lang === 'en' ? 'en-GB' : 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleRestore = async (ref: AssetReferenceDto) => {
    if (!allowRestore || restoringId || !artworkService?.restoreArtworkVersion) return;
    setRestoringId(ref.id);
    setConflictMessage(null);
    try {
      const created = await artworkService.restoreArtworkVersion(chapterId, ref.id);
      await onRestored(created);
      setOpenVersionId(null);
      onToast?.(
        'success',
        t('artworkVersions.restoredTitle'),
        t('artworkVersions.restoredDesc', {
          from: ref.versionNumber,
          to: created?.versionNumber ?? latestVersion.versionNumber + 1,
        }),
      );
    } catch (err: any) {
      const status = err?.status ?? err?.response?.status;
      const code = err?.code;
      const serverMsg = (err?.message || '').trim();
      if (status === 403 || code === 'FORBIDDEN') {
        setForbidden(true);
        const msg = serverMsg || t('artworkVersions.forbiddenError');
        onToast?.('error', t('artworkVersions.restoreErrorTitle'), msg);
      } else if (code === 'PAGE_APPROVED') {
        // BC-03: ô đã duyệt, tải lại không giúp được; phải chờ Editor/Producer mở lại trang
        onToast?.(
          'error',
          translate('errors.pageApproved.title'),
          serverMsg || translate('errors.PAGE_APPROVED'),
        );
      } else if (status === 409 || code === 'CONFLICT') {
        const msg = serverMsg || t('artworkVersions.conflictError');
        setConflictMessage(msg);
        onToast?.('error', t('artworkVersions.restoreErrorTitle'), msg);
        await onRestored();
      } else {
        const msg = serverMsg || t('artworkVersions.restoreFailed');
        onToast?.('error', t('artworkVersions.restoreErrorTitle'), msg);
      }
    } finally {
      setRestoringId(null);
    }
  };

  const renderVersion = (ver: AssetReferenceDto, isReplaced = false) => {
    const isLatest = ver.id === latestVersion.id;
    const isOpen = ver.id === openVersionId;
    const detailId = `artwork-version-detail-${ver.id}`;
    return (
      <li key={ver.id} className='border-t border-studio-line-soft'>
        <div className='flex items-center gap-1'>
          <button
            type='button'
            data-testid={`artwork-version-item-${ver.id}`}
            data-version-latest={isLatest ? 'true' : 'false'}
            aria-expanded={isOpen}
            aria-controls={isOpen ? detailId : undefined}
            onClick={() => setOpenVersionId(isOpen ? null : ver.id)}
            className='focus-ring flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-none text-left text-xs text-studio-ink-subtle hover:text-studio-ink max-lg:min-h-11'
          >
            <ChevronDown
              aria-hidden='true'
              className={cn(
                'h-3.5 w-3.5 shrink-0 transition-transform motion-reduce:transition-none',
                !isOpen && '-rotate-90',
              )}
            />
            <span className='flex min-w-0 flex-wrap items-center gap-x-1.5'>
              {isReplaced && !selectedPanelId && ver.panelId && (
                <span className='font-semibold text-studio-ink'>{panelLabel(ver.panelId)}</span>
              )}
              <span className='font-mono font-semibold text-studio-ink'>v{ver.versionNumber}</span>
              <span className='tabular-nums'>{formatTime(ver.createdAt)}</span>
              {isLatest && (pageIsCurrent || scopedVersions.length > 1) && (
                <span
                  data-testid={`artwork-version-latest-badge-${ver.id}`}
                  className='font-semibold text-studio-ink'
                >
                  {t(pageIsCurrent ? 'artworkVersions.inUseBadge' : 'artworkVersions.latestBadge')}
                </span>
              )}
            </span>
          </button>
          {onPreviewArtwork && (
            <button
              type='button'
              data-testid={`artwork-version-preview-${ver.id}`}
              disabled={previewingId !== null}
              onClick={() => void handlePreviewVersion(ver)}
              aria-label={t('artworkVersions.previewAria', { version: ver.versionNumber })}
              title={t('artworkVersions.previewAria', { version: ver.versionNumber })}
              className='focus-ring inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-none text-studio-ink-muted hover:bg-studio-track disabled:opacity-50 max-lg:size-11'
            >
              {previewingId === ver.id ? (
                <Spinner size='xs' tone='current' label={t('common.loading')} />
              ) : (
                <Eye className='h-3.5 w-3.5' aria-hidden='true' />
              )}
            </button>
          )}
        </div>
        {isOpen && (
          <div id={detailId} data-testid='artwork-version-detail' className='space-y-2 pb-3 pl-5'>
            <InputFreshnessBadge freshness={ver.inputFreshness} />
            <ArtworkVersionOrigin
              version={ver}
              workspaceId={workspaceId}
              taskId={taskId}
              findings={replacedFindings.filter((d) => d.assetReferenceId === ver.id)}
              panels={panels}
              formatTime={formatTime}
              onPreviewArtwork={onPreviewArtwork}
            />
            {!isReplaced && !isLatest && allowRestore && (
              <button
                type='button'
                data-testid={`artwork-version-restore-${ver.id}`}
                disabled={restoringId !== null}
                onClick={() => void handleRestore(ver)}
                className='focus-ring inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-none border border-studio-ink px-2 text-xs font-semibold text-studio-ink hover:bg-studio-hover disabled:cursor-not-allowed disabled:opacity-50 max-lg:min-h-11'
              >
                {restoringId === ver.id ? (
                  <Spinner size='xs' tone='current' />
                ) : (
                  <RotateCcw className='h-3 w-3' aria-hidden='true' />
                )}
                {t(
                  restoringId === ver.id ? 'artworkVersions.restoring' : 'artworkVersions.reuseBtn',
                )}
              </button>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <section
      data-testid='artwork-version-strip'
      aria-label={t('artworkVersions.title')}
      className='space-y-2'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-1.5 text-xs font-bold text-studio-ink'>
          <History className='w-3.5 h-3.5 text-studio-accent-text' aria-hidden='true' />
          <span>{t('artworkVersions.title')}</span>
          <span className='font-semibold text-studio-ink-subtle'>· {scopeLabel}</span>
        </div>
        {isApprovedCell && scopedVersions.length > 1 && (
          <span
            data-testid='artwork-version-approved-hint'
            className='inline-flex items-center gap-1 text-xs font-medium text-studio-warning'
          >
            <Lock className='w-3 h-3 shrink-0' aria-hidden='true' />
            <span>{t('artworkVersions.approvedLockedHint')}</span>
          </span>
        )}
        {forbidden && (
          <span
            data-testid='artwork-version-forbidden-hint'
            className='inline-flex items-center gap-1 text-xs font-medium text-studio-danger'
          >
            <Lock className='w-3 h-3 shrink-0' aria-hidden='true' />
            <span>{t('artworkVersions.forbiddenError')}</span>
          </span>
        )}
      </div>

      {conflictMessage && (
        <div
          role='alert'
          data-testid='artwork-version-conflict-alert'
          className='flex items-start gap-1.5 rounded-none border border-studio-warning-line bg-studio-warning-soft px-2.5 py-1.5 text-xs text-studio-warning'
        >
          <AlertTriangle
            className='w-3.5 h-3.5 text-studio-warning shrink-0 mt-0.5'
            aria-hidden='true'
          />
          <span>{conflictMessage}</span>
        </div>
      )}

      <ul>{shownVersions.map((ver) => renderVersion(ver))}</ul>
      {hiddenCount > 0 && (
        <button
          type='button'
          onClick={() => setShowAll(true)}
          className='focus-ring min-h-8 cursor-pointer rounded-none text-xs font-semibold text-studio-ink-muted underline underline-offset-2 max-lg:min-h-11'
        >
          {t('artworkVersions.showOlder', { count: hiddenCount })}
        </button>
      )}

      {replacedPanelVersions.length > 0 && (
        <details data-testid='artwork-version-replaced'>
          <summary className='focus-ring cursor-pointer border-t border-studio-line-soft py-2 text-xs font-medium text-studio-ink-muted'>
            {selectedPanelId
              ? t('artworkVersions.replacedPanelImages', {
                  scope: panelLabel(selectedPanelId),
                  count: replacedPanelVersions.length,
                })
              : t('artworkVersions.replacedImages', { count: replacedPanelVersions.length })}
          </summary>
          <ul>{replacedPanelVersions.map((ver) => renderVersion(ver, true))}</ul>
        </details>
      )}
    </section>
  );
};
