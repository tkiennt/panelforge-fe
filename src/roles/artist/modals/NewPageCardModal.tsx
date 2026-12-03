import React, { useState } from 'react';
import { Layers } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { workRoleLabel, workStageLabel } from '@/shared/lib/workDisplay';
import { KanbanCard, KanbanStageKey } from '@/types';
import { Modal } from '@/shared/ui';

interface NewPageCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddCard: (card: KanbanCard) => void;
  onShowToast: (title: string, desc: string) => void;
}

export const NewPageCardModal: React.FC<NewPageCardModalProps> = ({
  isOpen,
  onClose,
  onAddCard,
  onShowToast,
}) => {
  const { t, lang } = useTranslation('artist');
  const [pageNumber, setPageNumber] = useState('');
  const [title, setTitle] = useState('');
  const [stage, setStage] = useState<KanbanStageKey>('pencil');
  const [assignee, setAssignee] = useState('Kenji S.');
  const [pageType, setPageType] = useState<'Action' | 'Dialogue' | 'Spread'>('Action');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pageNumber.trim() || !title.trim()) return;

    const newCard: KanbanCard = {
      id: `card-${Date.now()}`,
      pageNumber: pageNumber.toUpperCase().startsWith('PAGE')
        ? pageNumber.toUpperCase()
        : `PAGE ${pageNumber}`,
      stage: stage,
      title: title.trim(),
      assignee: assignee,
      assigneeRole: 'Artist',
      assigneeInitials:
        assignee
          .split(' ')
          .map((n) => n[0])
          .join('') || 'KS',
      avatarBg: '#F97316',
      dueText: '',
      pageType: pageType,
      tags: [pageType, 'CHAPTER 5', '600 DPI'],
      aiAssistBadge: 'LoRA Infill',
    };

    onAddCard(newCard);
    onShowToast(
      t('newPageCardModal.createdTitle'),
      t('newPageCardModal.createdDescription', {
        pageNumber: newCard.pageNumber.replace(/^page\s+/i, ''),
        stage: workStageLabel(stage, lang),
      }),
    );
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='md'
      closeLabel={t('common.close')}
      title={
        <div className='flex items-center gap-2.5'>
          <div className='p-2 bg-studio-accent-soft text-studio-accent-text rounded-xl border border-studio-accent-border'>
            <Layers className='w-4 h-4' />
          </div>
          <span className='font-serif font-bold text-sm text-studio-ink'>
            {t('newPageCardModal.title')}
          </span>
        </div>
      }
      description={t('newPageCardModal.description')}
    >
      <form onSubmit={handleSubmit} className='space-y-4 text-xs'>
        <div className='grid grid-cols-2 gap-3'>
          <div>
            <label className='block font-semibold text-studio-ink mb-1.5'>
              {t('newPageCardModal.pageNumberLabel')}
            </label>
            <input
              type='text'
              required
              placeholder={t('newPageCardModal.pageNumberPlaceholder')}
              value={pageNumber}
              onChange={(e) => setPageNumber(e.target.value)}
              className='w-full px-3 py-2 bg-studio-paper-card rounded-xl border border-studio-line text-studio-ink focus:outline-none focus:border-studio-accent font-mono'
            />
          </div>

          <div>
            <label className='block font-semibold text-studio-ink mb-1.5'>
              {t('newPageCardModal.pageTypeLabel')}
            </label>
            <select
              value={pageType}
              onChange={(e) => setPageType(e.target.value as any)}
              className='w-full px-3 py-2 bg-studio-paper-card rounded-xl border border-studio-line text-studio-ink focus:outline-none focus:border-studio-accent font-semibold cursor-pointer'
            >
              <option value='Action'>{t('newPageCardModal.pageTypeAction')}</option>
              <option value='Dialogue'>{t('newPageCardModal.pageTypeDialogue')}</option>
              <option value='Spread'>{t('newPageCardModal.pageTypeSpread')}</option>
            </select>
          </div>
        </div>

        <div>
          <label className='block font-semibold text-studio-ink mb-1.5'>
            {t('newPageCardModal.sceneTitleLabel')}
          </label>
          <input
            type='text'
            required
            placeholder={t('newPageCardModal.sceneTitlePlaceholder')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className='w-full px-3 py-2 bg-studio-paper-card rounded-xl border border-studio-line text-studio-ink focus:outline-none focus:border-studio-accent'
          />
        </div>

        <div className='grid grid-cols-2 gap-3'>
          <div>
            <label className='block font-semibold text-studio-ink mb-1.5'>
              {t('newPageCardModal.initialStageLabel')}
            </label>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value as KanbanStageKey)}
              className='w-full px-3 py-2 bg-studio-paper-card rounded-xl border border-studio-line text-studio-ink focus:outline-none focus:border-studio-accent font-semibold cursor-pointer'
            >
              <option value='script'>{t('newPageCardModal.stages.script')}</option>
              <option value='pencil'>{t('newPageCardModal.stages.pencil')}</option>
              <option value='ink'>{t('newPageCardModal.stages.ink')}</option>
              <option value='color'>{t('newPageCardModal.stages.color')}</option>
              <option value='letter'>{t('newPageCardModal.stages.letter')}</option>
              <option value='review'>{t('newPageCardModal.stages.review')}</option>
              <option value='approved'>{t('newPageCardModal.stages.approved')}</option>
            </select>
          </div>

          <div>
            <label className='block font-semibold text-studio-ink mb-1.5'>
              {t('newPageCardModal.assigneeLabel')}
            </label>
            <select
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              className='w-full px-3 py-2 bg-studio-paper-card rounded-xl border border-studio-line text-studio-ink focus:outline-none focus:border-studio-accent font-semibold cursor-pointer'
            >
              <option value='Kenji S.'>Kenji S. ({workRoleLabel('Artist', lang)})</option>
              <option value='Arata M.'>Arata M. ({workRoleLabel('Writer', lang)})</option>
              <option value='Mei L.'>Mei L. ({workRoleLabel('Artist', lang)})</option>
              <option value='Yuto T.'>Yuto T. ({workRoleLabel('Artist', lang)})</option>
              <option value='Tatsuki F.'>Tatsuki F. ({workRoleLabel('Producer', lang)})</option>
            </select>
          </div>
        </div>

        <div className='pt-2 flex items-center justify-between border-t border-studio-line'>
          <button
            type='button'
            onClick={onClose}
            className='px-3.5 py-2 bg-studio-paper-card hover:bg-studio-paper border border-studio-line text-studio-ink-muted text-xs font-semibold rounded-xl transition-colors cursor-pointer'
          >
            {t('newPageCardModal.cancel')}
          </button>
          <button
            type='submit'
            className='px-4 py-2 bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink text-xs font-semibold rounded-xl shadow-soft-sm transition-all cursor-pointer active:scale-95'
          >
            {t('newPageCardModal.submit')}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default NewPageCardModal;
