import React from 'react';
import { ArrowRight, BookOpen, CheckCircle2, History, ListTodo, Upload, User } from 'lucide-react';
import { Link, useInRouterContext, useParams } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { buildSeriesPath } from '@/app/routePaths';
import type { BibleEntity } from '@/types';
import type { BibleEntryUsageDto, BibleReviewStatus } from '@/services/bible.service';

const cardClass =
  'flex min-w-0 flex-col rounded-xl border border-stone-200/90 bg-white shadow-[0_2px_10px_-3px_rgba(23,23,23,0.06)]';
const headClass =
  'flex items-center gap-1.5 rounded-t-xl border-b border-head-line bg-head-wash px-4 py-3 text-sm font-bold text-stone-900';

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

/** Cột trái của Artist (dưới Ghi chú của biên kịch): thông tin mục + các chương có mục này. */
export const ArtistEntryContext: React.FC<{
  entity: BibleEntity;
  usages: BibleEntryUsageDto[] | null | 'error';
  seriesId?: string;
}> = ({ entity, usages, seriesId }) => {
  const { t } = useTranslation();
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const tags = (entity.tags ?? []).filter(Boolean);
  const hasInfo = Boolean(entity.subtitle || entity.description?.trim() || tags.length > 0);
  const chapters = Array.isArray(usages) ? usages : [];

  return (
    <>
      {hasInfo && (
        <section className={cardClass} data-testid='artist-entry-info'>
          <div className={headClass}>
            <User className='size-4 shrink-0 text-accent-dark' aria-hidden='true' />
            {t('bible.detailModal.artistInfoTitle', 'Thông tin cơ bản')}
          </div>
          <div className='space-y-2 p-4 text-sm'>
            <p className='font-semibold text-stone-900'>
              {entity.name}
              {entity.subtitle && (
                <span className='font-normal text-stone-500'> · {entity.subtitle}</span>
              )}
            </p>
            {entity.description?.trim() && (
              <p className='whitespace-pre-line break-words leading-relaxed text-stone-700'>
                {entity.description}
              </p>
            )}
            {tags.length > 0 && (
              <ul className='flex flex-wrap gap-1.5'>
                {tags.map((tag) => (
                  <li
                    key={tag}
                    className='rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-xs text-stone-600'
                  >
                    {tag}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {chapters.length > 0 && (
        <section className={cardClass} data-testid='artist-entry-chapters'>
          <div className={headClass}>
            <BookOpen className='size-4 shrink-0 text-accent-dark' aria-hidden='true' />
            {t('bible.detailModal.appearsInChaptersTitle', 'Xuất hiện ở chương')}
          </div>
          <ul className='space-y-1.5 p-3'>
            {chapters.map((u) => {
              const label = (
                <>
                  <span className='min-w-0 flex-1'>
                    <span className='mr-1.5 font-mono text-xs text-stone-500'>
                      Ch.{u.chapterNumber}
                    </span>
                    <span className='text-sm font-medium text-stone-800 break-words'>
                      {u.chapterTitle || t('bible.detailModal.untitledChapter')}
                    </span>
                    <span className='block text-xs text-stone-500'>
                      {t('bible.detailModal.lineCount', { count: u.lineCount })}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={u.chapterId}>
                  {workspaceId && seriesId ? (
                    <RouterAwareLink
                      to={`${buildSeriesPath(workspaceId, seriesId, 'artist')}?chapter=${encodeURIComponent(u.chapterId)}`}
                      className='focus-ring flex items-center gap-2 rounded-lg border border-stone-200/70 bg-stone-50/60 p-2 hover:border-orange-400 hover:bg-orange-50'
                    >
                      {label}
                      <ArrowRight className='size-3.5 shrink-0 text-stone-500' aria-hidden='true' />
                    </RouterAwareLink>
                  ) : (
                    <div className='flex items-center gap-2 rounded-lg border border-stone-200/70 bg-stone-50/60 p-2'>
                      {label}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
};

/** Cột phải của Artist (dưới Nhận xét): việc cần làm tiếp + lịch sử duyệt. */
export const ArtistEntryProgress: React.FC<{
  reviewStatus?: BibleReviewStatus;
  reworkFeedback?: string | null;
  hasDrawing: boolean;
  hasAngles: boolean;
  anglesLabel: string;
  auditLogs: Array<{ time: string; actor: string; action: string }>;
  onUpload?: () => void;
}> = ({
  reviewStatus,
  reworkFeedback,
  hasDrawing,
  hasAngles,
  anglesLabel,
  auditLogs,
  onUpload,
}) => {
  const { t } = useTranslation();

  let next: { text: string; canUpload: boolean; done?: boolean };
  if (!hasDrawing) {
    next = {
      text: t('bible.detailModal.nextStepUpload', 'Nộp bản vẽ đầu tiên cho mục này.'),
      canUpload: true,
    };
  } else if (reviewStatus === 'ReworkRequired') {
    next = {
      text: reworkFeedback?.trim()
        ? t(
            'bible.detailModal.nextStepReworkWithNote',
            { note: reworkFeedback.trim() },
            `Sửa bản vẽ theo yêu cầu: ${reworkFeedback.trim()}`,
          )
        : t('bible.detailModal.nextStepRework', 'Sửa bản vẽ theo yêu cầu rồi nộp lại.'),
      canUpload: true,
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
        }
      : {
          text: t(
            'bible.detailModal.nextStepMissingAngles',
            { tab: anglesLabel },
            `Còn thiếu ${anglesLabel}.`,
          ),
          canUpload: false,
        };
  } else {
    next = {
      text: t('bible.detailModal.nextStepWaiting', 'Đang chờ biên kịch và Editor duyệt bản vẽ.'),
      canUpload: false,
    };
  }

  const history = auditLogs.slice(0, 5);

  return (
    <>
      <section className={cardClass} data-testid='artist-entry-next-step'>
        <div className={headClass}>
          <ListTodo className='size-4 shrink-0 text-accent-dark' aria-hidden='true' />
          {t('bible.detailModal.nextStepTitle', 'Việc cần làm tiếp')}
        </div>
        <div className='flex flex-wrap items-center justify-between gap-2 p-4'>
          <p className='flex min-w-0 flex-1 items-start gap-1.5 text-sm text-stone-700'>
            {next.done && (
              <CheckCircle2
                className='mt-0.5 size-4 shrink-0 text-emerald-600'
                aria-hidden='true'
              />
            )}
            <span className='break-words'>{next.text}</span>
          </p>
          {next.canUpload && onUpload && (
            <button
              type='button'
              onClick={onUpload}
              className='inline-flex shrink-0 items-center gap-1.5 rounded-full bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700'
            >
              <Upload className='size-3.5' aria-hidden='true' />
              {t('bible.detailModal.chooseArtworkInline')}
            </button>
          )}
        </div>
      </section>

      {history.length > 0 && (
        <section className={cardClass} data-testid='artist-entry-history'>
          <div className={headClass}>
            <History className='size-4 shrink-0 text-accent-dark' aria-hidden='true' />
            {t('bible.detailModal.approvalHistoryTitle', 'Lịch sử duyệt')}
          </div>
          <ol className='space-y-1.5 p-3 text-xs'>
            {history.map((log, i) => (
              <li
                key={i}
                className='flex items-start justify-between gap-2 rounded-lg border border-stone-100 bg-stone-50 p-2'
              >
                <span className='min-w-0 space-y-0.5'>
                  <strong className='block truncate text-stone-900'>{log.actor}</strong>
                  <span className='block break-words text-stone-600'>{log.action}</span>
                </span>
                <span className='shrink-0 font-medium text-stone-400'>{log.time}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
};
