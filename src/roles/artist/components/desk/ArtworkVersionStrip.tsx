import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, History, Lock, RotateCcw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';
import { Spinner } from '@/shared/ui';

export interface ArtworkVersionStripProps {
  chapterId: string;
  /** Các phiên bản artwork thuộc công đoạn hiện tại của trang đang mở. */
  versions: AssetReferenceDto[];
  /** Panel đang chọn; null = ưu tiên ảnh cả trang, hoặc panel đầu tiên có ảnh. */
  selectedPanelId?: string | null;
  panels: PanelDto[];
  /** Quyền ghi ảnh trên trang/công đoạn hiện tại (người giữ ô). false → ẩn/khóa nút khôi phục. */
  canRestore: boolean;
  /** Ô lưới của trang ở công đoạn hiện tại đã Approved (cần Editor mở lại). */
  isApprovedCell?: boolean;
  onRestored: (restored?: AssetReferenceDto) => Promise<void> | void;
  onPreviewArtwork?: (preview: { imageUrl: string; title: string }) => void;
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
  canRestore,
  isApprovedCell = false,
  onRestored,
  onPreviewArtwork,
  onToast,
}) => {
  const { t, lang } = useTranslation('artist');
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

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
      if (panelVersions.length > 0) {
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
  }, [versions, selectedPanelId, panels, panelNumberById, t]);

  // Reset cảnh báo lỗi khi đổi chương hoặc đổi mục tiêu Page/Panel
  useEffect(() => {
    setConflictMessage(null);
    setForbidden(false);
  }, [chapterId, scopeKey]);

  if (scopedVersions.length === 0) return null;

  const latestVersion = scopedVersions[scopedVersions.length - 1];
  const allowRestore = canRestore && !forbidden;

  const handlePreviewVersion = async (ver: AssetReferenceDto) => {
    if (!onPreviewArtwork || previewingId || !artworkService?.getArtworkAccessLink) return;
    setPreviewingId(ver.id);
    try {
      const link = await artworkService.getArtworkAccessLink(chapterId, ver.id);
      if (link?.url) {
        onPreviewArtwork({
          imageUrl: resolveArtworkUrl(link.url),
          title: `${scopeLabel} · v${ver.versionNumber}${ver.fileName ? ` — ${ver.fileName}` : ''}`,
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
      className='shrink-0 border-t border-studio-line-soft bg-studio-paper-card px-3 py-2 space-y-2'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-1.5 text-xs font-bold text-studio-ink'>
          <History className='w-3.5 h-3.5 text-studio-accent-text' aria-hidden='true' />
          <span>{t('artworkVersions.title')}</span>
          <span className='font-semibold text-studio-ink-subtle'>· {scopeLabel}</span>
          <span className='px-1.5 py-0.5 rounded-full bg-studio-hover border border-studio-line-soft font-mono text-xs font-semibold text-studio-ink-muted'>
            {scopedVersions.length}
          </span>
        </div>
        {isApprovedCell && (
          <span
            data-testid='artwork-version-approved-hint'
            className='inline-flex items-center gap-1 text-xs font-medium text-amber-800'
          >
            <Lock className='w-3 h-3 shrink-0' aria-hidden='true' />
            <span>{t('artworkVersions.approvedLockedHint')}</span>
          </span>
        )}
        {forbidden && (
          <span
            data-testid='artwork-version-forbidden-hint'
            className='inline-flex items-center gap-1 text-xs font-medium text-rose-700'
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
          className='flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-950'
        >
          <AlertTriangle
            className='w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5'
            aria-hidden='true'
          />
          <span>{conflictMessage}</span>
        </div>
      )}

      <ol className='flex items-stretch gap-2 overflow-x-auto pb-1'>
        {scopedVersions.map((ver) => {
          const isLatest = ver.id === latestVersion.id;
          const isRestoring = restoringId === ver.id;
          const isPreviewing = previewingId === ver.id;
          return (
            <li
              key={ver.id}
              data-testid={`artwork-version-item-${ver.id}`}
              data-version-latest={isLatest ? 'true' : 'false'}
              className={`shrink-0 min-w-[152px] rounded-lg border px-2.5 py-2 flex flex-col justify-between gap-1.5 ${
                isLatest
                  ? 'border-studio-accent-hover bg-studio-accent-soft/60 ring-1 ring-studio-accent-hover/40'
                  : 'border-studio-line-soft bg-studio-paper-pure'
              }`}
            >
              <div className='flex items-center justify-between gap-1.5'>
                <span className='font-mono text-xs font-bold text-studio-ink'>
                  v{ver.versionNumber}
                </span>
                <div className='flex items-center gap-1'>
                  {isLatest && (
                    <span
                      data-testid={`artwork-version-latest-badge-${ver.id}`}
                      className='inline-flex items-center gap-0.5 rounded-full bg-emerald-100 border border-emerald-200 px-1.5 py-0.2 text-xs font-bold text-emerald-800'
                    >
                      <CheckCircle2 className='w-3 h-3' aria-hidden='true' />
                      {t('artworkVersions.latestBadge')}
                    </span>
                  )}
                  {onPreviewArtwork && (
                    <button
                      type='button'
                      data-testid={`artwork-version-preview-${ver.id}`}
                      disabled={previewingId !== null}
                      onClick={() => void handlePreviewVersion(ver)}
                      aria-label={t('artworkVersions.previewAria', { version: ver.versionNumber })}
                      title={t('artworkVersions.previewAria', { version: ver.versionNumber })}
                      className='inline-flex items-center justify-center w-6 h-6 rounded border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-hover text-studio-ink-muted cursor-pointer disabled:opacity-50'
                    >
                      {isPreviewing ? (
                        <Spinner size='xs' tone='current' label={t('common.loading')} />
                      ) : (
                        <Eye className='w-3.5 h-3.5' aria-hidden='true' />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className='text-xs text-studio-ink-subtle truncate' title={ver.fileName}>
                {formatTime(ver.createdAt) || ver.fileName}
              </div>

              {!isLatest && allowRestore && (
                <button
                  type='button'
                  data-testid={`artwork-version-restore-${ver.id}`}
                  disabled={restoringId !== null}
                  onClick={() => void handleRestore(ver)}
                  className='w-full inline-flex items-center justify-center gap-1 rounded-md border border-studio-accent-border bg-studio-accent-soft hover:bg-orange-100 px-2 py-1 text-xs font-semibold text-orange-900 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors'
                >
                  {isRestoring ? (
                    <Spinner size='xs' tone='current' />
                  ) : (
                    <RotateCcw className='w-3 h-3' aria-hidden='true' />
                  )}
                  <span>
                    {isRestoring ? t('artworkVersions.restoring') : t('artworkVersions.reuseBtn')}
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
};
