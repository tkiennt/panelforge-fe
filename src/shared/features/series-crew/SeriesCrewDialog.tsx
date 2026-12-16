import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui';
import { SeriesMembersModal } from '@/roles/producer/modals/SeriesMembersModal';
import { SeriesCrewList } from './SeriesCrewList';

export interface SeriesCrewDialogProps {
  isOpen: boolean;
  onClose: () => void;
  workspaceId: string;
  seriesId: string;
  seriesTitle: string;
  /** Producer thêm, bớt người và đổi vai (D10); vai khác chỉ xem. */
  canManage: boolean;
  onMembersChanged?: () => void;
}

/** Popup Ê-kíp Series (UIP-2, RDS-V02): thay mục `crew` ở sidebar, mở từ nút trên SeriesHeader. */
export const SeriesCrewDialog: React.FC<SeriesCrewDialogProps> = ({
  isOpen,
  onClose,
  workspaceId,
  seriesId,
  seriesTitle,
  canManage,
  onMembersChanged,
}) => {
  const { t } = useTranslation();

  if (canManage) {
    return (
      <SeriesMembersModal
        isOpen={isOpen}
        workspaceId={workspaceId}
        seriesId={seriesId}
        seriesTitle={seriesTitle}
        onClose={onClose}
        onMembersChanged={onMembersChanged}
      />
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='lg'
      title={t('navigation.seriesHeader.crewDialogTitle')}
      description={t('navigation.seriesHeader.crewReadOnly')}
      data-testid='series-crew-dialog'
    >
      <SeriesCrewList seriesId={seriesId} />
    </Modal>
  );
};

export default SeriesCrewDialog;
