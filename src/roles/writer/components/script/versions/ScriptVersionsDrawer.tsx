// src/roles/writer/components/script/versions/ScriptVersionsDrawer.tsx
/**
 * Lịch sử phiên bản của kịch bản chương, mở đè bên phải bàn viết. Bấm một dòng để xem bản đó khác bản trước ở đâu;
 * trong màn đó đổi được bản để so và khôi phục. Dòng "Bản đang viết" chỉ hiện khi còn thay đổi chưa gửi duyệt.
 * Tab Nguồn gốc của chương (F-19) chỉ hiện khi có `provenanceSeriesId`.
 * SCR-23: Khôi phục cả kịch bản theo ScriptVersion (POST /api/chapters/{chapterId}/script-versions/{versionId}/restore).
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ChevronRight, RefreshCw, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  chapterService,
  type SaveChapterScriptResult,
  type ScriptVersionSummaryDto,
} from '@/services/chapter.service';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';
import type { VersionCommentKind } from '@/shared/features/script-review/versionCommentFilter';
import { EMPTY_BASE, WORKING_COPY } from '@/shared/features/script-versions/versionDiff';
import { ChapterProvenanceContent } from '@/shared/features/provenance/ChapterProvenanceContent';
import {
  provenanceTabsFor,
  type ProvenanceTab,
} from '@/shared/features/provenance/provenanceRules';
import { cn } from '@/lib/utils';
import { Button, IconButton, Pressable, Spinner, Tabs, useClientPagination } from '@/shared/ui';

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
  /** Truyền khi người xem được đọc báo cáo nguồn gốc: ngăn có thêm tab Nguồn gốc, chỉ đọc. */
  provenanceSeriesId?: string;
  onClose: () => void;
}

type Selection = { from: string; to: string } | null;

/** Cả dòng bấm được: vùng bấm của nút số bản phủ hết dòng, link góp ý nằm trên nó. */
const ROW = 'relative flex items-center gap-3 px-5 py-3.5 hover:bg-studio-hover';
const ROW_LINK =
  'text-sm font-bold text-studio-ink after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-studio-focus-ring';

const BackBar: React.FC<{
  label: string;
  title: string;
  meta?: string;
  onBack: () => void;
}> = ({ label, title, meta, onBack }) => (
  <div className='flex min-h-12 shrink-0 items-center gap-2 border-b border-studio-line-soft px-3'>
    <IconButton
      size='sm'
      variant='ghost'
      autoFocus
      icon={<ArrowLeft aria-hidden='true' />}
      aria-label={label}
      title={label}
      onClick={onBack}
    />
    <h4 className='text-sm font-bold text-studio-ink'>{title}</h4>
    {meta && <span className='truncate text-xs text-studio-ink-muted'>{meta}</span>}
  </div>
);

export const ScriptVersionsDrawer: React.FC<ScriptVersionsDrawerProps> = ({
  chapterId,
  expectedRevisionId,
  canRestore = false,
  pushedVersionId,
  refreshKey,
  onRestored,
  onConflict,
  onShowComments,
  provenanceSeriesId,
  onClose,
}) => {
  const { t, lang } = useTranslation('production');
  const idPrefix = useId();
  const [tab, setTab] = useState<'versions' | 'origin'>('versions');
  const [originView, setOriginView] = useState<ProvenanceTab | null>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const [versions, setVersions] = useState<ScriptVersionSummaryDto[] | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreIsConflict, setRestoreIsConflict] = useState(false);
  const [restoreWarnings, setRestoreWarnings] = useState<string[]>([]);
  const [reloading, setReloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);

  const [draftHash, setDraftHash] = useState<string | null>(null);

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
    // Thiếu bản đang viết thì danh sách phiên bản vẫn dùng được.
    void (async () => {
      try {
        const draft = await chapterService.getScriptWorkingCopy(chapterId);
        if (!cancelled) setDraftHash(draft?.contentHash ?? null);
      } catch {
        if (!cancelled) setDraftHash(null);
      }
    })();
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
  // Vừa lưu xong thì bản đang viết trùng bản mới nhất: chỉ hiện khi nội dung thật sự khác.
  const showDraft = !!pushedVersionId && !!head && !!draftHash && draftHash !== head.contentHash;
  const selected = selection && versions?.find((v) => v.id === selection.to);

  const goBack = () => {
    setSelection(null);
    setOriginView(null);
    // Nút vừa bấm biến mất: giữ focus trong ngăn để Escape vẫn đóng được.
    drawerRef.current?.focus();
  };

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
      // Về danh sách: bản mới, lưu ý hoặc lỗi đều hiện ở đó.
      goBack();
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
      ref={drawerRef}
      tabIndex={-1}
      data-testid='script-versions-drawer'
      role='dialog'
      aria-labelledby='script-versions-title'
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className='absolute inset-y-0 right-0 z-40 flex w-[560px] max-w-full flex-col border-l border-studio-ink bg-studio-paper-pure outline-none'
    >
      <div className='flex min-h-12 shrink-0 items-center justify-between gap-3 px-5'>
        <h3
          id='script-versions-title'
          className='min-w-0 truncate text-base font-bold text-studio-ink'
        >
          {t('scriptStudio.versions.title')}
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

      {provenanceSeriesId ? (
        <Tabs
          idPrefix={idPrefix}
          aria-label={t('scriptStudio.versions.title')}
          className='shrink-0 px-5'
          items={[
            { id: 'versions', label: t('scriptStudio.versions.listTab') },
            { id: 'origin', label: t('scriptStudio.versions.originTab') },
          ]}
          value={tab}
          onChange={(id) => setTab(id as typeof tab)}
        />
      ) : (
        <div className='border-b border-studio-line-soft' />
      )}

      {provenanceSeriesId && tab === 'origin' ? (
        <div
          role='tabpanel'
          id={`${idPrefix}-panel-origin`}
          aria-labelledby={`${idPrefix}-tab-origin`}
          className='flex min-h-0 flex-1 flex-col'
        >
          {originView ? (
            <>
              <BackBar
                label={t('scriptStudio.versions.backToOrigin')}
                title={t(`scriptStudio.versions.origin.${originView}.title`)}
                onBack={goBack}
              />
              <div className='custom-scrollbar min-h-0 flex-1 overflow-y-auto p-5'>
                {/* Bàn viết chỉ đọc nguồn gốc: vai Writer nên không có nút khôi phục trang. */}
                <ChapterProvenanceContent
                  key={chapterId}
                  seriesId={provenanceSeriesId}
                  chapterId={chapterId}
                  viewerRole='Writer'
                  tab={originView}
                />
              </div>
            </>
          ) : (
            <ul className='divide-y divide-studio-line-soft border-b border-studio-line-soft'>
              {provenanceTabsFor('Writer').map((id) => (
                <li key={id}>
                  <Pressable
                    data-testid={`origin-${id}`}
                    onClick={() => setOriginView(id)}
                    className='flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-studio-hover'
                  >
                    <span className='min-w-0'>
                      <span className='block text-sm font-bold text-studio-ink'>
                        {t(`scriptStudio.versions.origin.${id}.title`)}
                      </span>
                      <span className='mt-0.5 block text-xs text-studio-ink-muted'>
                        {t(`scriptStudio.versions.origin.${id}.hint`)}
                      </span>
                    </span>
                    <ChevronRight
                      className='size-4 shrink-0 text-studio-ink-muted'
                      aria-hidden='true'
                    />
                  </Pressable>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : selection ? (
        <div className='flex min-h-0 flex-1 flex-col'>
          <BackBar
            label={t('scriptStudio.versions.back')}
            title={selected ? `v${selected.versionNumber}` : t('scriptStudio.versions.draft')}
            meta={
              selected &&
              [selected.authorName, dateFormat(selected.createdAt)].filter(Boolean).join(' · ')
            }
            onBack={goBack}
          />
          <div className='flex min-h-0 flex-1 flex-col'>
            <ScriptVersionDiff
              key={`${selection.from}>${selection.to}:${String(refreshKey ?? '')}`}
              chapterId={chapterId}
              defaultFromId={selection.from}
              defaultToId={selection.to}
              allowWorkingCopy={showDraft}
              lockTo
            />
          </div>
          {selected && canRestore && selected.id !== head?.id && (
            <div className='shrink-0 border-t border-studio-line px-5 py-4'>
              <Button
                variant='primary'
                className='w-full'
                data-testid={`restore-script-version-${selected.id}`}
                loading={restoringId === selected.id}
                onClick={() => void handleRestoreVersion(selected)}
              >
                {t('scriptStudio.versions.restoreTo', { n: selected.versionNumber })}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className='min-h-0 flex-1 overflow-y-auto'>
          {restoreError && (
            <div
              role='alert'
              data-testid='script-versions-restore-error'
              className='mx-5 mt-4 space-y-2 border border-studio-danger bg-studio-paper-pure p-3 text-xs text-studio-danger'
            >
              <div className='flex items-start gap-1.5'>
                <AlertTriangle className='mt-0.5 h-3.5 w-3.5 shrink-0' />
                <div className='min-w-0 flex-1 space-y-1'>
                  <p>{restoreError}</p>
                  {restoreIsConflict && (
                    <p className='text-studio-danger'>
                      {t('scriptStudio.versions.restoreConflictHint')}
                    </p>
                  )}
                </div>
              </div>
              {restoreIsConflict && (
                <Pressable
                  data-testid='script-versions-reload-btn'
                  disabled={reloading}
                  onClick={() => void handleReloadAfterConflict()}
                  className='inline-flex items-center gap-1 border border-studio-danger bg-studio-paper-pure px-2.5 py-1 text-xs font-semibold text-studio-danger hover:bg-studio-danger-soft'
                >
                  {reloading ? (
                    <Spinner size='xs' tone='current' label={t('common.loading')} />
                  ) : (
                    <RefreshCw className='h-3 w-3' />
                  )}
                  <span>{t('scriptStudio.versions.reloadBtn')}</span>
                </Pressable>
              )}
            </div>
          )}

          {restoreWarnings.length > 0 && (
            <div
              role='status'
              data-testid='script-versions-restore-warnings'
              className='mx-5 mt-4 space-y-1 border border-studio-accent bg-studio-paper-pure p-3 text-xs text-studio-ink'
            >
              <div className='flex items-center gap-1.5 font-semibold'>
                <AlertTriangle className='h-3.5 w-3.5 shrink-0 text-studio-accent-text' />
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
            <p className='p-5 text-xs text-studio-danger'>{error}</p>
          ) : !versions ? (
            <div className='flex items-center gap-2 p-5 text-xs text-studio-ink-subtle'>
              <Spinner size='sm' tone='muted' /> {t('scriptStudio.versions.loading')}
            </div>
          ) : versions.length === 0 ? (
            <p className='p-5 text-xs text-studio-ink-subtle'>{t('scriptStudio.versions.none')}</p>
          ) : (
            <ol className='divide-y divide-studio-line-soft border-b border-studio-line-soft'>
              {showDraft && pushedVersionId && (
                <li className={ROW}>
                  <div className='min-w-0 flex-1'>
                    <Pressable
                      data-testid='compare-with-pushed-btn'
                      onClick={() => setSelection({ from: pushedVersionId, to: WORKING_COPY })}
                      className={ROW_LINK}
                    >
                      {t('scriptStudio.versions.draft')}
                    </Pressable>
                    <p className='mt-1 flex items-center gap-1.5 text-xs text-studio-ink-muted'>
                      <span aria-hidden='true' className='size-2 shrink-0 bg-studio-accent' />
                      {t('scriptStudio.versions.unpushed')}
                    </p>
                  </div>
                  <ChevronRight
                    className='size-4 shrink-0 text-studio-ink-muted'
                    aria-hidden='true'
                  />
                </li>
              )}
              {versions.slice(0, shownChunks * VERSION_CHUNK).map((v, i) => {
                const isHead = i === 0;
                const label = v.submittedAt
                  ? t('scriptStudio.versions.pushedBadge')
                  : isHead
                    ? t(
                        hasUnpushed
                          ? 'scriptStudio.versions.headUnpushed'
                          : 'scriptStudio.versions.head',
                      )
                    : null;
                return (
                  <li key={v.id} className={ROW}>
                    <div className='min-w-0 flex-1 text-xs text-studio-ink-muted'>
                      <p className='flex flex-wrap items-baseline gap-x-3'>
                        <Pressable
                          title={t('scriptStudio.versions.viewChanges')}
                          onClick={() =>
                            setSelection({ from: versions[i + 1]?.id ?? EMPTY_BASE, to: v.id })
                          }
                          className={ROW_LINK}
                        >
                          v{v.versionNumber}
                        </Pressable>
                        {label && (
                          <span className='inline-flex items-center gap-1.5'>
                            <span
                              aria-hidden='true'
                              className={cn(
                                'size-2 shrink-0',
                                isHead && hasUnpushed ? 'bg-studio-accent' : 'bg-studio-ink',
                              )}
                            />
                            {label}
                          </span>
                        )}
                        {v.source === 'Import' && (
                          <span>{t('scriptStudio.versions.sourceImport')}</span>
                        )}
                        {v.source === 'Restore' && v.restoredFromVersionNumber != null && (
                          <span>
                            {t('scriptStudio.versions.sourceRestore', {
                              n: v.restoredFromVersionNumber,
                            })}
                          </span>
                        )}
                      </p>
                      <p className='mt-1'>
                        {[v.authorName, dateFormat(v.createdAt)].filter(Boolean).join(' · ')}
                      </p>
                      {/* Không có ghi chú thì máy chủ tự đặt "Phiên bản n", trùng với số bản ở trên. */}
                      {v.message && v.message !== `Phiên bản ${v.versionNumber}` && (
                        <p className='mt-1 truncate text-studio-ink'>{v.message}</p>
                      )}
                      {onShowComments && (!!v.openCommentCount || !!v.resolvedCommentCount) && (
                        <p className='relative z-10 mt-1 flex w-fit flex-wrap gap-x-3'>
                          {!!v.openCommentCount && (
                            <Pressable
                              data-testid={`version-open-comments-${v.id}`}
                              className='rounded font-semibold text-studio-accent-text hover:underline'
                              onClick={() => onShowComments(v, 'open')}
                            >
                              {t('scriptStudio.versions.openComments', {
                                n: v.openCommentCount,
                              })}
                            </Pressable>
                          )}
                          {!!v.resolvedCommentCount && (
                            <Pressable
                              data-testid={`version-resolved-comments-${v.id}`}
                              className='rounded font-semibold hover:underline'
                              onClick={() => onShowComments(v, 'resolved')}
                            >
                              {t('scriptStudio.versions.resolvedComments', {
                                n: v.resolvedCommentCount,
                              })}
                            </Pressable>
                          )}
                        </p>
                      )}
                    </div>
                    <ChevronRight
                      className='size-4 shrink-0 text-studio-ink-muted'
                      aria-hidden='true'
                    />
                  </li>
                );
              })}
            </ol>
          )}
          {versions && shownChunks < totalChunks && (
            <div className='px-5 py-4'>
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
