import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageSquare } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  bibleService,
  type BibleEntryDto,
  type BibleEntryRevisionDto,
} from '@/services/bible.service';
import { toCategoryKey } from '@/shared/features/production/bibleCategory';
import { Badge } from '@/shared/ui';
import { ArtistEntryContext, ArtistEntryProgress } from './ArtistEntryPanels';
import { buildBibleAuditLogs } from './bibleAuditLog';

const ANGLES_TAB_KEY: Record<string, string> = {
  char: 'bible.detailModal.visualCharTab2',
  loc: 'bible.detailModal.visualLocTab2',
  prop: 'bible.detailModal.visualPropTab2',
  term: 'bible.detailModal.visualTermTab2',
  style: 'bible.detailModal.visualStyleTab2',
};

const hasTurnaroundGallery = (detailsJson?: string | null) => {
  try {
    const parsed: unknown = JSON.parse(detailsJson || '{}');
    const gallery = (parsed as { turnaroundGallery?: unknown } | null)?.turnaroundGallery;
    return Array.isArray(gallery) && gallery.length > 0;
  } catch {
    return false;
  }
};

export interface BibleEntryDossierSummaryProps {
  seriesId: string;
  entry: BibleEntryDto;
  /** Bản đang xem trên màn danh sách (cùng bản nút "Mở hồ sơ" sẽ mở). */
  revision: BibleEntryRevisionDto | null;
  /** Các bản cùng biến thể, để suy ra lịch sử duyệt khi bản không có sự kiện. */
  variantRevisions?: BibleEntryRevisionDto[];
}

/**
 * Tóm tắt hồ sơ một mục Bible ngay trên màn danh sách (chỉ đọc): chương xuất hiện,
 * nhận xét bản vẽ, việc cần làm tiếp và lịch sử duyệt. Thao tác duyệt/sửa vẫn ở "Mở hồ sơ".
 * Dùng lại panel và API của hồ sơ, không có endpoint riêng.
 */
export const BibleEntryDossierSummary: React.FC<BibleEntryDossierSummaryProps> = ({
  seriesId,
  entry,
  revision,
  variantRevisions,
}) => {
  const { t, lang } = useTranslation();
  const dateLocale = lang === 'en' ? 'en-US' : 'vi-VN';
  const category = toCategoryKey(entry.category);
  const isVisual = ['char', 'loc', 'prop'].includes(category);

  const usagesQuery = useQuery({
    queryKey: ['bible-entry-usages', seriesId, entry.id],
    queryFn: () => bibleService.getEntryUsages(seriesId, entry.id),
    enabled: Boolean(seriesId && entry.id),
    staleTime: 30 * 1000,
  });
  const commentsQuery = useQuery({
    queryKey: ['bible-concept-comments', seriesId, entry.id, revision?.id],
    queryFn: () => bibleService.getConceptComments(seriesId, entry.id, revision!.id),
    enabled: Boolean(isVisual && seriesId && entry.id && revision?.id),
    staleTime: 30 * 1000,
  });

  const auditLogs = useMemo(
    () =>
      buildBibleAuditLogs({
        revision,
        variantRevisions,
        entryName: entry.name,
        entryCreatedAt: entry.createdAt,
        dateLocale,
        t,
      }),
    [revision, variantRevisions, entry.name, entry.createdAt, dateLocale, t],
  );

  const usages = usagesQuery.isError ? 'error' : (usagesQuery.data ?? null);
  const comments = commentsQuery.data ?? [];
  const dateFormat = new Intl.DateTimeFormat(dateLocale);

  return (
    <div
      className='grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3'
      data-testid='bible-entry-dossier-summary'
    >
      <div className='min-w-0 space-y-3'>
        <ArtistEntryContext usages={usages} seriesId={seriesId} canOpenArtistChapter={false} />
      </div>

      {isVisual && (
        <section
          className='flex min-w-0 flex-col gap-2 rounded-xl border border-studio-line/80 bg-studio-paper-pure p-4 shadow-sm'
          data-testid='bible-entry-summary-comments'
        >
          <h4 className='flex items-center gap-2 text-sm font-bold text-studio-ink'>
            <MessageSquare className='size-4 text-studio-ink-subtle' aria-hidden='true' />
            {t('bible.detailModal.conceptCommentsTitle')}
            <span className='rounded-full bg-studio-paper-warm px-1.5 text-xs font-semibold text-studio-ink-muted'>
              {comments.length}
            </span>
          </h4>
          {commentsQuery.isLoading ? (
            <p className='text-xs text-studio-ink-subtle'>
              {t('bible.detailModal.loadingComments')}
            </p>
          ) : commentsQuery.isError ? (
            <p className='text-xs text-rose-700'>{t('bible.view.summaryCommentsError')}</p>
          ) : comments.length === 0 ? (
            <p className='rounded-lg bg-studio-paper-warm/60 p-3 text-center text-xs italic text-studio-ink-subtle'>
              {t('bible.detailModal.noCommentsYet')}
            </p>
          ) : (
            <ul className='space-y-2'>
              {comments.map((c) => (
                <li
                  key={c.id}
                  className='space-y-1 rounded-lg border border-studio-line-soft p-2.5 text-xs'
                >
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='font-bold text-studio-ink'>
                      {c.authorDisplayName?.trim() ||
                        c.authorName?.trim() ||
                        t('bible.detailModal.memberLabel')}
                    </span>
                    <span className='font-mono text-studio-ink-subtle'>
                      {dateFormat.format(new Date(c.createdAt))}
                    </span>
                    {c.resolvedAt && (
                      <Badge tone='success' size='sm'>
                        {t('bible.detailModal.resolvedBadge')}
                      </Badge>
                    )}
                  </div>
                  <p className='whitespace-pre-line break-words text-studio-ink'>{c.body}</p>
                  {c.replies.length > 0 && (
                    <p className='text-studio-ink-subtle'>
                      {t('bible.view.summaryReplies', { count: c.replies.length })}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className='text-xs text-studio-ink-subtle'>{t('bible.view.summaryCommentsHint')}</p>
        </section>
      )}

      <div className={isVisual ? 'min-w-0 space-y-3' : 'min-w-0 space-y-3 xl:col-span-2'}>
        <ArtistEntryProgress
          reviewStatus={revision?.reviewStatus}
          reworkFeedback={revision?.reworkFeedback}
          viewing='revision'
          hasAngles={hasTurnaroundGallery(entry.detailsJson)}
          anglesLabel={t(ANGLES_TAB_KEY[category] ?? ANGLES_TAB_KEY.char)}
          auditLogs={auditLogs}
        />
      </div>
    </div>
  );
};
