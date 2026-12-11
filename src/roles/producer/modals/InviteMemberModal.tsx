import React, { useState } from 'react';
import { Mail, UserPlus, Send, AlertTriangle } from 'lucide-react';
import { workspaceService, WorkspaceMemberDto } from '@/services/workspace.service';
import { Modal } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import type { ToastOptions } from '@/shared/context/ToastContext';

export interface InviteMemberModalProps {
  isOpen: boolean;
  workspaceId: string;
  onClose: () => void;
  onInvited: (newMember: WorkspaceMemberDto) => void;
  onShowToast: (title: string, desc: string, options?: ToastOptions) => void;
}

interface RoleOption {
  value: string;
  titleKey: string;
  descKey: string;
}

// Spec D10, Q44: ở cấp Studio chỉ có Thành viên, Producer hoặc Publisher; Writer/Artist/Letterer/Editor gán khi thêm vào từng Series.
const ROLE_OPTIONS: RoleOption[] = [
  {
    value: 'Member',
    titleKey: 'members.studioInviteModal.roles.memberTitle',
    descKey: 'members.studioInviteModal.roles.memberDesc',
  },
  {
    value: 'Producer',
    titleKey: 'members.studioInviteModal.roles.producerTitle',
    descKey: 'members.studioInviteModal.roles.producerDesc',
  },
  {
    value: 'Publisher',
    titleKey: 'members.studioInviteModal.roles.publisherTitle',
    descKey: 'members.studioInviteModal.roles.publisherDesc',
  },
] as const;

export const InviteMemberModal: React.FC<InviteMemberModalProps> = ({
  isOpen,
  workspaceId,
  onClose,
  onInvited,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const [email, setEmail] = useState('');
  const [selectedRole, setSelectedRole] = useState('Member');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg(t('members.studioInviteModal.errorEmptyEmail'));
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg(t('members.studioInviteModal.errorInvalidEmail'));
      return;
    }

    if (!workspaceId) {
      setErrorMsg(t('members.studioInviteModal.errorSendFailed'));
      return;
    }

    setErrorMsg('');
    setIsSubmitting(true);

    try {
      const addedMember = await workspaceService.addMember(workspaceId, {
        email: trimmedEmail,
        role: selectedRole,
      });

      const pendingMember: WorkspaceMemberDto = {
        ...addedMember,
        status: addedMember.status || 'Pending',
        isEmailConfirmed: addedMember.isEmailConfirmed ?? false,
      };

      onInvited(pendingMember);
      // Thành viên đã được thêm nhưng mail mời không đi: báo rõ để Producer bấm "Gửi lại lời mời"
      if (addedMember.invitationEmailSent === false) {
        onShowToast(
          t('members.studioInviteModal.toastEmailFailedTitle'),
          t('members.studioInviteModal.toastEmailFailedDesc', { email: trimmedEmail }),
          { tone: 'warning' },
        );
      } else {
        onShowToast(
          t('members.studioInviteModal.toastSuccessTitle'),
          t('members.studioInviteModal.toastSuccessDesc', { email: trimmedEmail }),
        );
      }
      setEmail('');
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || t('members.studioInviteModal.errorSendFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalTitle = (
    <div className='flex items-center gap-3'>
      <div className='w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0'>
        <UserPlus className='w-5 h-5 text-orange-600' />
      </div>
      <div>
        <div className='font-bold text-studio-ink text-base'>
          {t('members.studioInviteModal.title')}
        </div>
        <div className='text-xs text-studio-ink-subtle font-normal mt-0.5'>
          {t('members.studioInviteModal.subtitle')}
        </div>
      </div>
    </div>
  );

  const modalFooter = (
    <div className='flex items-center justify-end gap-2.5 w-full'>
      <button
        type='button'
        onClick={onClose}
        className='px-4 py-2.5 rounded-xl border border-studio-line-soft bg-studio-paper-pure font-medium text-studio-ink-muted hover:bg-studio-paper-warm cursor-pointer transition-colors text-xs'
      >
        {t('members.studioInviteModal.cancelBtn')}
      </button>
      <button
        type='submit'
        form='invite-studio-member-form'
        disabled={isSubmitting}
        className='px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors text-xs disabled:opacity-50'
      >
        <Send className='w-4 h-4' />
        <span>
          {isSubmitting
            ? t('members.studioInviteModal.submitting')
            : t('members.studioInviteModal.submitBtn')}
        </span>
      </button>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      footer={modalFooter}
      closeLabel={t('members.studioInviteModal.closeLabel')}
      size='md'
    >
      <form
        id='invite-studio-member-form'
        onSubmit={handleSubmit}
        className='flex flex-col gap-5 text-xs'
      >
        {errorMsg && (
          <div className='p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2'>
            <AlertTriangle className='w-4 h-4 shrink-0' />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className='flex flex-col gap-1.5'>
          <label htmlFor='invite-member-email' className='font-semibold text-studio-ink text-xs'>
            {t('members.studioInviteModal.emailLabel')} <span className='text-orange-600'>*</span>
          </label>
          <div className='relative'>
            <Mail className='w-4 h-4 text-studio-ink-faint absolute left-3 top-2.5' />
            <input
              id='invite-member-email'
              type='text'
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('members.studioInviteModal.emailPlaceholder')}
              className='w-full bg-studio-paper-pure border border-studio-line-soft rounded-xl pl-9 pr-3.5 py-2 text-studio-ink text-xs focus:outline-none focus:ring-1 focus:ring-orange-600 shadow-2xs font-medium placeholder:text-studio-ink-faint'
            />
          </div>
        </div>

        <div className='flex flex-col gap-2'>
          <div className='flex items-center justify-between'>
            <label className='font-semibold text-studio-ink text-xs'>
              {t('members.studioInviteModal.roleLabel')} <span className='text-orange-600'>*</span>
            </label>
          </div>
          <div className='grid grid-cols-1 gap-2 overflow-y-auto pr-1'>
            {ROLE_OPTIONS.map((role) => {
              const isSelected = selectedRole === role.value;
              return (
                <label
                  key={role.value}
                  className={`border rounded-xl px-3.5 py-2.5 flex items-center gap-3 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-orange-600 bg-studio-accent-soft/50'
                      : 'border-studio-line-soft hover:bg-studio-paper-warm'
                  }`}
                >
                  <input
                    type='radio'
                    name='member_role'
                    value={role.value}
                    checked={isSelected}
                    onChange={() => setSelectedRole(role.value)}
                    className='accent-orange-600 shrink-0'
                  />
                  <div className='flex-1 flex flex-col'>
                    <span className='font-semibold text-studio-ink text-xs'>
                      {t(role.titleKey)}
                    </span>
                    <p className='text-xs text-studio-ink-subtle mt-0.5'>{t(role.descKey)}</p>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </form>
    </Modal>
  );
};
