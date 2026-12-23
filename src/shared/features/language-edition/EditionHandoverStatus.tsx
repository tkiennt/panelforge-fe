import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { Badge, type SurfaceTone } from '@/shared/ui';
import type { ChapterEditionDto } from '@/services/chapter-edition.service';

type HandoverState = 'handedOver' | 'sentBack' | 'ready' | 'notApproved';

const TONE: Record<HandoverState, SurfaceTone> = {
  handedOver: 'success',
  sentBack: 'danger',
  ready: 'warning',
  notApproved: 'neutral',
};

export const editionHandoverState = (edition: ChapterEditionDto): HandoverState => {
  if (edition.isHandedOver) return 'handedOver';
  if (edition.status !== 'Approved') return 'notApproved';
  return edition.sentBackAt ? 'sentBack' : 'ready';
};

/** IMP-6.1/6.2: trạng thái bàn giao của một ấn bản, kèm lý do khi Publisher trả lại. */
export const EditionHandoverStatus: React.FC<{ edition: ChapterEditionDto }> = ({ edition }) => {
  const { t } = useTranslation('production');
  const state = editionHandoverState(edition);
  return (
    <span className='inline-flex flex-wrap items-center gap-1.5 text-xs'>
      <Badge tone={TONE[state]} data-testid={`edition-handover-state-${edition.languageCode}`}>
        {t(`translationEdition.handover.${state}`)}
      </Badge>
      {state === 'sentBack' && edition.sendBackReason && (
        <span
          className='text-studio-danger'
          data-testid={`edition-sendback-reason-${edition.languageCode}`}
        >
          {t('translationEdition.handover.sentBackReason', { reason: edition.sendBackReason })}
        </span>
      )}
    </span>
  );
};
