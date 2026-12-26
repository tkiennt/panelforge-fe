import React from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Alert, ButtonLink } from '@/shared/ui';
import { workspaceService } from '@/services/workspace.service';
import { useTranslation } from '@/lib/i18n';

// Lời mời vào Studio mang vai cấp workspace (Producer, Publisher, Member); vai sản xuất gán theo Series.
const ROLE_KEYS = new Set([
  'producer',
  'publisher',
  'member',
  'writer',
  'artist',
  'letterer',
  'editor',
]);

export interface PendingInvitationBannerProps {
  /** Chỉ hỏi lời mời khi đã đăng nhập. */
  enabled?: boolean;
  className?: string;
}

/**
 * Dải báo lời mời vào Studio (plan 40 A+, T5): không chặn màn hình, chỉ dẫn tới Thông báo,
 * nơi nhận hoặc từ chối lời mời. Không có lời mời hoặc lỗi thì không hiện gì.
 */
export const PendingInvitationBanner: React.FC<PendingInvitationBannerProps> = ({
  enabled = true,
  className,
}) => {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ['workspace', 'pending-invitations'],
    queryFn: () => workspaceService.getPendingInvitations(),
    enabled,
    retry: false,
    // Nhận hoặc từ chối ở trang Thông báo: mỗi lần dải báo hiện lại thì hỏi lại.
    staleTime: 0,
  });
  const invitations = data ?? [];
  if (!enabled || invitations.length === 0) return null;

  const [first] = invitations;
  const roleKey = first.role?.trim().toLowerCase() ?? '';
  const message =
    invitations.length === 1
      ? t('workspace.reader.inviteBanner.one', {
          studio: first.workspaceName,
          role: ROLE_KEYS.has(roleKey)
            ? t(`workspace.shelf.role.${roleKey}`)
            : first.role || t('workspace.shelf.role.member'),
        })
      : t('workspace.reader.inviteBanner.many', { count: invitations.length });

  return (
    <Alert
      tone='info'
      icon={<Mail />}
      className={className ?? 'rounded-none border-x-0'}
      action={
        <ButtonLink
          to='/catalog/notifications'
          size='sm'
          trailingIcon={<ArrowRight aria-hidden='true' />}
        >
          {t('workspace.reader.inviteBanner.view')}
        </ButtonLink>
      }
    >
      {message}
    </Alert>
  );
};
