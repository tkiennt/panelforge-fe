import React from 'react';
import { Lock, MailWarning, Send, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Badge } from '@/shared/ui';

export interface MembersTabContentProps {
  filteredMembers: any[];
  tabCounts?: { ALL: number; LEAD: number; ARTIST: number; WRITER: number; EDITOR: number };
  memberRoleFilter?: string;
  onMemberRoleFilterChange?: (role: any) => void;
  memberSearchQuery?: string;
  onMemberSearchQueryChange?: (query: string) => void;
  canCreateStudio: boolean;
  onResendInvitation?: (memberId: string) => void;
  /** Thành viên đang được gửi lại lời mời (khoá nút để tránh bấm liên tục). */
  resendingMemberId?: string | null;
  onOpenEditAccess: (member: any) => void;
  onDeleteMember?: (member: { id: string; email: string }) => void;
  onOpenInviteModal?: () => void;
}

export const MembersTabContent: React.FC<MembersTabContentProps> = ({
  filteredMembers,
  canCreateStudio,
  onResendInvitation,
  resendingMemberId = null,
  onOpenEditAccess,
  onDeleteMember,
  onOpenInviteModal,
}) => {
  const { t } = useTranslation();

  const getInitials = (name?: string, email?: string): string => {
    if (name && name.trim()) {
      const parts = name.trim().split(/\s+/);
      if (parts.length >= 2) {
        return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
      }
      return name.slice(0, 2).toUpperCase();
    }
    if (email) {
      return email.slice(0, 2).toUpperCase();
    }
    return 'ME';
  };

  return (
    <div
      role='tabpanel'
      id='tabpanel-members'
      aria-labelledby='tab-members'
      className='flex flex-col gap-5 animate-in fade-in duration-200'
    >
      {/* Stitch Header */}
      <div className='flex items-center justify-between gap-4'>
        <div>
          <h2 className='font-serif text-2xl font-bold text-studio-ink'>
            {t('members.crewTab.title')}{' '}
            <span className='text-studio-ink-subtle font-normal text-base' id='crew-count-heading'>
              ({filteredMembers.length} {t('members.crewTab.memberCountUnit')})
            </span>
          </h2>
          <p className='text-xs text-studio-ink-subtle mt-0.5'>{t('members.crewTab.subtitle')}</p>
        </div>

        {canCreateStudio && onOpenInviteModal && (
          <button
            type='button'
            onClick={onOpenInviteModal}
            className='inline-flex items-center gap-1.5 bg-studio-action text-studio-accent-ink hover:bg-studio-action-hover px-3.5 py-1.5 rounded-lg text-xs font-semibold hover:bg-studio-action-hover transition-colors shadow-xs cursor-pointer'
          >
            <UserPlus className='w-4 h-4' />
            <span>{t('members.crewTab.inviteBtn')}</span>
          </button>
        )}
      </div>

      {/* Stitch Table */}
      <div className='bg-studio-paper-pure border border-studio-line-soft rounded-xl shadow-xs overflow-x-auto'>
        <table className='w-full text-left border-collapse text-xs'>
          <thead>
            <tr className='border-b border-studio-line-soft bg-studio-hover text-studio-ink-subtle font-semibold uppercase tracking-wider text-xs'>
              <th className='py-3 px-4'>{t('members.crewTab.colMember')}</th>
              <th className='py-3 px-4'>{t('members.crewTab.colRole')}</th>
              <th className='py-3 px-4'>{t('members.crewTab.colSeries')}</th>
              <th className='py-3 px-4'>{t('members.crewTab.colStatus')}</th>
              <th className='py-3 px-4 text-right'>{t('members.crewTab.colActions')}</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-studio-line-soft text-studio-ink' id='crew-table-body'>
            {filteredMembers.length === 0 ? (
              <tr>
                <td colSpan={5} className='py-12 text-center text-xs text-studio-ink-subtle'>
                  {t('members.crewTab.empty')}
                </td>
              </tr>
            ) : (
              filteredMembers.map((member) => {
                const roleStr = String(member.role || 'MEMBER').toUpperCase();
                const isProducer = roleStr === 'PRODUCER' || roleStr === '0' || member.isOwner;
                const isEditor = roleStr === 'EDITOR' || roleStr === '4';
                const isWriter = roleStr === 'WRITER' || roleStr === '1';
                const isArtist = roleStr === 'ARTIST' || roleStr === 'LEAD' || roleStr === '2';
                const isLetterer = roleStr === 'LETTERER' || roleStr === '3';
                const isPublisher = roleStr === 'PUBLISHER';
                const memberId: string = member.userId || member.id;

                const roleBadgeClass = isProducer
                  ? 'bg-studio-accent-soft text-studio-accent-text'
                  : isEditor
                    ? 'bg-studio-info/10 text-studio-info'
                    : isArtist
                      ? 'bg-studio-warning-soft text-studio-warning'
                      : isWriter
                        ? 'bg-studio-hover text-studio-ink-muted'
                        : isLetterer
                          ? 'bg-studio-hover text-studio-ink-muted'
                          : 'bg-studio-hover text-studio-ink-muted';

                const roleDisplayName = isProducer
                  ? t('members.crewTab.roleProducer')
                  : isWriter
                    ? t('members.crewTab.roleWriter')
                    : isArtist
                      ? t('members.crewTab.roleArtist')
                      : isEditor
                        ? t('members.crewTab.roleEditor')
                        : isLetterer
                          ? t('members.crewTab.roleLetterer')
                          : isPublisher
                            ? t('members.crewTab.rolePublisher')
                            : member.role || t('members.crewTab.roleDefault');

                const avatarColorClass = isProducer
                  ? 'bg-studio-accent-soft text-studio-accent-text'
                  : isEditor
                    ? 'bg-studio-info/10 text-studio-info'
                    : isArtist
                      ? 'bg-studio-warning-soft text-studio-warning'
                      : isWriter
                        ? 'bg-studio-track text-studio-ink-muted'
                        : 'bg-studio-hover text-studio-ink-muted';

                const memberName = member.fullName || member.name || member.email?.split('@')[0];
                const initials = getInitials(member.fullName || member.name, member.email);
                const isPending = member.status === 'Pending' || member.isEmailConfirmed === false;
                const canResend =
                  canCreateStudio && isPending && !member.isOwner && !!onResendInvitation;
                const isResending = resendingMemberId === memberId;

                return (
                  <tr
                    key={member.userId || member.id || member.email}
                    className='hover:bg-studio-hover transition-colors'
                  >
                    <td className='py-3 px-4 flex items-center gap-3'>
                      <div
                        className={`w-8 h-8 rounded-full font-bold flex items-center justify-center shrink-0 text-xs ${avatarColorClass}`}
                      >
                        {initials}
                      </div>
                      <div>
                        <div className='font-semibold text-studio-ink text-xs flex items-center gap-1.5'>
                          <span>{memberName}</span>
                          {member.isOwner && (
                            <span className='px-1.5 py-0.2 rounded text-xs bg-studio-accent-soft text-studio-accent-text font-bold'>
                              {t('members.crewTab.ownerBadge')}
                            </span>
                          )}
                          {member.isYou && (
                            <span className='px-1.5 py-0.2 rounded text-xs bg-studio-info/10 text-studio-info font-bold'>
                              {t('members.crewTab.youBadge')}
                            </span>
                          )}
                        </div>
                        <div className='text-xs text-studio-ink-subtle mt-0.5'>{member.email}</div>
                      </div>
                    </td>

                    <td className='py-3 px-4'>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold ${roleBadgeClass}`}
                      >
                        {roleDisplayName}
                      </span>
                    </td>

                    <td className='py-3 px-4'>
                      <span className='font-medium text-studio-ink-muted'>
                        {isProducer
                          ? t('members.crewTab.allSeriesFullAccess')
                          : member.participatingSeries || member.seriesName || '—'}
                      </span>
                    </td>

                    <td className='py-3 px-4'>
                      {isPending ? (
                        <Badge tone='warning' size='sm' dot>
                          {t('members.crewTab.statusPending')}
                        </Badge>
                      ) : (
                        <span className='inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400'>
                          <span
                            className='size-1.5 rounded-full bg-emerald-500'
                            aria-hidden='true'
                          />
                          {t('members.crewTab.statusActive')}
                        </span>
                      )}
                      {member.invitationEmailSent === false && (
                        <Badge
                          tone='danger'
                          size='sm'
                          icon={<MailWarning aria-hidden='true' />}
                          className='ml-1.5'
                        >
                          {t('members.crewTab.emailNotSentBadge')}
                        </Badge>
                      )}
                    </td>

                    <td className='py-3 px-4 text-right'>
                      {member.isOwner ? (
                        <span
                          className='inline-flex items-center gap-1 text-studio-ink-subtle'
                          title={t('members.crewTab.ownerLockedHint')}
                        >
                          <Lock className='size-3.5' aria-hidden='true' />
                          <span className='sr-only'>{t('members.crewTab.ownerLockedHint')}</span>
                        </span>
                      ) : canCreateStudio ? (
                        <div className='inline-flex items-center justify-end gap-1.5'>
                          {canResend && (
                            <button
                              type='button'
                              onClick={() => onResendInvitation(memberId)}
                              disabled={isResending}
                              className='focus-ring inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-studio-warning hover:bg-studio-warning-soft cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                            >
                              <Send className='size-3.5' aria-hidden='true' />
                              {isResending
                                ? t('members.crewTab.actionResending')
                                : t('members.crewTab.actionResendInvitation')}
                            </button>
                          )}
                          <button
                            type='button'
                            onClick={() => onOpenEditAccess(member)}
                            className='focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2.5 text-xs font-semibold text-studio-ink-muted shadow-2xs hover:border-head-line hover:text-studio-ink cursor-pointer'
                          >
                            <ShieldCheck
                              className='size-3.5 text-studio-accent-text'
                              aria-hidden='true'
                            />
                            {t('members.crewTab.actionEditAccess')}
                          </button>
                          {onDeleteMember && (
                            <button
                              type='button'
                              onClick={() => onDeleteMember({ id: memberId, email: member.email })}
                              aria-label={`${t('members.crewTab.actionDelete')} ${memberName}`}
                              title={t('members.crewTab.actionDelete')}
                              className='focus-ring inline-flex size-8 items-center justify-center rounded-lg text-studio-ink-subtle hover:bg-rose-50 hover:text-rose-600 cursor-pointer'
                            >
                              <Trash2 className='size-3.5' aria-hidden='true' />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className='text-studio-ink-subtle font-medium'>—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
