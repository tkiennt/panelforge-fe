// src/roles/producer/modals/ChapterAssignmentsModal.tsx
import React, { useState, useEffect } from 'react';
import { useTranslation } from '@/lib/i18n';
import { getStoredCurrentUserId, normalizeWorkspaceRole, readCachedWorkspace } from '@/types';
import { workspaceService } from '@/services/workspace.service';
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
  const [resolvedWorkspaceRole, setResolvedWorkspaceRole] = useState<string | null>(() =>
    normalizeWorkspaceRole(readCachedWorkspace()?.currentUserRole),
  );

  useEffect(() => {
    if (!isOpen || !workspaceId) return;
    let cancelled = false;
    workspaceService
      .getWorkspaceById(workspaceId)
      .then((ws) => {
        if (cancelled || !ws) return;
        const role = normalizeWorkspaceRole(ws.currentUserRole) || (ws.isOwner ? 'PRODUCER' : null);
        if (role) setResolvedWorkspaceRole(role);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, workspaceId]);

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
          currentUserRole={resolvedWorkspaceRole}
          isProducer={resolvedWorkspaceRole ? resolvedWorkspaceRole === 'PRODUCER' : true}
          isEditor={resolvedWorkspaceRole === 'EDITOR'}
          onShowToast={onShowToast}
        />
      </div>
    </Modal>
  );
};
