import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, History, Lock, RotateCcw } from 'lucide-react';
import { translate, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';
import { EmptyState, Spinner } from '@/shared/ui';
import { InputFreshnessBadge } from '@/shared/components/InputFreshnessBadge';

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
  /** TASK-429: 'vertical' khi nằm trong tab Phiên bản của Inspector bên phải (một danh sách duy nhất). */
  layout?: 'horizontal' | 'vertical';
  emptyMessage?: string;
  onRestored: (restored?: AssetReferenceDto) => Promise<void> | void;
  onPreviewArtwork?: (preview: { imageUrl: string; title: string; artworkId?: string }) => void;
  onToast?: (kind: 'success' | 'error', title: string, desc?: string) => void;
}

/**
 * ART-16: Dải phiên bản ảnh (v1, v2, …) của Page/Panel ở công đoạn hiện tại trên bàn vẽ Artist.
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
  layout = 'horizontal',
  emptyMessage,
  onRestored,
  onPreviewArtwork,
  onToast,
}) => {
  const { t, lang } = useTranslation('artist');
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);

  const panelNumberById = useMemo(() => {
    const map = new Map<string, number>();
    panels.forEach((p, idx) => map.set(p.id, p.panelNumber || p.readingOrder || idx + 1));
    return map;
  }, [panels]);

  const { scopedVersions, scopeLabel, scopeKey } = useMemo(() => {
    if (!versions.length) {
      return { scopedVersions: [] as AssetReferenceDto[], scopeLabel: '', scopeKey: '' };
    }
    const pageVersions = versions.filter((v) => !v.panelId);
    if (selectedPanelId) {
      const panelVersions = versions.filter((v) => v.panelId === selectedPanelId);
      if (panelVersions.length > 0 && !(pageIsCurrent && pageVersions.length > 0)) {
        const panelNum = panelNumberById.get(selectedPanelId) ?? 1;
        return {
          scopedVersions: [...panelVersions].sort((a, b) => a.versionNumber - b.versionNumber),
          scopeLabel: t('artworkVersions.scopePanel', { panelNum }),
          scopeKey: `panel:${selectedPanelId}`,
        };
      }
      if (pageVersions.length > 0) {
        return {
          scopedVersions: [...pageVersions].sort((a, b) => a.versionNumber - b.versionNumber),
          scopeLabel: t('artworkVersions.scopePage'),
          scopeKey: 'page',
        };
      }
      return { scopedVersions: [] as AssetReferenceDto[], scopeLabel: '', scopeKey: '' };
    }

    if (pageVersions.length > 0) {
      return {
        scopedVersions: [...pageVersions].sort((a, b) => a.versionNumber - b.versionNumber),
        scopeLabel: t('artworkVersions.scopePage'),
        scopeKey: 'page',
      };
    }

    const orderedPanels = [...panels].sort(
      (a, b) => (a.readingOrder || a.panelNumber) - (b.readingOrder || b.panelNumber),
    );
    const firstPanelWithArt = orderedPanels.find((p) => versions.some((v) => v.panelId === p.id));
    const fallbackPanelId = firstPanelWithArt?.id ?? versions.find((v) => v.panelId)?.panelId;
    if (!fallbackPanelId) {
      return { scopedVersions: [] as AssetReferenceDto[], scopeLabel: '', scopeKey: '' };
    }
    const list = versions
      .filter((v) => v.panelId === fallbackPanelId)
      .sort((a, b) => a.versionNumber - b.versionNumber);
    const panelNum = panelNumberById.get(fallbackPanelId) ?? 1;
    return {
      scopedVersions: list,
      scopeLabel: t('artworkVersions.scopePanel', { panelNum }),
      scopeKey: `panel:${fallbackPanelId}`,
    };
  }, [versions, selectedPanelId, panels, panelNumberById, pageIsCurrent, t]);

  // Reset cảnh báo lỗi khi đổi chương hoặc đổi mục tiêu Page/Panel
  useEffect(() => {
    setConflictMessage(null);
    setForbidden(false);
    setSelectedVersionId(null);
  }, [chapterId, scopeKey]);

  if (scopedVersions.length === 0) {
    if (layout === 'vertical') {
      return (
        <section
          data-testid='artwork-version-strip'
          aria-label={t('artworkVersions.title')}
          className='p-4'
        >
          <EmptyState title={emptyMessage || t('inspector.versionsEmpty')} size='sm' />
        </section>
      );
    }
    return null;
  }

  const replacedPanelVersions =
    pageIsCurrent && selectedPanelId && scopeKey === 'page'
      ? versions
          .filter((v) => v.panelId === selectedPanelId)
          .sort((a, b) => b.versionNumber - a.versionNumber)
      : [];
  const replacedScopeLabel = t('artworkVersions.scopePanel', {
    panelNum: (selectedPanelId && panelNumberById.get(selectedPanelId)) || 1,
  });
  const latestVersion = scopedVersions[scopedVersions.length - 1];
  const activeVersion = scopedVersions.find((v) => v.id === selectedVersionId) ?? latestVersion;
  const displayVersions = layout === 'vertical' ? [...scopedVersions].reverse() : scopedVersions;
  const allowRestore = canRestore && !forbidden;
  // Chỉ một bản: không có gì để chọn, nên gộp số phiên bản và thời gian vào một dòng.
  const isSingle = scopedVersions.length === 1;

  const handlePreviewVersion = async (ver: AssetReferenceDto, label = scopeLabel) => {
    if (!onPreviewArtwork || previewingId || !artworkService?.getArtworkAccessLink) return;
    setPreviewingId(ver.id);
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
      setSelectedVersionId(null);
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

  return (
    <section
      data-testid='artwork-version-strip'
      aria-label={t('artworkVersions.title')}
      className={layout === 'vertical' ? 'space-y-2 p-3' : 'space-y-2'}
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-1.5 text-xs font-bold text-studio-ink'>
          <History className='w-3.5 h-3.5 text-studio-accent-text' aria-hidden='true' />
          <span>{t('artworkVersions.title')}</span>
          <span className='font-semibold text-studio-ink-subtle'>· {scopeLabel}</span>
        </div>
        {isApprovedCell && (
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

      {/* Chip v1 v2…: chọn một bản để xem; chỉ bản đang chọn có nút dùng lại. */}
      {!isSingle && (
        <div role='group' aria-label={t('artworkVersions.title')} className='flex flex-wrap gap-1'>
          {displayVersions.map((ver) => {
            const isLatest = ver.id === latestVersion.id;
            const isSelected = ver.id === activeVersion.id;
            return (
              <button
                key={ver.id}
                type='button'
                data-testid={`artwork-version-item-${ver.id}`}
                data-version-latest={isLatest ? 'true' : 'false'}
                aria-pressed={isSelected}
                onClick={() => setSelectedVersionId(ver.id)}
                className={cn(
                  'focus-ring inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-none border px-2.5 font-mono text-xs font-semibold tabular-nums transition-colors motion-reduce:transition-none',
                  isSelected
                    ? 'border-studio-accent-border bg-studio-accent-soft text-studio-accent-ink'
                    : 'border-studio-line-card text-studio-ink-subtle hover:bg-studio-hover hover:text-studio-ink',
                )}
              >
                v{ver.versionNumber}
                {isLatest && (
                  <CheckCircle2
                    data-testid={`artwork-version-latest-badge-${ver.id}`}
                    className='h-3 w-3 text-studio-ink'
                    aria-label={t('artworkVersions.latestBadge')}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      <div
        data-testid='artwork-version-detail'
        className={`flex items-center justify-between gap-2 ${
          isSingle ? '' : 'rounded-none bg-studio-hover px-2 py-1.5'
        }`}
      >
        <div className='flex min-w-0 flex-wrap items-center gap-1.5'>
          <span
            className='min-w-0 truncate text-xs text-studio-ink-subtle'
            title={activeVersion.fileName}
          >
            {isSingle && (
              <span className='font-mono font-semibold text-studio-ink'>
                v{activeVersion.versionNumber}
                {' · '}
              </span>
            )}
            {formatTime(activeVersion.createdAt) || activeVersion.fileName}
          </span>
          <InputFreshnessBadge freshness={activeVersion.inputFreshness} />
        </div>
        <div className='flex shrink-0 items-center gap-1'>
          {onPreviewArtwork && (
            <button
              type='button'
              data-testid={`artwork-version-preview-${activeVersion.id}`}
              disabled={previewingId !== null}
              onClick={() => void handlePreviewVersion(activeVersion)}
              aria-label={t('artworkVersions.previewAria', {
                version: activeVersion.versionNumber,
              })}
              title={t('artworkVersions.previewAria', { version: activeVersion.versionNumber })}
              className='focus-ring inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-none text-studio-ink-muted hover:bg-studio-track disabled:opacity-50'
            >
              {previewingId === activeVersion.id ? (
                <Spinner size='xs' tone='current' label={t('common.loading')} />
              ) : (
                <Eye className='h-3.5 w-3.5' aria-hidden='true' />
              )}
            </button>
          )}
          {activeVersion.id === latestVersion.id
            ? (!isSingle || pageIsCurrent) && (
                <span className='text-xs font-semibold text-studio-ink'>
                  {t(pageIsCurrent ? 'artworkVersions.inUseBadge' : 'artworkVersions.latestBadge')}
                </span>
              )
            : allowRestore && (
                <button
                  type='button'
                  data-testid={`artwork-version-restore-${activeVersion.id}`}
                  disabled={restoringId !== null}
                  onClick={() => void handleRestore(activeVersion)}
                  className='focus-ring inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-none border border-studio-accent-border bg-studio-accent-soft px-2 text-xs font-semibold text-studio-accent-text transition-colors hover:bg-studio-accent-soft disabled:cursor-not-allowed disabled:opacity-50'
                >
                  {restoringId === activeVersion.id ? (
                    <Spinner size='xs' tone='current' />
                  ) : (
                    <RotateCcw className='h-3 w-3' aria-hidden='true' />
                  )}
                  <span>
                    {restoringId === activeVersion.id
                      ? t('artworkVersions.restoring')
                      : t('artworkVersions.reuseBtn')}
                  </span>
                </button>
              )}
        </div>
      </div>

      {replacedPanelVersions.length > 0 && (
        <details data-testid='artwork-version-replaced' className='text-xs text-studio-ink-subtle'>
          <summary className='focus-ring w-fit cursor-pointer rounded-none font-semibold'>
            {t('artworkVersions.replacedPanelImages', {
              scope: replacedScopeLabel,
              count: replacedPanelVersions.length,
            })}
          </summary>
          <ul className='mt-1 space-y-1'>
            {replacedPanelVersions.map((ver) => (
              <li key={ver.id} className='flex items-center justify-between gap-2'>
                <span className='min-w-0 truncate' title={ver.fileName}>
                  <span className='font-mono font-semibold'>v{ver.versionNumber}</span>
                  {' · '}
                  {formatTime(ver.createdAt) || ver.fileName}
                </span>
                {onPreviewArtwork && (
                  <button
                    type='button'
                    disabled={previewingId !== null}
                    onClick={() => void handlePreviewVersion(ver, replacedScopeLabel)}
                    aria-label={`${replacedScopeLabel} · ${t('artworkVersions.previewAria', { version: ver.versionNumber })}`}
                    className='focus-ring inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-none text-studio-ink-muted hover:bg-studio-track disabled:opacity-50'
                  >
                    {previewingId === ver.id ? (
                      <Spinner size='xs' tone='current' label={t('common.loading')} />
                    ) : (
                      <Eye className='h-3.5 w-3.5' aria-hidden='true' />
                    )}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};
