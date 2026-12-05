// Lucian UX/UI Prompt #176 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#176
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  History,
  Lock,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { translate, useTranslation } from '@/lib/i18n';
import {
  formatAiDownloadRefs,
  hasDeclinedAiDownload,
  isAiDownloadBasedArtwork,
} from '@/services/aiImageDrafts.service';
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
          <div className='rounded-xl border border-dashed border-stone-300 bg-[#FAF9F5] p-6 text-center text-xs text-stone-500'>
            {emptyMessage || t('inspector.versionsEmpty')}
          </div>
        </section>
      );
    }
    return null;
  }

  const latestVersion = scopedVersions[scopedVersions.length - 1];
  const activeVersion = scopedVersions.find((v) => v.id === selectedVersionId) ?? latestVersion;
  const displayVersions = layout === 'vertical' ? [...scopedVersions].reverse() : scopedVersions;
  const allowRestore = canRestore && !forbidden;

  // Nguồn AI của một phiên bản (TASK-425.39): nháp AI / thumbnail AI / dựa trên PNG AI đã tải / từng tải nhưng không dùng.
  const aiOriginOf = (ver: AssetReferenceDto) => {
    const isDirectAi = Boolean(ver.sourceAiImageDraftId || ver.sourceAiSuggestionId);
    const isAiCleared = Boolean(ver.aiMarkClearedAt) && !isDirectAi;
    const isAiDownload = !isAiCleared && isAiDownloadBasedArtwork(ver);
    const isDeclinedDownload = !isAiCleared && hasDeclinedAiDownload(ver);
    const downloadRefs = formatAiDownloadRefs(ver.aiDownloadDraftIds, draftNumberById);
    const label = ver.sourceAiImageDraftId
      ? t('artworkVersions.aiDraftSourceBadge')
      : ver.sourceAiSuggestionId
        ? t('artworkVersions.aiThumbnailSourceBadge')
        : downloadRefs
          ? t('artworkVersions.basedOnAiBadge', { refs: downloadRefs })
          : t('artworkVersions.basedOnAiFallback');
    return {
      isAi: isDirectAi || isAiDownload,
      isAiDownload,
      isAiCleared,
      isDeclinedDownload,
      downloadRefs,
      label,
    };
  };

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

      {/* Lucian UX/UI Prompt #176 Version filmstrip: chọn một bản để xem, chỉ một nút khôi phục cho bản đang chọn. */}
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
              className={`focus-ring inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-2.5 font-mono text-xs font-semibold transition-colors ${
                isSelected
                  ? 'bg-studio-track text-studio-ink'
                  : 'text-studio-ink-subtle hover:bg-studio-hover hover:text-studio-ink'
              }`}
            >
              v{ver.versionNumber}
              {aiOriginOf(ver).isAi && (
                <Sparkles
                  data-testid={`artwork-version-ai-mark-${ver.id}`}
                  className='h-3 w-3 text-violet-600'
                  aria-label={aiOriginOf(ver).label}
                />
              )}
              {isLatest && (
                <CheckCircle2
                  data-testid={`artwork-version-latest-badge-${ver.id}`}
                  className='h-3 w-3 text-emerald-600'
                  aria-label={t('artworkVersions.latestBadge')}
                />
              )}
            </button>
          );
        })}
      </div>

      {(() => {
        const ai = aiOriginOf(activeVersion);
        if (!ai.isAi && !ai.isAiCleared && !ai.isDeclinedDownload) return null;
        return (
          <div className='flex flex-wrap items-center gap-1'>
            {ai.isAi && (
              <span
                data-testid={`artwork-version-ai-badge-${activeVersion.id}`}
                className={`inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold ${
                  ai.isAiDownload
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                    : 'border-violet-200 bg-violet-50 text-violet-800'
                }`}
              >
                <Sparkles className='h-3 w-3' aria-hidden='true' />
                {ai.label}
              </span>
            )}
            {ai.isAiCleared && (
              <span
                data-testid={`artwork-version-ai-cleared-badge-${activeVersion.id}`}
                title={t('artworkVersions.aiMarkClearedTitle', {
                  time: formatTime(activeVersion.aiMarkClearedAt!),
                })}
                className='inline-flex w-fit items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800'
              >
                {t('artworkVersions.aiMarkClearedBadge')}
              </span>
            )}
            {ai.isDeclinedDownload && (
              <span
                data-testid={`artwork-version-ai-declined-badge-${activeVersion.id}`}
                title={t('artworkVersions.previouslyDownloadedAiTitle')}
                className='inline-flex w-fit items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800'
              >
                {ai.downloadRefs
                  ? t('artworkVersions.previouslyDownloadedAiBadge', { refs: ai.downloadRefs })
                  : t('artworkVersions.previouslyDownloadedAiFallback')}
              </span>
            )}
          </div>
        );
      })()}

      <div
        data-testid='artwork-version-detail'
        className='flex items-center justify-between gap-2 rounded-md bg-studio-paper-warm px-2 py-1.5'
      >
        <span
          className='min-w-0 truncate text-xs text-studio-ink-subtle'
          title={activeVersion.fileName}
        >
          {formatTime(activeVersion.createdAt) || activeVersion.fileName}
        </span>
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
              className='focus-ring inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-studio-ink-muted hover:bg-studio-track disabled:opacity-50'
            >
              {previewingId === activeVersion.id ? (
                <Spinner size='xs' tone='current' label={t('common.loading')} />
              ) : (
                <Eye className='h-3.5 w-3.5' aria-hidden='true' />
              )}
            </button>
          )}
          {activeVersion.id === latestVersion.id ? (
            <span className='text-xs font-semibold text-emerald-700'>
              {t('artworkVersions.latestBadge')}
            </span>
          ) : (
            allowRestore && (
              <button
                type='button'
                data-testid={`artwork-version-restore-${activeVersion.id}`}
                disabled={restoringId !== null}
                onClick={() => void handleRestore(activeVersion)}
                className='focus-ring inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md border border-studio-accent-border bg-studio-accent-soft px-2 text-xs font-semibold text-orange-900 transition-colors hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50'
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
            )
          )}
        </div>
      </div>
    </section>
  );
};
