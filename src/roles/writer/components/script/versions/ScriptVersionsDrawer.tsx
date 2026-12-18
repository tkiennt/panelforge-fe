// src/roles/writer/components/script/versions/ScriptVersionsDrawer.tsx
/**
 * Lịch sử commit của kịch bản chương (Lưu = commit, Gửi duyệt = push), hiện như git log:
 * mã băm rút gọn, ghi chú, thời gian, nhãn bản đang gửi duyệt. Chọn một bản để xem diff với bản trước nó,
 * hoặc "So với bản đã gửi duyệt" để xem những gì Writer đã sửa sau lần push gần nhất.
 * SCR-23: Khôi phục cả kịch bản theo ScriptVersion (POST /api/chapters/{chapterId}/script-versions/{versionId}/restore).
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  GitCommitVertical,
  GitCompare,
  History,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  chapterService,
  type SaveChapterScriptResult,
  type ScriptVersionSummaryDto,
} from '@/services/chapter.service';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';
import type { VersionCommentKind } from '@/shared/features/script-review/versionCommentFilter';
import { EMPTY_BASE, WORKING_COPY, shortHash } from '@/shared/features/script-versions/versionDiff';
import { Badge, Button, Spinner, useClientPagination } from '@/shared/ui';

export type { VersionCommentKind };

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
      className='flex h-full w-full shrink-0 flex-col border-l border-studio-line bg-studio-paper-card shadow-lg xl:w-[460px] 2xl:w-[520px]'
    >
      <div className='flex items-center justify-between gap-3 border-b border-studio-line bg-studio-paper-warm p-4'>
        <div className='flex min-w-0 items-center gap-2.5'>
          <div className='shrink-0 rounded-xl border border-studio-accent/20 bg-studio-accent-soft p-2 text-studio-accent-text'>
            <History className='h-4 w-4' />
          </div>
          <div className='min-w-0'>
            <h3 className='truncate font-serif text-sm font-bold text-studio-ink'>
              {t('scriptStudio.versions.title')}
            </h3>
          </div>
        </div>
        <button
          type='button'
          onClick={onClose}
          aria-label={t('scriptStudio.versions.close')}
          className='cursor-pointer rounded-lg p-1.5 text-studio-ink-muted transition-colors hover:bg-studio-paper hover:text-studio-ink'
        >
          <X className='h-4 w-4' />
        </button>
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
        <div className='min-h-0 flex-1 overflow-y-auto'>
          <div className='border-b border-studio-line-soft p-3'>
            <button
              type='button'
              data-testid='compare-with-pushed-btn'
              disabled={!pushedVersionId}
              onClick={() =>
                pushedVersionId && setSelection({ from: pushedVersionId, to: WORKING_COPY })
              }
              className='flex w-full items-center justify-center gap-1.5 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-3 py-2 text-xs font-semibold text-studio-ink hover:border-studio-accent-border hover:text-orange-800 disabled:cursor-not-allowed disabled:opacity-50'
            >
              <GitCompare className='h-3.5 w-3.5' />
              {t('scriptStudio.versions.compareWithPushed')}
            </button>
            {hasUnpushed && (
              <p className='mt-2 text-xs text-amber-800'>{t('scriptStudio.versions.unpushed')}</p>
            )}
          </div>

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
            <p className='p-4 text-xs text-studio-ink-subtle'>{t('scriptStudio.versions.none')}</p>
          ) : (
            <ol className='py-1'>
              {versions.slice(0, shownChunks * VERSION_CHUNK).map((v, i) => {
                const parent = versions[i + 1];
                const isPushed = v.id === pushedVersionId;
                const isHead = i === 0;
                const isRestoring = restoringId === v.id;
                return (
                  <li
                    key={v.id}
                    className={`flex items-start justify-between gap-2 px-3 py-2.5 hover:bg-studio-paper-warm ${
                      isPushed ? 'bg-studio-accent-soft/60' : ''
                    }`}
                  >
                    <button
                      type='button'
                      title={t('scriptStudio.versions.viewChanges')}
                      onClick={() => setSelection({ from: parent?.id ?? EMPTY_BASE, to: v.id })}
                      className='flex min-w-0 flex-1 cursor-pointer gap-2.5 text-left'
                    >
                      <GitCommitVertical
                        className={`mt-0.5 h-4 w-4 shrink-0 ${isPushed ? 'text-orange-600' : 'text-studio-ink-faint'}`}
                      />
                      <div className='min-w-0 flex-1'>
                        <div className='flex flex-wrap items-center gap-1.5 text-xs'>
                          <span className='font-semibold text-studio-ink'>v{v.versionNumber}</span>
                          <code className='rounded bg-studio-hover px-1 font-mono text-xs text-studio-ink-muted'>
                            #{shortHash(v.contentHash)}
                          </code>
                          {isPushed && (
                            <Badge tone='brand' appearance='solid' size='sm'>
                              {t('scriptStudio.versions.pushedBadge')}
                            </Badge>
                          )}
                          {isHead && !isPushed && (
                            <Badge tone='neutral' size='sm'>
                              {t('scriptStudio.versions.head')}
                            </Badge>
                          )}
                          {v.source === 'Import' && (
                            <Badge tone='info' size='sm'>
                              {t('scriptStudio.versions.sourceImport')}
                            </Badge>
                          )}
                          {v.source === 'Restore' && v.restoredFromVersionNumber != null && (
                            <Badge tone='neutral' size='sm'>
                              {t('scriptStudio.versions.sourceRestore', {
                                n: v.restoredFromVersionNumber,
                              })}
                            </Badge>
                          )}
                        </div>
                        <p className='mt-0.5 truncate text-xs text-studio-ink-muted'>
                          {v.message || t('scriptStudio.versions.noMessage')}
                        </p>
                        <p className='mt-0.5 text-xs text-studio-ink-subtle'>
                          {v.authorName ?? ''} · {dateFormat(v.createdAt)} ·{' '}
                          {v.submittedAt
                            ? t('scriptStudio.versions.pushed')
                            : t('scriptStudio.versions.committed')}
                        </p>
                      </div>
                    </button>
                    {onShowComments && (!!v.openCommentCount || !!v.resolvedCommentCount) && (
                      <div className='mt-0.5 flex shrink-0 flex-col items-end gap-1'>
                        {!!v.openCommentCount && (
                          <Button
                            size='sm'
                            variant='warning'
                            data-testid={`version-open-comments-${v.id}`}
                            onClick={() => onShowComments(v, 'open')}
                          >
                            {t('scriptStudio.versions.openComments', { n: v.openCommentCount })}
                          </Button>
                        )}
                        {!!v.resolvedCommentCount && (
                          <Button
                            size='sm'
                            variant='ghost'
                            data-testid={`version-resolved-comments-${v.id}`}
                            onClick={() => onShowComments(v, 'resolved')}
                          >
                            {t('scriptStudio.versions.resolvedComments', {
                              n: v.resolvedCommentCount,
                            })}
                          </Button>
                        )}
                      </div>
                    )}
                    {!isHead && canRestore && (
                      <button
                        type='button'
                        data-testid={`restore-script-version-${v.id}`}
                        disabled={!!restoringId}
                        onClick={() => void handleRestoreVersion(v)}
                        className='mt-0.5 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-studio-accent-border bg-studio-accent-soft px-2.5 py-1 text-xs font-semibold text-orange-800 hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50'
                      >
                        {isRestoring ? (
                          <Spinner size='xs' tone='brand' />
                        ) : (
                          <RotateCcw className='h-3 w-3' />
                        )}
                        <span>
                          {isRestoring
                            ? t('scriptStudio.versions.restoring')
                            : t('scriptStudio.versions.restoreBtn')}
                        </span>
                      </button>
                    )}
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
      )}
    </div>
  );
};
