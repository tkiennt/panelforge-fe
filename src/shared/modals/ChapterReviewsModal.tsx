import React, { useEffect, useState } from 'react';
import {
  X,
  History,
  CheckCircle2,
  AlertTriangle,
  Send,
  RotateCcw,
  Clock,
  Calendar,
} from 'lucide-react';
import { chapterService, ChapterReviewDto, ChapterReviewAction } from '@/services/chapter.service';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui';

interface ChapterReviewsModalProps {
  isOpen: boolean;
  onClose: () => void;
  chapterId: string;
  chapterNumber: number;
  chapterTitle?: string | null;
}

export const ChapterReviewsModal: React.FC<ChapterReviewsModalProps> = ({
  isOpen,
  onClose,
  chapterId,
  chapterNumber,
  chapterTitle,
}) => {
  const { t, lang } = useTranslation();
  const [reviews, setReviews] = useState<ChapterReviewDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !chapterId) return;

    let mounted = true;
    setLoading(true);
    setError(null);

    chapterService
      .getChapterReviews(chapterId)
      .then((data) => {
        if (mounted) {
          setReviews(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err.message || t('common.modals.chapterReviews.loadError'));
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [isOpen, chapterId, t]);

  if (!isOpen) return null;

  const getActionConfig = (action: ChapterReviewAction) => {
    switch (action) {
      case 'ProducerApproved':
        return {
          label: t('common.modals.chapterReviews.actions.producerApprovedLabel'),
          color: 'text-studio-success bg-studio-mint-soft border-studio-success/40',
          dotBg: 'bg-studio-success',
          icon: <CheckCircle2 className='w-4 h-4 text-studio-success' />,
          desc: t('common.modals.chapterReviews.actions.producerApprovedDesc'),
        };
      case 'ProducerReopened':
        return {
          label: t('common.modals.chapterReviews.actions.producerReopenedLabel'),
          color: 'text-studio-warning bg-studio-warning-soft border-studio-warning-line',
          dotBg: 'bg-studio-warning',
          icon: <RotateCcw className='w-4 h-4 text-studio-warning' />,
          desc: t('common.modals.chapterReviews.actions.producerReopenedDesc'),
        };
      case 'PublisherRejected':
        return {
          label: t('common.modals.chapterReviews.actions.publisherRejectedLabel'),
          color: 'text-studio-danger bg-studio-danger-soft border-studio-danger/30',
          dotBg: 'bg-studio-danger',
          icon: <AlertTriangle className='w-4 h-4 text-studio-danger' />,
          desc: t('common.modals.chapterReviews.actions.publisherRejectedDesc'),
        };
      case 'PublisherPublished':
        return {
          label: t('common.modals.chapterReviews.actions.publisherPublishedLabel'),
          color: 'text-studio-info bg-studio-info/10 border-studio-info/30',
          dotBg: 'bg-indigo-500',
          icon: <Send className='w-4 h-4 text-studio-info' />,
          desc: t('common.modals.chapterReviews.actions.publisherPublishedDesc'),
        };
      default:
        return {
          label: action,
          color: 'text-studio-ink bg-studio-hover border-studio-line-soft',
          dotBg: 'bg-stone-500',
          icon: <Clock className='w-4 h-4 text-studio-ink-muted' />,
          desc: t('common.modals.chapterReviews.actions.defaultDesc'),
        };
    }
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '';
    try {
      const d = new Date(isoString);
      return d.toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return isoString;
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='lg'
      title={t('common.modals.chapterReviews.title')}
      description={t('common.modals.chapterReviews.chapterSubtitle', {
        number: chapterNumber,
        title: chapterTitle || t('common.modals.chapterReviews.untitled'),
      })}
      footer={
        <button
          type='button'
          onClick={onClose}
          className='px-4 py-1.5 bg-studio-ink hover:opacity-90 text-studio-paper-pure text-xs font-semibold rounded-xl transition-colors cursor-pointer'
        >
          {t('common.actions.close')}
        </button>
      }
    >
      <div>
        {loading && (
          <div className='py-12 flex flex-col items-center justify-center text-xs text-studio-ink-subtle gap-2'>
            <Clock className='w-5 h-5 animate-spin text-studio-accent-text' />
            <span>{t('common.modals.chapterReviews.loading')}</span>
          </div>
        )}

        {error && (
          <div className='p-3 bg-studio-danger-soft border border-studio-danger/30 text-studio-danger text-xs rounded-xl'>
            {error}
          </div>
        )}

        {!loading && !error && reviews.length === 0 && (
          <div className='py-12 text-center text-xs text-studio-ink-subtle'>
            {t('common.modals.chapterReviews.empty')}
          </div>
        )}

        {!loading && !error && reviews.length > 0 && (
          <div className='relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#E7E7E7]'>
            {reviews.map((rev) => {
              const config = getActionConfig(rev.action);
              return (
                <div key={rev.id} className='relative group'>
                  {/* Bullet marker */}
                  <div
                    className={`absolute -left-[27px] top-1.5 w-3 h-3 rounded-full border-2 border-white shadow-xs ${config.dotBg}`}
                  />

                  <div className='bg-studio-hover border border-studio-line-soft rounded-xl p-3.5 space-y-2 group-hover:border-studio-line-control transition-colors'>
                    <div className='flex items-center justify-between gap-2 flex-wrap'>
                      <div className='flex items-center gap-2'>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${config.color}`}
                        >
                          {config.icon}
                          {config.label}
                        </span>
                        <span className='text-xs text-studio-ink-subtle font-mono'>
                          v.{rev.chapterVersion}
                        </span>
                      </div>
                      <span className='text-xs text-studio-ink-subtle font-mono'>
                        {formatDate(rev.createdAt)}
                      </span>
                    </div>

                    <p className='text-xs text-studio-ink-muted'>{config.desc}</p>

                    {rev.comment && (
                      <div className='p-2.5 bg-studio-paper-pure rounded-lg border border-studio-line-soft text-xs text-studio-ink mt-1 space-y-0.5'>
                        <div className='text-xs font-bold text-studio-ink-subtle uppercase tracking-wider'>
                          {t('common.modals.chapterReviews.commentLabel')}
                        </div>
                        <p className='whitespace-pre-wrap leading-relaxed'>{rev.comment}</p>
                      </div>
                    )}

                    {rev.scheduledAt && (
                      <div className='flex items-center gap-1.5 text-xs text-studio-info bg-studio-info/10 border border-studio-info/30 rounded-lg p-2 font-medium'>
                        <Calendar className='w-3.5 h-3.5 shrink-0' />
                        <span>
                          {t('common.modals.chapterReviews.scheduledAt')}{' '}
                          <strong>{formatDate(rev.scheduledAt)}</strong>
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};
