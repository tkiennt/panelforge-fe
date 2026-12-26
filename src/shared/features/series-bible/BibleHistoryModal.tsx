import { useTranslation } from '@/lib/i18n';
import type { BibleEntryRevisionDto } from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Button, Modal, Spinner } from '@/shared/ui';
import { BibleOverviewStatusMark, getBibleOverviewStatus } from './BibleOverviewStatuses';
import { buildBibleAuditLogs } from './bibleAuditLog';

/** Tóm tắt do hệ thống tự ghi ("Định nghĩa mục X (Version 1)") chỉ lặp lại dòng khởi tạo. */
const AUTO_SUMMARY = /\(Version \d+\)\s*$/;

interface BibleHistoryModalProps {
  isOpen: boolean;
  entryName: string;
  revisions: readonly BibleEntryRevisionDto[];
  loading: boolean;
  /** Chỉ truyền khi người xem được khoá Canon. */
  onLockCanon?: (revision: BibleEntryRevisionDto) => void;
  onClose: () => void;
}

export function BibleHistoryModal({
  isOpen,
  entryName,
  revisions,
  loading,
  onLockCanon,
  onClose,
}: BibleHistoryModalProps) {
  const { t, lang } = useTranslation();
  const dateLocale = lang === 'en' ? 'en-US' : 'vi-VN';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='lg'
      closeLabel={t('bible.view.closeHistoryAria')}
      title={t('bible.view.historyModalTitle', { name: entryName })}
    >
      {loading ? (
        <div className='flex items-center justify-center gap-2 py-8 text-sm text-studio-ink-muted'>
          <Spinner size='sm' tone='current' />
          <span>{t('bible.view.loadingHistory')}</span>
        </div>
      ) : revisions.length === 0 ? (
        <p className='py-6 text-center text-sm text-studio-ink-muted'>
          {t('bible.view.noHistory')}
        </p>
      ) : (
        <ol className='divide-y divide-studio-line-soft'>
          {revisions.map((revision) => {
            const image = revision.conceptImageUrl || revision.referenceImageUrl;
            const logs = buildBibleAuditLogs({
              revision,
              variantRevisions: [revision],
              entryName,
              entryCreatedAt: revision.createdAt,
              dateLocale,
              t,
            });
            const summary =
              revision.summary && !AUTO_SUMMARY.test(revision.summary) ? revision.summary : null;
            return (
              <li
                key={revision.id}
                className='flex gap-4 py-5 first:pt-0 last:pb-0'
                data-testid={`bible-history-revision-${revision.id}`}
              >
                {image && (
                  <AuthenticatedImage
                    src={image}
                    alt=''
                    className='h-28 w-20 shrink-0 border border-studio-line-soft bg-studio-hover object-contain p-1 max-sm:hidden'
                  />
                )}
                <div className='min-w-0 flex-1'>
                  <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1'>
                    <h3 className='min-w-0 text-base font-bold break-words text-studio-ink'>
                      {t('bible.view.historyVersion', { n: revision.versionNumber })}
                      <span className='text-sm font-normal text-studio-ink-muted'>
                        {` · ${revision.stageName || t('bible.view.defaultVariant')}`}
                      </span>
                    </h3>
                    <BibleOverviewStatusMark status={getBibleOverviewStatus(undefined, revision)} />
                  </div>
                  {summary && <p className='mt-1 text-sm text-studio-ink-muted'>{summary}</p>}
                  {revision.reworkFeedback && (
                    <p className='mt-2 border-l-2 border-studio-danger pl-3 text-sm text-studio-ink'>
                      <span className='font-semibold text-studio-danger'>
                        {t('bible.view.reworkComment')}{' '}
                      </span>
                      {revision.reworkFeedback}
                    </p>
                  )}
                  <ul className='mt-3 space-y-2 text-control'>
                    {logs.map((log, index) => (
                      <li key={index} className='flex items-baseline justify-between gap-4'>
                        <span className='min-w-0 break-words text-studio-ink-muted'>
                          <span className='font-semibold text-studio-ink'>{log.actor}</span>
                          {` · ${log.action}`}
                        </span>
                        <span className='shrink-0 tabular-nums text-studio-ink-muted'>
                          {log.time}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {onLockCanon && revision.reviewStatus === 'ConceptSubmitted' && (
                    <div className='mt-3 flex justify-end'>
                      <Button
                        size='sm'
                        variant='primary'
                        onClick={() => onLockCanon(revision)}
                        data-testid={`btn-lock-canon-${revision.id}`}
                      >
                        {t('bible.view.lockCanonBtn')}
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
}
