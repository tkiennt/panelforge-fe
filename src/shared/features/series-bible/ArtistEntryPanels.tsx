import React from 'react';
import { ArrowRight, BookOpen, CheckCircle2, History, ListTodo, Upload } from 'lucide-react';
import { Link, useInRouterContext, useParams } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { buildSeriesPath } from '@/app/routePaths';
import type { BibleEntryUsageDto, BibleReviewStatus } from '@/services/bible.service';
import { Badge } from '@/shared/ui';

const cardClass =
  'flex min-w-0 flex-col rounded-xl border border-studio-line/80 bg-studio-paper-pure shadow-sm';
const headClass =
  'relative flex items-center gap-1.5 rounded-t-xl border-b border-studio-line-soft/80 px-4 py-3 text-base font-bold text-studio-ink before:absolute before:inset-y-2.5 before:left-0 before:w-1 before:rounded-r before:bg-studio-accent';

const RouterAwareLink: React.FC<{ to: string; className: string; children: React.ReactNode }> = ({
  to,
  className,
  children,
}) =>
  useInRouterContext() ? (
    <Link to={to} className={className}>
      {children}
    </Link>
  ) : (
    <a href={to} className={className}>
      {children}
    </a>
  );

export const ArtistEntryContext: React.FC<{
  usages: BibleEntryUsageDto[] | null | 'error';
  seriesId?: string;
  canOpenArtistChapter: boolean;
}> = ({ usages, seriesId, canOpenArtistChapter }) => {
  const { t } = useTranslation();
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const chapters = Array.isArray(usages) ? usages : [];

  return (
    <>
      {(chapters.length > 0 || (seriesId && !canOpenArtistChapter)) && (
        <section className={cardClass} data-testid='artist-entry-chapters'>
          <div className={headClass}>
            <BookOpen className='size-4 shrink-0 text-accent-dark' aria-hidden='true' />
            {t('bible.detailModal.appearsInChaptersTitle', 'Xuất hiện ở chương')}
          </div>
          {chapters.length === 0 && (
            <p className='p-3 text-xs text-studio-ink-muted'>
              {usages === null
                ? t('bible.detailModal.loadingUsages')
                : usages === 'error'
                  ? t('bible.detailModal.loadUsagesError')
                  : t('bible.detailModal.noUsagesFound')}
            </p>
          )}
          {chapters.length > 0 && (
            <ul className='space-y-1.5 p-3'>
              {chapters.map((u) => {
                const label = (
                  <>
                    <span className='min-w-0 flex-1'>
                      <span className='mr-1.5 font-mono text-xs text-studio-ink-muted'>
                        Ch.{u.chapterNumber}
                      </span>
                      <span className='text-sm font-medium text-studio-ink break-words'>
                        {u.chapterTitle || t('bible.detailModal.untitledChapter')}
                      </span>
                      <span className='block text-xs text-studio-ink-muted'>
                        {t('bible.detailModal.lineCount', { count: u.lineCount })}
                        {!canOpenArtistChapter &&
                          u.isScriptFrozen &&
                          t('bible.detailModal.scriptFrozen')}
                      </span>
                    </span>
                  </>
                );
                return (
                  <li key={u.chapterId}>
                    {canOpenArtistChapter && workspaceId && seriesId ? (
                      <RouterAwareLink
                        to={`${buildSeriesPath(workspaceId, seriesId, 'artist')}?chapter=${encodeURIComponent(u.chapterId)}`}
                        className='focus-ring flex items-center gap-2 rounded-lg border border-studio-line-soft/70 bg-studio-hover p-2 hover:border-studio-accent-border hover:bg-studio-accent-soft'
                      >
                        {label}
                        <ArrowRight
                          className='size-3.5 shrink-0 text-studio-ink-subtle'
                          aria-hidden='true'
                        />
                      </RouterAwareLink>
                    ) : (
                      <div className='flex flex-wrap items-center gap-2 rounded-lg border border-studio-line-soft/70 bg-studio-hover p-2'>
                        {label}
                        {!canOpenArtistChapter && (
                          <Badge tone={u.isCanonSatisfied ? 'success' : 'danger'} size='sm'>
                            {u.isCanonSatisfied
                              ? t('bible.detailModal.canonSatisfied')
                              : t('bible.detailModal.notCanonLocked')}
                          </Badge>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </>
  );
};

/** Nền theo trạng thái để "Việc cần làm tiếp" nổi bật nhất cột (cùng màu ngữ nghĩa của app). */
const NEXT_TONE = {
  brand: 'border-studio-accent-border bg-studio-accent-soft',
  warn: 'border-studio-warning-line bg-studio-warning-soft',
  bad: 'border-studio-danger/30 bg-studio-danger-soft',
  ok: 'border-studio-success/40 bg-studio-mint-soft',
} as const;

export const ArtistEntryProgress: React.FC<{
  reviewStatus?: BibleReviewStatus;
  reworkFeedback?: string | null;
  viewing: 'revision' | 'preview' | 'history';
  hasAngles: boolean;
  anglesLabel: string;
  auditLogs: Array<{ time: string; actor: string; action: string }>;
  onUpload?: () => void;
  /** Ẩn "Việc cần làm tiếp" với vai không phải người vẽ. */
  showNextStep?: boolean;
}> = ({
  reviewStatus,
  reworkFeedback,
  viewing,
  hasAngles,
  anglesLabel,
  auditLogs,
  onUpload,
  showNextStep = true,
}) => {
  const { t } = useTranslation();

  let next: {
    text: string;
    canUpload: boolean;
    done?: boolean;
    tone: keyof typeof NEXT_TONE;
  };
  if (viewing === 'preview' || viewing === 'history') {
    next = {
      text: t(
        viewing === 'preview'
          ? 'bible.detailModal.nextStepSubmitPreview'
          : 'bible.detailModal.artworkHistoricalSubmission',
      ),
      canUpload: false,
      tone: 'brand',
    };
  } else if (!reviewStatus || reviewStatus === 'Draft') {
    next = {
      text: onUpload
        ? t('bible.detailModal.nextStepUpload', 'Nộp bản vẽ đầu tiên cho mục này.')
        : t('bible.detailModal.waitingArtistUpload'),
      canUpload: true,
      tone: 'brand',
    };
  } else if (reviewStatus === 'ReworkRequired') {
    next = {
      text: reworkFeedback?.trim()
        ? t(
            'bible.detailModal.nextStepReworkWithNote',
            { note: reworkFeedback.trim() },
            `Sửa bản vẽ theo yêu cầu: ${reworkFeedback.trim()}`,
          )
        : onUpload
          ? t('bible.detailModal.nextStepRework', 'Sửa bản vẽ theo yêu cầu rồi nộp lại.')
          : t('bible.detailModal.stepRework'),
      canUpload: true,
      tone: 'bad',
    };
  } else if (reviewStatus === 'CanonLocked') {
    next = hasAngles
      ? {
          text: t(
            'bible.detailModal.nextStepDone',
            'Đã khoá Canon. Hiện không còn việc cho mục này.',
          ),
          canUpload: false,
          done: true,
          tone: 'ok',
        }
      : {
          text: t(
            'bible.detailModal.nextStepMissingAngles',
            { tab: anglesLabel },
            `Còn thiếu ${anglesLabel}.`,
          ),
          canUpload: false,
          tone: 'warn',
        };
  } else {
    next = {
      text: t('bible.detailModal.nextStepWaiting', 'Đang chờ biên kịch và Editor duyệt bản vẽ.'),
      canUpload: false,
      tone: 'warn',
    };
  }

  const history = auditLogs.slice(0, 5);

  return (
    <>
      {showNextStep && (
        <section
          className={`flex min-w-0 flex-col rounded-xl border shadow-sm ${NEXT_TONE[next.tone]}`}
          data-testid='artist-entry-next-step'
          data-tone={next.tone}
        >
          <div className={headClass}>
            <ListTodo className='size-4 shrink-0 text-accent-dark' aria-hidden='true' />
            {t('bible.detailModal.nextStepTitle', 'Việc cần làm tiếp')}
          </div>
          <div className='flex flex-wrap items-center justify-between gap-2 p-4'>
            <p className='flex min-w-0 flex-1 items-start gap-1.5 text-sm font-medium text-studio-ink'>
              {next.done && (
                <CheckCircle2
                  className='mt-0.5 size-4 shrink-0 text-studio-success'
                  aria-hidden='true'
                />
              )}
              <span className='break-words'>{next.text}</span>
            </p>
            {next.canUpload && onUpload && (
              <button
                type='button'
                onClick={onUpload}
                className='inline-flex shrink-0 items-center gap-1.5 rounded-full bg-studio-action px-3 py-1.5 text-xs font-bold text-studio-accent-ink hover:bg-studio-action-hover'
              >
                <Upload className='size-3.5' aria-hidden='true' />
                {t('bible.detailModal.chooseArtworkInline')}
              </button>
            )}
          </div>
        </section>
      )}

      <section className={cardClass} data-testid='artist-entry-history'>
        <div className={headClass}>
          <History className='size-4 shrink-0 text-accent-dark' aria-hidden='true' />
          {t('bible.detailModal.approvalHistoryTitle', 'Lịch sử duyệt')}
        </div>
        {history.length === 0 ? (
          <p className='p-3 text-xs text-studio-ink-muted'>
            {t('bible.detailModal.emptyApprovalHistory')}
          </p>
        ) : (
          <ol className='space-y-1.5 p-3 text-xs'>
            {history.map((log, i) => (
              <li
                key={i}
                className='flex items-start justify-between gap-2 rounded-lg border border-studio-line-soft bg-studio-hover p-2'
              >
                <span className='min-w-0 space-y-0.5'>
                  <strong className='block truncate text-studio-ink'>{log.actor}</strong>
                  <span className='block break-words text-studio-ink-muted'>{log.action}</span>
                </span>
                <span className='shrink-0 font-medium text-studio-ink-subtle'>{log.time}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
};
