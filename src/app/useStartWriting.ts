import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { workspaceService } from '@/services/workspace.service';
import { useToast } from '@/shared/context/ToastContext';
import { isWriterSomewhere } from '@/types';

/**
 * Plan 40 A+: mở Bàn viết từ khu Độc giả. Đã viết ở đâu đó (có không gian riêng hoặc là Writer ở Studio)
 * thì mở `/writer`; chưa thì tạo không gian viết riêng (COL-01, 409 thì dùng không gian đã có).
 * `markStudioMember` chạy trước khi đi: tài khoản thôi là Độc giả, `ReaderGate` không chuyển về `/catalog`.
 */
export function useStartWriting(markStudioMember: () => void) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { t } = useTranslation();

  return useCallback(async () => {
    try {
      const mine = await workspaceService.fetchMyWorkspaces();
      if (!isWriterSomewhere(mine)) await workspaceService.openPersonalWorkspace();
      // `/writer` đọc loại không gian từ cache ['workspaces','mine',…]; cache cũ chưa có không gian mới.
      await queryClient.invalidateQueries({ queryKey: ['workspaces', 'mine'] });
      markStudioMember();
      navigate('/writer');
    } catch (error) {
      showToast(t('workspace.personal.openFailed'), (error as Error).message, { type: 'error' });
    }
  }, [markStudioMember, navigate, queryClient, showToast, t]);
}
