import React from 'react';
import { AdminUserItem } from '@/services/admin.service';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { Button, Modal } from '@/shared/ui';

interface AdminAssignRoleModalProps {
  user: AdminUserItem;
  selectedNewRoles: string[];
  setSelectedNewRoles: React.Dispatch<React.SetStateAction<string[]>>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting: boolean;
}

export const AdminAssignRoleModal: React.FC<AdminAssignRoleModalProps> = ({
  user,
  selectedNewRoles,
  setSelectedNewRoles,
  onClose,
  onSubmit,
  isSubmitting,
}) => {
  const { t } = useTranslation();

  const options = [
    {
      key: 'Producer',
      label: t('admin.users.assignModal.producerLabel'),
      desc: t('admin.users.assignModal.producerDesc'),
    },
    {
      key: 'User',
      label: t('admin.users.assignModal.userLabel'),
      desc: t('admin.users.assignModal.userDesc'),
    },
    {
      key: 'Admin',
      label: t('admin.users.assignModal.adminLabel'),
      desc: t('admin.users.assignModal.adminDesc'),
    },
  ];

  const currentRoleLabel =
    user.canCreateStudio && user.role.toLowerCase() !== 'admin'
      ? t('admin.users.roles.producer')
      : user.role === 'Admin'
        ? t('admin.users.roles.admin')
        : t('admin.users.roles.user');

  return (
    <Modal
      isOpen={true}
      className='pf-admin bg-studio-paper-card border-studio-line text-studio-ink-muted'
      title={t('admin.users.assignModal.title')}
      description={
        <span className='break-all'>
          {user.email} · {t('admin.users.assignModal.currentRolePrefix')}{' '}
          <strong className='text-studio-ink-muted'>{currentRoleLabel}</strong>
        </span>
      }
      onClose={onClose}
      footer={
        <>
          <Button radius='xl' density='comfortable' onClick={onClose} disabled={isSubmitting}>
            {t('admin.users.assignModal.cancel')}
          </Button>
          <Button
            radius='xl'
            density='comfortable'
            type='submit'
            form='admin-assign-role-form'
            variant='primary'
            loading={isSubmitting}
          >
            {t('admin.users.assignModal.save')}
          </Button>
        </>
      }
    >
      <form id='admin-assign-role-form' onSubmit={onSubmit} className='space-y-3'>
        <fieldset className='space-y-2'>
          <legend className='text-sm font-semibold text-studio-ink-muted mb-2'>
            {t('admin.users.assignModal.systemPermission')}
          </legend>
          {options.map((r) => {
            const isSelected = selectedNewRoles.includes(r.key);
            return (
              <label
                key={r.key}
                className={cn(
                  'flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors',
                  'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-studio-accent',
                  isSelected
                    ? 'border-studio-accent bg-studio-accent-soft'
                    : 'border-studio-line bg-studio-paper-pure hover:bg-studio-hover',
                )}
              >
                <input
                  type='radio'
                  name='roleOption'
                  className='mt-0.5 w-4 h-4 accent-[#F97316] cursor-pointer'
                  checked={isSelected}
                  onChange={() => setSelectedNewRoles([r.key])}
                />
                <span>
                  <span className='block text-sm font-semibold text-studio-ink'>{r.label}</span>
                  <span className='block text-sm text-studio-ink-subtle'>{r.desc}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <p className='text-xs text-studio-ink-subtle'>
          {t('admin.users.assignModal.projectRolesNote')}
        </p>
      </form>
    </Modal>
  );
};
