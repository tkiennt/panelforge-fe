import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import { panelService } from '@/services/panel.service';
import { buildPageComposite } from '@/shared/utils/compositePageRenderer';
import type { ImageViewerSlide } from '@/shared/components/image-viewer/ImageViewerLightbox';
import type { ChangeRequestDto, StageTaskDto } from '@/types/pipeline';

const isOpenRequest = (cr: ChangeRequestDto) => cr.status === 'Open' || cr.status === 'Resolved';

/**
 * ASG-11: phần của ngăn chi tiết ô đang làm mà Producer cần trước khi bàn giao — ảnh bản đang làm
 * chưa nộp (artwork của công đoạn tải sau lần nộp gần nhất) và các yêu cầu sửa còn mở.
 */
export function HandoverDetails({
  chapterId,
  task,
  lastSubmittedAt,
  onOpenSlides,
}: {
  chapterId: string;
  task: StageTaskDto;
  lastSubmittedAt?: string | null;
  onOpenSlides: (slides: ImageViewerSlide[]) => void;
}) {
  const { t, lang } = useTranslation('pipeline');
  const [draft, setDraft] = useState<ImageViewerSlide | null | undefined>(undefined);
  const [requests, setRequests] = useState<ChangeRequestDto[] | null>(null);

  useEffect(() => {
    let alive = true;
    setRequests(null);
    assignmentService
      .getChangeRequests(chapterId, { stageTaskId: task.id })
      .then((list) => alive && setRequests(list.filter(isOpenRequest)));
    return () => {
      alive = false;
    };
  }, [chapterId, task.id, task.openChangeRequestCount]);

  useEffect(() => {
    let alive = true;
    setDraft(undefined);
    const pageId = task.pageId;
    if (!pageId) {
      setDraft(null);
      return;
    }
    (async () => {
      const since = lastSubmittedAt ? new Date(lastSubmittedAt).getTime() : 0;
      const arts = (
        await artworkService.getArtworks(chapterId, pageId, task.pipelineStageId)
      ).filter((a) => new Date(a.createdAt).getTime() > since);
      if (arts.length === 0) return null;
      const panels = await panelService.getPanelsByPage(pageId).catch(() => []);
      const { dataUrl } = await buildPageComposite({
        panels,
        artworks: arts,
        getAccessUrl: async (id) =>
          resolveArtworkUrl((await artworkService.getArtworkAccessLink(chapterId, id)).url),
      });
      return dataUrl ? { src: dataUrl, title: t('taskGridV3.handover.draftTitle') } : null;
    })()
      .catch(() => null)
      .then((slide) => alive && setDraft(slide));
    return () => {
      alive = false;
    };
  }, [
    chapterId,
    task.id,
    task.pageId,
    task.pipelineStageId,
    task.lastActivityAt,
    lastSubmittedAt,
    t,
  ]);

  const fmtDate = (iso: string) =>
    new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'vi-VN', { dateStyle: 'short' }).format(
      new Date(iso),
    );

  return (
    <div className='space-y-3' data-testid={`handover-details-${task.id}`}>
      <div className='space-y-1.5'>
        <div className='text-xs font-bold text-studio-ink-muted'>
          {t('taskGridV3.handover.draftTitle')}
        </div>
        {draft === undefined ? (
          <div className='flex h-24 items-center justify-center gap-1.5 rounded-lg border border-studio-line-soft bg-studio-paper-warm text-xs text-studio-ink-subtle'>
            <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
            <span>{t('taskGridV3.latestPreviewLoading')}</span>
          </div>
        ) : draft === null ? (
          <p
            data-testid={`handover-draft-empty-${task.id}`}
            className='rounded-lg border border-dashed border-studio-line-soft bg-studio-paper-warm px-3 py-3 text-center text-xs text-studio-ink-subtle'
          >
            {t('taskGridV3.handover.draftEmpty')}
          </p>
        ) : (
          <button
            type='button'
            data-testid={`handover-draft-${task.id}`}
            onClick={() => onOpenSlides([draft])}
            aria-label={t('taskGridV3.handover.draftTitle')}
            className='block w-full overflow-hidden rounded-lg border border-studio-line-soft bg-studio-hover cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent'
          >
            <img
              src={draft.src}
              alt={draft.title ?? ''}
              width={400}
              height={600}
              loading='lazy'
              className='mx-auto max-h-56 w-auto object-contain'
            />
          </button>
        )}
      </div>

      <div className='space-y-1.5'>
        <div className='text-xs font-bold text-studio-ink-muted'>
          {t('taskGridV3.handover.openRequestsTitle')}
        </div>
        {requests === null ? (
          <Loader2 className='h-3.5 w-3.5 animate-spin text-studio-ink-faint' aria-hidden='true' />
        ) : requests.length === 0 ? (
          <p className='text-xs text-studio-ink-subtle'>
            {t('taskGridV3.handover.openRequestsEmpty')}
          </p>
        ) : (
          <ul className='space-y-1.5' data-testid={`handover-open-requests-${task.id}`}>
            {requests.map((cr) => (
              <li
                key={cr.id}
                className='rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-900'
              >
                <p className='whitespace-pre-line'>{cr.description}</p>
                <p className='mt-0.5 text-rose-700'>
                  {cr.status === 'Resolved'
                    ? t('taskGridV3.handover.requestResolved')
                    : t('taskGridV3.handover.requestOpen')}
                  {cr.dueDate &&
                    ` · ${t('taskGridV3.handover.requestDue', { date: fmtDate(cr.dueDate) })}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
