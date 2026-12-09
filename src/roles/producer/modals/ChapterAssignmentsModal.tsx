// src/roles/producer/modals/ChapterAssignmentsModal.tsx
import React, { useState, useEffect } from 'react';
import { useTranslation } from '@/lib/i18n';
import { getStoredCurrentUserId, normalizeWorkspaceRole } from '@/types';
import { seriesService } from '@/services/series.service';
import { TaskGridBoard } from '@/shared/features/pipeline-board/TaskGridBoard';
import { Modal } from '@/shared/ui';

interface ChapterAssignmentsModalProps {
  isOpen: boolean;
  workspaceId: string;
  seriesId: string;
  chapterId: string;
  chapterNumber?: number | string;
  chapterTitle?: string;
  onClose: () => void;
  onShowToast?: (title: string, desc: string) => void;
}

export const ChapterAssignmentsModal: React.FC<ChapterAssignmentsModalProps> = ({
  isOpen,
  workspaceId,
  seriesId,
  chapterId,
  chapterNumber,
  chapterTitle,
  onClose,
  onShowToast,
}) => {
  const { t } = useTranslation('pipeline');
  const currentUserId = getStoredCurrentUserId() ?? undefined;
  // ASG-11/12: quyền trên lưới theo vai trò của Series (BE kiểm Editor của Series), không theo vai trò Workspace.
  const [seriesRole, setSeriesRole] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !seriesId) return;
    let cancelled = false;
    setSeriesRole(null);
    seriesService
      .getSeriesById(seriesId)
      .then((detail) => {
        if (!cancelled) setSeriesRole(normalizeWorkspaceRole(detail?.currentUserRole));
      })
      .catch(() => {
        // Không đọc được vai trò thì lưới chỉ xem; BE vẫn kiểm quyền khi thao tác.
        if (!cancelled) setSeriesRole(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, seriesId]);

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='xl'
      title={`${t('chapterAssignmentsModal.title', {
        chapterNumber: chapterNumber || '',
      })}${chapterTitle ? ` (${chapterTitle})` : ''}`}
      closeLabel={t('common.actions.close', 'Đóng modal')}
    >
      <div className='text-xs'>
        <TaskGridBoard
          chapterId={chapterId}
          seriesId={seriesId}
          workspaceId={workspaceId}
          currentUserId={currentUserId}
          currentUserRole={seriesRole}
          isProducer={seriesRole === 'PRODUCER'}
          isEditor={seriesRole === 'EDITOR'}
          onShowToast={onShowToast}
        />
      </div>
    </Modal>
  );
};
