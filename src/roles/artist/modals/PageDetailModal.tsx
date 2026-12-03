import React, { useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { formatWorkDeadline, workRoleLabel, workStageLabel } from '@/shared/lib/workDisplay';
import {
  Sparkles,
  Calendar,
  Clock,
  User,
  CheckCircle,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  Send,
} from 'lucide-react';
import { KanbanCard, KanbanStageKey } from '@/types';
import { Modal } from '@/shared/ui';

interface PageDetailModalProps {
  card: KanbanCard | null;
  onClose: () => void;
  onUpdateStage: (cardId: string, newStage: KanbanStageKey) => void;
  onShowToast: (title: string, desc: string) => void;
}

const STAGES: { key: KanbanStageKey; label: string }[] = [
  { key: 'script', label: '1. Script' },
  { key: 'pencil', label: '2. Pencil' },
  { key: 'ink', label: '3. Ink' },
  { key: 'color', label: '4. Color' },
  { key: 'letter', label: '5. Letter' },
  { key: 'review', label: '6. Review' },
  { key: 'approved', label: '7. Approved' },
];

export const PageDetailModal: React.FC<PageDetailModalProps> = ({
  card,
  onClose,
  onUpdateStage,
  onShowToast,
}) => {
  const { t, lang } = useTranslation('artist');
  const [noteText, setNoteText] = useState('');
  const [comments, setComments] = useState<string[]>([]);

  if (!card) return null;

  const pageNumber = t('pageDetailModal.pageNumber', {
    number: card.pageNumber.replace(/^page\s+/i, ''),
  });
  const pageType =
    card.pageType === 'Single'
      ? t('pageDetailModal.pageTypeSingle')
      : t('newPageCardModal.pageType' + card.pageType);
  const dueText = /^\d{4}-\d{2}-\d{2}/.test(card.dueText)
    ? formatWorkDeadline(card.dueText, lang)
    : card.dueText;
  const initialComment = card.editorialNote
    ? t('pageDetailModal.editorialNote', { note: card.editorialNote })
    : t('pageDetailModal.initialComment');

  const handleAddComment = () => {
    if (!noteText.trim()) return;
    setComments([...comments, noteText.trim()]);
    setNoteText('');
    onShowToast(
      t('pageDetailModal.commentAddedTitle'),
      t('pageDetailModal.commentAddedDescription'),
    );
  };

  const handleStageChange = (newStage: KanbanStageKey) => {
    onUpdateStage(card.id, newStage);
    onShowToast(
      t('pageDetailModal.stageUpdatedTitle'),
      t('pageDetailModal.stageUpdatedDescription', {
        pageNumber,
        stage: workStageLabel(newStage, lang),
      }),
    );
  };

  return (
    <Modal
      isOpen={Boolean(card)}
      onClose={onClose}
      size='lg'
      closeLabel={t('common.close')}
      title={
        <div className='flex items-center gap-2.5'>
          <span className='px-2.5 py-1 rounded-lg bg-studio-accent-soft text-studio-accent-text border border-studio-accent-border font-mono text-xs font-bold shadow-2xs'>
            {pageNumber}
          </span>
          <span className='text-xs font-mono text-studio-ink-muted font-medium'>
            {t('pageDetailModal.sceneDetails', { pageType })}
          </span>
        </div>
      }
      footer={
        <div className='flex items-center justify-between w-full'>
          <button
            onClick={() => {
              onShowToast(
                t('pageDetailModal.approveToastTitle'),
                t('pageDetailModal.approveToastDesc', { pageNumber }),
              );
              handleStageChange('approved');
              onClose();
            }}
            className='px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-soft-sm transition-all cursor-pointer flex items-center gap-1.5 active:scale-95'
          >
            <CheckCircle className='w-3.5 h-3.5' />
            <span>{t('pageDetailModal.approveButton')}</span>
          </button>
          <button
            onClick={onClose}
            className='px-3.5 py-2 bg-studio-paper-card hover:bg-studio-paper border border-studio-line text-studio-ink-muted text-xs font-semibold rounded-xl transition-colors cursor-pointer'
          >
            {t('common.close')}
          </button>
        </div>
      }
    >
      <div className='space-y-5 max-h-[75vh] overflow-y-auto'>
        {/* Top Banner Image or Wireframe */}
        {card.imageUrl ? (
          <div className='relative w-full h-56 bg-[#1C1917] rounded-xl overflow-hidden border border-studio-line'>
            <img src={card.imageUrl} alt={card.title} className='w-full h-full object-cover' />
            <div className='absolute top-2.5 right-2.5 bg-black/80 backdrop-blur-xs text-white font-mono text-xs px-2.5 py-1 rounded-md shadow-2xs'>
              {t('pageDetailModal.printBadge')}
            </div>
          </div>
        ) : (
          <div className='w-full h-32 bg-studio-paper-warm rounded-xl border border-studio-line flex items-center justify-center text-center p-4'>
            <div>
              <div className='font-mono text-sm font-bold text-studio-ink'>
                {pageNumber}: {card.title}
              </div>
              <div className='text-xs text-studio-ink-muted mt-1 font-mono'>
                {t('pageDetailModal.stageAssignee', {
                  stage: workStageLabel(card.stage, lang),
                  assignee: card.assignee,
                })}
              </div>
            </div>
          </div>
        )}

        {/* Title & Description */}
        <div>
          <h3 className='text-lg font-bold font-serif text-studio-ink'>{card.title}</h3>
          {card.subTitle && (
            <span className='inline-block mt-1.5 px-2.5 py-0.5 rounded-md bg-studio-accent-soft text-studio-accent-text font-mono text-xs font-semibold border border-studio-accent-border'>
              {card.subTitle}
            </span>
          )}
        </div>

        {/* Overdue Alert if active */}
        {card.isOverdue && (
          <div className='p-3.5 bg-rose-50/80 border border-rose-200 rounded-xl flex items-center justify-between'>
            <div className='flex items-center gap-2 text-xs text-rose-800 font-bold'>
              <AlertTriangle className='w-4 h-4 text-rose-600' />
              <span>{t('pageDetailModal.overdue', { dueText: dueText || '—' })}</span>
            </div>
            <span className='text-xs font-mono font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded-md'>
              {card.overdueText}
            </span>
          </div>
        )}

        {/* Stage Progression Selector */}
        <div>
          <label className='block text-xs font-mono font-bold uppercase tracking-wider text-studio-ink-muted mb-2'>
            {t('pageDetailModal.pipelineStageLabel')}
          </label>
          <div className='grid grid-cols-2 sm:grid-cols-4 gap-2'>
            {STAGES.map((s) => (
              <button
                key={s.key}
                onClick={() => handleStageChange(s.key)}
                className={`px-3 py-2 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer ${
                  card.stage === s.key
                    ? 'bg-studio-accent text-studio-accent-ink shadow-soft-sm'
                    : 'bg-studio-paper-warm text-studio-ink-muted hover:bg-studio-paper hover:text-studio-ink border border-studio-line'
                }`}
              >
                {workStageLabel(s.label, lang)}
              </button>
            ))}
          </div>
        </div>

        {/* Metadata Grid */}
        <div className='grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-studio-paper-warm rounded-xl border border-studio-line text-xs font-mono'>
          <div className='flex items-center justify-between'>
            <span className='text-studio-ink-muted'>{t('pageDetailModal.assigneeLabel')}</span>
            <strong className='text-studio-ink'>
              {card.assignee} ({workRoleLabel(card.assigneeRole, lang)})
            </strong>
          </div>
          <div className='flex items-center justify-between'>
            <span className='text-studio-ink-muted'>{t('pageDetailModal.dueDateLabel')}</span>
            <strong className='text-studio-ink'>{dueText || '—'}</strong>
          </div>
          <div className='flex items-center justify-between'>
            <span className='text-studio-ink-muted'>{t('pageDetailModal.aiAssistLabel')}</span>
            <span className='text-studio-accent-text font-bold flex items-center gap-1'>
              <Sparkles className='w-3 h-3' />
              {card.aiAssistBadge || t('pageDetailModal.standardVectorCheck')}
            </span>
          </div>
          <div className='flex items-center justify-between'>
            <span className='text-studio-ink-muted'>{t('pageDetailModal.artworkStatusLabel')}</span>
            <span className='text-emerald-700 font-bold'>{t('pageDetailModal.artworkSaved')}</span>
          </div>
        </div>

        {/* Comments & Editorial Feedback */}
        <div>
          <label className='block text-xs font-mono font-bold uppercase tracking-wider text-studio-ink-muted mb-2'>
            {t('pageDetailModal.editorialNotesLabel')}
          </label>
          <div className='space-y-2 mb-3'>
            {[initialComment, ...comments].map((c, i) => (
              <div
                key={i}
                className='p-3 bg-studio-paper-card rounded-xl border border-studio-line text-xs text-studio-ink'
              >
                {c}
              </div>
            ))}
          </div>

          <div className='flex items-center gap-2'>
            <input
              type='text'
              placeholder={t('pageDetailModal.notePlaceholder')}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (e.nativeEvent?.isComposing || (e as any).keyCode === 229) return;
                  handleAddComment();
                }
              }}
              className='flex-1 px-3 py-2 bg-studio-paper-card rounded-xl border border-studio-line text-xs text-studio-ink placeholder-[#57534E]/60 focus:outline-none focus:border-studio-accent'
            />
            <button
              onClick={handleAddComment}
              className='px-3.5 py-2 bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-soft-sm active:scale-95'
            >
              <Send className='w-3.5 h-3.5' />
              <span>{t('pageDetailModal.send')}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default PageDetailModal;
