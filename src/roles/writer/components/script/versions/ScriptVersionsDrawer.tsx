// src/roles/writer/components/script/versions/ScriptVersionsDrawer.tsx
/**
 * Lịch sử phiên bản của kịch bản chương, mở đè bên phải bàn viết. Đánh dấu hai bản để so sánh,
 * bấm số bản để xem thay đổi so với bản trước nó, hoặc "So với bản đã gửi duyệt" để xem những gì Writer đã sửa sau lần push gần nhất.
 * SCR-23: Khôi phục cả kịch bản theo ScriptVersion (POST /api/chapters/{chapterId}/script-versions/{versionId}/restore).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, History, RefreshCw, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  chapterService,
  type SaveChapterScriptResult,
  type ScriptVersionSummaryDto,
} from '@/services/chapter.service';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';
import type { VersionCommentKind } from '@/shared/features/script-review/versionCommentFilter';
import { EMPTY_BASE, WORKING_COPY } from '@/shared/features/script-versions/versionDiff';
import { cn } from '@/lib/utils';
import { Badge, Button, IconButton, Spinner, useClientPagination } from '@/shared/ui';

const VERSION_CHUNK = 20;

interface ScriptVersionsDrawerProps {
  chapterId: string;
  /** ID phiên bản mới nhất client đang thấy (BR-11); nếu không truyền sẽ lấy từ danh sách phiên bản. */
  expectedRevisionId?: string | null;
  canRestore?: boolean;
  /** Bản đang gửi duyệt (push) — Editor đọc bản này. */
  pushedVersionId?: string | null;
  /** Đổi giá trị để nạp lại danh sách (sau mỗi lần lưu / gửi duyệt / khôi phục). */
  refreshKey?: unknown;
  onRestored?: (result: SaveChapterScriptResult, fromVersionNumber: number) => void | Promise<void>;
  onConflict?: (message: string) => void | Promise<void>;
  /** VER-2: mở danh sách góp ý lọc theo bản (mở trên bản / đã sửa trong bản). */
  onShowComments?: (version: ScriptVersionSummaryDto, kind: VersionCommentKind) => void;
  onClose: () => void;
}

type Selection = { from: string; to: string } | null;

export const ScriptVersionsDrawer: React.FC<ScriptVersionsDrawerProps> = ({
  chapterId,
  expectedRevisionId,
  canRestore = false,
  pushedVersionId,
  refreshKey,
  onRestored,
  onConflict,
  onShowComments,
  onClose,
}) => {
  const { t, lang } = useTranslation('production');
  const [versions, setVersions] = useState<ScriptVersionSummaryDto[] | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreIsConflict, setRestoreIsConflict] = useState(false);
  const [restoreWarnings, setRestoreWarnings] = useState<string[]>([]);
  const [reloading, setReloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [picked, setPicked] = useState<string[]>([]);

  const loadVersions = useCallback(async () => {
    setError(null);
    try {
      const list = await chapterService.getScriptVersions(chapterId);
      setVersions(list);
    } catch (err: any) {
      setError(err?.message || t('scriptStudio.versions.loading'));
    }
  }, [chapterId, t]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    chapterService
      .getScriptVersions(chapterId)
      .then((list) => !cancelled && setVersions(list))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [chapterId, refreshKey]);

  // "Xem thêm": số trang của hook là số đợt 20 bản đã mở; nạp lại danh sách thì quay về đợt đầu.
  const allVersions = versions ?? [];
  const {
    page: shownChunks,
    totalPages: totalChunks,
    setPage: setShownChunks,
  } = useClientPagination(allVersions, VERSION_CHUNK, `${chapterId}|${String(refreshKey)}`);

  // Bản cũ trước, bản mới sau, bất kể thứ tự đánh dấu.
  const pair = allVersions
    .filter((v) => picked.includes(v.id))
    .sort((a, b) => a.versionNumber - b.versionNumber);

  const pushed = versions?.find((v) => v.id === pushedVersionId);
  const head = versions?.[0];
  const hasUnpushed = !!head && !!pushed && head.contentHash !== pushed.contentHash;

  const handleRestoreVersion = async (version: ScriptVersionSummaryDto) => {
    if (restoringId) return;
    setRestoringId(version.id);
    setRestoreError(null);
    setRestoreIsConflict(false);
    setRestoreWarnings([]);
    const effectiveExpectedId =
      expectedRevisionId !== undefined ? expectedRevisionId : (head?.id ?? null);
    try {
      const res = await chapterService.restoreScriptVersion(
        chapterId,
        version.id,
        effectiveExpectedId,
      );
      setRestoreWarnings(Array.isArray(res?.warnings) ? res.warnings.filter(Boolean) : []);
      await onRestored?.(res, version.versionNumber);
      if (!onRestored) {
        await loadVersions();
      }
    } catch (err: any) {
      if (err?.code === 'CONFLICT' || err?.status === 409) {
        const msg = err?.message?.trim() || t('scriptStudio.versions.restoreConflict');
        setRestoreError(msg);
        setRestoreIsConflict(true);
        await onConflict?.(msg);
        await loadVersions();
      } else {
        setRestoreError(err?.message || t('scriptStudio.gn.saveFailed'));
      }
    } finally {
      setRestoringId(null);
    }
  };

  const handleReloadAfterConflict = async () => {
    if (reloading) return;
    setReloading(true);
    try {
      if (onConflict && restoreError) {
        await onConflict(restoreError);
      }
      await loadVersions();
      setRestoreError(null);
      setRestoreIsConflict(false);
    } finally {
      setReloading(false);
    }
  };

  const dateFormat = (iso: string) =>
    new Date(iso).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-GB', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div
      data-testid='script-versions-drawer'
      role='dialog'
      aria-labelledby='script-versions-title'
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className='absolute inset-y-0 right-0 z-40 flex w-[420px] max-w-full flex-col border-l border-studio-line bg-studio-raised shadow-xl'
    >
      <div className='flex shrink-0 items-center justify-between gap-3 border-b border-studio-line px-6 py-3'>
        <h3
          id='script-versions-title'
          className='flex min-w-0 items-center gap-2 text-base font-bold text-studio-ink'
        >
          <History className='size-4 shrink-0 text-studio-accent-text' aria-hidden='true' />
          <span className='truncate'>{t('scriptStudio.versions.title')}</span>
        </h3>
        <IconButton
          size='sm'
          variant='ghost'
          autoFocus
          icon={<X aria-hidden='true' />}
          aria-label={t('scriptStudio.versions.close')}
          onClick={onClose}
        />
      </div>

      {selection ? (
        <div className='flex min-h-0 flex-1 flex-col'>
          <button
            type='button'
            onClick={() => setSelection(null)}
            className='flex items-center gap-1.5 border-b border-studio-line-soft px-3 py-2 text-xs font-semibold text-studio-ink-muted hover:bg-studio-paper-warm'
          >
            <ArrowLeft className='h-3.5 w-3.5' />
            {t('scriptStudio.versions.back')}
          </button>
          <ScriptVersionDiff
            key={`${selection.from}>${selection.to}:${String(refreshKey ?? '')}`}
            chapterId={chapterId}
            defaultFromId={selection.from}
            defaultToId={selection.to}
            allowWorkingCopy
          />
        </div>
      ) : (
        <>
          <div className='min-h-0 flex-1 overflow-y-auto'>
            {restoreError && (
              <div
                role='alert'
                data-testid='script-versions-restore-error'
                className='mx-3 mt-3 space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800'
              >
                <div className='flex items-start gap-1.5'>
                  <AlertTriangle className='mt-0.5 h-3.5 w-3.5 shrink-0' />
                  <div className='min-w-0 flex-1 space-y-1'>
                    <p>{restoreError}</p>
                    {restoreIsConflict && (
                      <p className='text-rose-700'>
                        {t('scriptStudio.versions.restoreConflictHint')}
                      </p>
                    )}
                  </div>
                </div>
                {restoreIsConflict && (
                  <button
                    type='button'
                    data-testid='script-versions-reload-btn'
                    disabled={reloading}
                    onClick={() => void handleReloadAfterConflict()}
                    className='inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-300 bg-studio-paper-pure px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50'
                  >
                    {reloading ? (
                      <Spinner size='xs' tone='current' label={t('common.loading')} />
                    ) : (
                      <RefreshCw className='h-3 w-3' />
                    )}
                    <span>{t('scriptStudio.versions.reloadBtn')}</span>
                  </button>
                )}
              </div>
            )}

            {restoreWarnings.length > 0 && (
              <div
                role='status'
                data-testid='script-versions-restore-warnings'
                className='mx-3 mt-3 space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950'
              >
                <div className='flex items-center gap-1.5 font-semibold'>
                  <AlertTriangle className='h-3.5 w-3.5 shrink-0 text-amber-700' />
                  <span>{t('scriptStudio.versions.restoreWarningsTitle')}</span>
                </div>
                <ul className='list-disc space-y-0.5 pl-4'>
                  {restoreWarnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {error ? (
              <p className='p-4 text-xs text-rose-700'>{error}</p>
            ) : !versions ? (
              <div className='flex items-center gap-2 p-4 text-xs text-studio-ink-subtle'>
                <Spinner size='sm' tone='muted' /> {t('scriptStudio.versions.loading')}
              </div>
            ) : versions.length === 0 ? (
              <p className='p-4 text-xs text-studio-ink-subtle'>
                {t('scriptStudio.versions.none')}
              </p>
            ) : (
              <ol className='divide-y divide-studio-line'>
                {versions.slice(0, shownChunks * VERSION_CHUNK).map((v, i) => {
                  const parent = versions[i + 1];
                  const isHead = i === 0;
                  const isRestoring = restoringId === v.id;
                  const isPicked = picked.includes(v.id);
                  const status = v.submittedAt
                    ? { tone: 'info' as const, label: t('scriptStudio.versions.pushedBadge') }
                    : isHead
                      ? { tone: 'neutral' as const, label: t('scriptStudio.versions.head') }
                      : null;
                  return (
                    <li
                      key={v.id}
                      className={cn('flex gap-2 px-4 py-3', isPicked && 'bg-studio-accent-soft/50')}
                    >
                      <input
                        type='checkbox'
                        checked={isPicked}
                        aria-label={t('scriptStudio.versions.pick', { n: v.versionNumber })}
                        onChange={() =>
                          // Chọn bản thứ ba thì bỏ bản chọn sớm nhất: luôn so đúng hai bản.
                          setPicked((prev) =>
                            prev.includes(v.id)
                              ? prev.filter((id) => id !== v.id)
                              : [...prev, v.id].slice(-2),
                          )
                        }
                        className='focus-ring mt-0.5 size-4 shrink-0 cursor-pointer accent-studio-accent'
                      />
                      <div className='min-w-0 flex-1'>
                        <div className='flex items-start justify-between gap-2'>
                          <div className='flex min-w-0 flex-wrap items-center gap-1.5'>
                            <button
                              type='button'
                              title={t('scriptStudio.versions.viewChanges')}
                              onClick={() =>
                                setSelection({ from: parent?.id ?? EMPTY_BASE, to: v.id })
                              }
                              className='focus-ring cursor-pointer rounded text-sm font-bold text-studio-ink hover:underline'
                            >
                              v{v.versionNumber}
                            </button>
                            {status && (
                              <Badge tone={status.tone} size='sm'>
                                {status.label}
                              </Badge>
                            )}
                            {v.source === 'Import' && (
                              <Badge tone='neutral' size='sm'>
                                {t('scriptStudio.versions.sourceImport')}
                              </Badge>
                            )}
                            {!status && v.source !== 'Import' && v.source !== 'Restore' && (
                              <span className='text-xs text-studio-ink-muted'>
                                {t('scriptStudio.versions.saved')}
                              </span>
                            )}
                          </div>
                          <time
                            dateTime={v.createdAt}
                            className='shrink-0 font-mono text-xs text-studio-ink-muted'
                          >
                            {dateFormat(v.createdAt)}
                          </time>
                        </div>
                        <div className='mt-1 flex items-end justify-between gap-2'>
                          <div className='min-w-0 text-xs text-studio-ink-muted'>
                            <p className='flex flex-wrap gap-x-1'>
                              {v.authorName && <span>{v.authorName}</span>}
                              {v.source === 'Restore' && v.restoredFromVersionNumber != null && (
                                <span>
                                  {t('scriptStudio.versions.sourceRestore', {
                                    n: v.restoredFromVersionNumber,
                                  })}
                                </span>
                              )}
                            </p>
                            {/* Không có ghi chú thì máy chủ tự đặt "Phiên bản n", trùng với số bản ở trên. */}
                            {v.message && v.message !== `Phiên bản ${v.versionNumber}` && (
                              <p className='truncate'>{v.message}</p>
                            )}
                            {onShowComments &&
                              (!!v.openCommentCount || !!v.resolvedCommentCount) && (
                                <p className='mt-1 flex flex-wrap gap-x-3'>
                                  {!!v.openCommentCount && (
                                    <button
                                      type='button'
                                      data-testid={`version-open-comments-${v.id}`}
                                      className='focus-ring cursor-pointer rounded font-semibold text-studio-warning hover:underline'
                                      onClick={() => onShowComments(v, 'open')}
                                    >
                                      {t('scriptStudio.versions.openComments', {
                                        n: v.openCommentCount,
                                      })}
                                    </button>
                                  )}
                                  {!!v.resolvedCommentCount && (
                                    <button
                                      type='button'
                                      data-testid={`version-resolved-comments-${v.id}`}
                                      className='focus-ring cursor-pointer rounded font-semibold hover:underline'
                                      onClick={() => onShowComments(v, 'resolved')}
                                    >
                                      {t('scriptStudio.versions.resolvedComments', {
                                        n: v.resolvedCommentCount,
                                      })}
                                    </button>
                                  )}
                                </p>
                              )}
                          </div>
                          {!isHead && canRestore && (
                            <button
                              type='button'
                              data-testid={`restore-script-version-${v.id}`}
                              disabled={!!restoringId}
                              onClick={() => void handleRestoreVersion(v)}
                              className='focus-ring shrink-0 cursor-pointer rounded text-xs font-semibold text-studio-accent-text hover:underline disabled:cursor-not-allowed disabled:opacity-50'
                            >
                              {isRestoring
                                ? t('scriptStudio.versions.restoring')
                                : t('scriptStudio.versions.restoreBtn')}
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {versions && shownChunks < totalChunks && (
              <div className='px-3 pb-3'>
                <Button
                  size='sm'
                  variant='secondary'
                  className='w-full'
                  data-testid='script-versions-load-more'
                  onClick={() => setShownChunks(shownChunks + 1)}
                >
                  {t('scriptStudio.versions.loadMore', {
                    shown: Math.min(shownChunks * VERSION_CHUNK, versions.length),
                    total: versions.length,
                  })}
                </Button>
              </div>
            )}
          </div>
          {allVersions.length > 0 && (
            <div className='shrink-0 space-y-2 border-t border-studio-line bg-studio-zone p-4'>
              <Button
                variant='primary'
                className='w-full'
                data-testid='compare-picked-versions-btn'
                disabled={pair.length !== 2}
                onClick={() => setSelection({ from: pair[0].id, to: pair[1].id })}
              >
                {pair.length === 2
                  ? t('scriptStudio.versions.comparePair', {
                      from: pair[0].versionNumber,
                      to: pair[1].versionNumber,
                    })
                  : t('scriptStudio.versions.pickTwo')}
              </Button>
              {pushedVersionId && (
                <Button
                  className='w-full'
                  data-testid='compare-with-pushed-btn'
                  onClick={() => setSelection({ from: pushedVersionId, to: WORKING_COPY })}
                >
                  {t('scriptStudio.versions.compareWithPushed')}
                </Button>
              )}
              {hasUnpushed && (
                <p className='text-xs text-studio-warning'>{t('scriptStudio.versions.unpushed')}</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
