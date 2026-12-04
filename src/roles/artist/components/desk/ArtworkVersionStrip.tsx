import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  History,
  Loader2,
  Lock,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  formatAiDownloadRefs,
  hasDeclinedAiDownload,
  isAiDownloadBasedArtwork,
} from '@/services/aiImageDrafts.service';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';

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
  /** Tuỳ chọn: ánh xạ draftId → số thứ tự AI #n để hiện nhãn "Dựa trên AI #n" / "từng tải AI #n". */
  draftNumberById?: ReadonlyMap<string, number> | Record<string, number> | null;
  /** TASK-429: 'vertical' khi nằm trong tab Phiên bản của Inspector bên phải (một danh sách duy nhất). */
  layout?: 'horizontal' | 'vertical';
  emptyMessage?: string;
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
  draftNumberById = null,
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

  if (scopedVersions.length === 0) {
    if (layout === 'vertical') {
      return (
        <section
          data-testid='artwork-version-strip'
          aria-label={t('artworkVersions.title')}
          className='p-4'
        >
          <div className='rounded-xl border border-dashed border-stone-300 bg-[#FAF9F5] p-6 text-center text-xs text-stone-500'>
            {emptyMessage || t('inspector.versionsEmpty')}
          </div>
        </section>
      );
    }
    return null;
  }

  const latestVersion = scopedVersions[scopedVersions.length - 1];
  const displayVersions = layout === 'vertical' ? [...scopedVersions].reverse() : scopedVersions;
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
      className={
        layout === 'vertical'
          ? 'p-3 space-y-2.5'
          : 'shrink-0 border-t border-stone-200 bg-[#FCFBF8] px-3 py-2 space-y-2'
      }
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-1.5 text-xs font-bold text-stone-900'>
          <History className='w-3.5 h-3.5 text-[#C2410C]' aria-hidden='true' />
          <span>{t('artworkVersions.title')}</span>
          <span className='font-semibold text-stone-500'>· {scopeLabel}</span>
          <span className='px-1.5 py-0.5 rounded-full bg-stone-100 border border-stone-200 font-mono text-xs font-semibold text-stone-700'>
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

      <ol
        className={
          layout === 'vertical' ? 'space-y-2' : 'flex items-stretch gap-2 overflow-x-auto pb-1'
        }
      >
        {displayVersions.map((ver) => {
          const isLatest = ver.id === latestVersion.id;
          const isRestoring = restoringId === ver.id;
          const isPreviewing = previewingId === ver.id;
          return (
            <li
              key={ver.id}
              data-testid={`artwork-version-item-${ver.id}`}
              data-version-latest={isLatest ? 'true' : 'false'}
              className={`${
                layout === 'vertical' ? 'w-full' : 'shrink-0 min-w-[152px]'
              } rounded-lg border px-2.5 py-2 flex flex-col justify-between gap-1.5 ${
                isLatest
                  ? 'border-[#EA580C] bg-[#FFF7ED]/60 ring-1 ring-[#EA580C]/40'
                  : 'border-stone-200 bg-white'
              }`}
            >
              <div className='flex items-center justify-between gap-1.5'>
                <span className='font-mono text-xs font-bold text-stone-900'>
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
                      className='inline-flex items-center justify-center w-6 h-6 rounded border border-stone-200 bg-white hover:bg-stone-100 text-stone-600 cursor-pointer disabled:opacity-50'
                    >
                      {isPreviewing ? (
                        <Loader2 className='w-3 h-3 animate-spin' aria-hidden='true' />
                      ) : (
                        <Eye className='w-3.5 h-3.5' aria-hidden='true' />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className='text-xs text-stone-500 truncate' title={ver.fileName}>
                {formatTime(ver.createdAt) || ver.fileName}
              </div>

              {(() => {
                const isDirectAi = Boolean(ver.sourceAiImageDraftId || ver.sourceAiSuggestionId);
                const isAiCleared = Boolean(ver.aiMarkClearedAt) && !isDirectAi;
                const isAiDownload = !isAiCleared && isAiDownloadBasedArtwork(ver);
                const isDeclinedDownload = !isAiCleared && hasDeclinedAiDownload(ver);
                const downloadRefs = formatAiDownloadRefs(ver.aiDownloadDraftIds, draftNumberById);
                return (
                  <>
                    {(isDirectAi || isAiDownload) && (
                      <span
                        data-testid={`artwork-version-ai-badge-${ver.id}`}
                        className={`inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold ${
                          isAiDownload
                            ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                            : 'border-violet-200 bg-violet-50 text-violet-800'
                        }`}
                      >
                        <Sparkles className='w-3 h-3' aria-hidden='true' />
                        {ver.sourceAiImageDraftId
                          ? t('artworkVersions.aiDraftSourceBadge')
                          : ver.sourceAiSuggestionId
                            ? t('artworkVersions.aiThumbnailSourceBadge')
                            : downloadRefs
                              ? t('artworkVersions.basedOnAiBadge', { refs: downloadRefs })
                              : t('artworkVersions.basedOnAiFallback')}
                      </span>
                    )}
                    {isAiCleared && (
                      <span
                        data-testid={`artwork-version-ai-cleared-badge-${ver.id}`}
                        title={`Đã gỡ dấu AI lúc ${formatTime(ver.aiMarkClearedAt!)}`}
                        className='inline-flex w-fit items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800'
                      >
                        Đã gỡ dấu AI
                      </span>
                    )}
                    {isDeclinedDownload && (
                      <span
                        data-testid={`artwork-version-ai-declined-badge-${ver.id}`}
                        title={t('artworkVersions.previouslyDownloadedAiTitle')}
                        className='inline-flex w-fit items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800'
                      >
                        {downloadRefs
                          ? t('artworkVersions.previouslyDownloadedAiBadge', {
                              refs: downloadRefs,
                            })
                          : t('artworkVersions.previouslyDownloadedAiFallback')}
                      </span>
                    )}
                  </>
                );
              })()}

              {!isLatest && allowRestore && (
                <button
                  type='button'
                  data-testid={`artwork-version-restore-${ver.id}`}
                  disabled={restoringId !== null}
                  onClick={() => void handleRestore(ver)}
                  className='w-full inline-flex items-center justify-center gap-1 rounded-md border border-orange-300 bg-orange-50 hover:bg-orange-100 px-2 py-1 text-xs font-semibold text-orange-900 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors'
                >
                  {isRestoring ? (
                    <Loader2 className='w-3 h-3 animate-spin' aria-hidden='true' />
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
