import React from 'react';
import { Check, Mail, X } from 'lucide-react';
import type { WorkspaceDto, WorkspaceSeriesPreviewDto } from '@/types';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Alert, AvatarInitials, Badge, Button, Panel } from '@/shared/ui';

type T = (key: string, paramsOrDefault?: Record<string, string | number> | string) => string;

export interface PendingInvitation {
  workspaceId: string;
  workspaceName: string;
  ownerName: string;
  ownerEmail: string;
  role: string;
  invitedAt: string;
}

/**
 * Lời mời tham gia studio đang chờ (GET /Workspaces/pending-invitations).
 * Hàng theo Lucian UX/UI #285 (Team invites through to acceptance): ảnh đại diện, tên, nhãn chờ, nút trả lời.
 */
export const PendingInvitations: React.FC<{
  invitations: PendingInvitation[];
  busyId: string | null;
  error: string | null;
  t: T;
  roleLabel: (role: string) => string;
  timeAgo: (date: string) => string;
  onAccept: (inv: PendingInvitation) => void;
  onReject: (inv: PendingInvitation) => void;
}> = ({ invitations, busyId, error, t, roleLabel, timeAgo, onAccept, onReject }) => (
  <Panel
    as='section'
    aria-label={t('workspace.shelf.invitations.title')}
    title={t('workspace.shelf.invitations.title')}
    icon={Mail}
    count={invitations.length}
    emphasis={invitations.length > 0 ? 'attention' : 'default'}
    data-testid='ws-invitations'
  >
    {error && (
      <Alert tone='danger' className='mb-3 text-sm'>
        {error}
      </Alert>
    )}
    {invitations.length === 0 ? (
      <p
        className='text-xs leading-relaxed text-studio-ink-subtle'
        data-testid='ws-invitations-empty'
      >
        {t('workspace.shelf.invitations.empty')}
      </p>
    ) : (
      <ul className='-mx-1 divide-y divide-studio-line-soft' role='list'>
        {invitations.map((inv) => {
          const busy = busyId === inv.workspaceId;
          return (
            <li key={inv.workspaceId} className='u285-row flex flex-col gap-2.5 px-1 py-3'>
              <div className='flex items-start gap-2.5'>
                <AvatarInitials id={inv.workspaceId} name={inv.workspaceName} size={34} />
                <div className='min-w-0 flex-1'>
                  <p className='truncate text-sm font-semibold text-studio-ink'>
                    {inv.workspaceName}
                  </p>
                  <p className='text-xs leading-snug text-studio-ink-subtle'>
                    {t('workspace.shelf.invitations.from', {
                      owner: inv.ownerName,
                      role: roleLabel(inv.role),
                    })}
                    {' · '}
                    {timeAgo(inv.invitedAt)}
                  </p>
                </div>
                <Badge tone='warning' size='sm' className='u285-pending shrink-0'>
                  {t('workspace.shelf.invitations.pending')}
                </Badge>
              </div>
              <div className='flex justify-end gap-2'>
                <Button
                  variant='ghost'
                  size='sm'
                  disabled={busy}
                  onClick={() => onReject(inv)}
                  aria-label={`${t('workspace.shelf.invitations.reject')}: ${inv.workspaceName}`}
                >
                  <X className='w-4 h-4' aria-hidden='true' />
                  {t('workspace.shelf.invitations.reject')}
                </Button>
                <Button
                  variant='primary'
                  size='sm'
                  disabled={busy}
                  onClick={() => onAccept(inv)}
                  aria-label={`${t('workspace.shelf.invitations.accept')}: ${inv.workspaceName}`}
                >
                  <Check className='w-4 h-4' aria-hidden='true' />
                  {t('workspace.shelf.invitations.accept')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    )}
  </Panel>
);

/**
 * Bìa card khi studio chưa có ảnh bìa riêng: series của studio đứng như các tập truyện trên kệ.
 * Có ảnh bìa series thì dùng ảnh, chưa có thì là gáy sách in tên series theo chiều dọc.
 */
// Chiều cao so le nhẹ như sách thật trên kệ (theo vị trí, không ngẫu nhiên để không nhảy khi render lại)
const SPINE_HEIGHTS = ['h-full', 'h-[90%]', 'h-[95%]'];

export const SeriesShelf: React.FC<{
  series: WorkspaceSeriesPreviewDto[];
  more: number;
  tone: string;
}> = ({ series, more, tone }) => (
  <div className='absolute inset-0 bg-[#F5F2EC]' data-testid='ws-series-shelf'>
    <div className='absolute left-8 right-8 bottom-3 top-7 flex items-end gap-2'>
      {series.map((s, i) =>
        s.coverUrl ? (
          // Có ảnh bìa: tập truyện quay mặt bìa ra ngoài
          <div
            key={s.id}
            title={s.title}
            className='relative h-full aspect-[2/3] rounded-sm overflow-hidden border border-black/10 shadow-sm bg-studio-track'
          >
            <AuthenticatedImage
              src={s.coverUrl}
              alt={s.title}
              loading='lazy'
              className='absolute inset-0 w-full h-full object-cover !bg-transparent'
              fallback={
                <span className='absolute inset-0 flex items-center justify-center p-2 text-center font-serif text-sm font-bold text-studio-ink-muted'>
                  {s.title}
                </span>
              }
            />
          </div>
        ) : (
          // Chưa có ảnh bìa: gáy sách in tên series theo chiều dọc
          <div
            key={s.id}
            title={s.title}
            className={`relative ${SPINE_HEIGHTS[i % SPINE_HEIGHTS.length]} w-12 rounded-[3px] overflow-hidden border border-black/15 shadow-sm`}
            style={{ backgroundColor: tone, filter: i % 2 ? 'brightness(0.88)' : undefined }}
          >
            <span className='absolute inset-x-0 top-2 h-1 bg-white/35' aria-hidden='true' />
            <span className='absolute inset-x-0 bottom-2 h-1 bg-white/35' aria-hidden='true' />
            <span className='absolute inset-0 flex items-start justify-center py-5 font-serif text-sm font-bold text-white [writing-mode:vertical-rl] overflow-hidden whitespace-nowrap text-ellipsis'>
              {s.title}
            </span>
          </div>
        ),
      )}
      {more > 0 && (
        <div className='h-[70%] w-10 rounded-[3px] border border-studio-line bg-studio-paper-pure flex items-center justify-center text-xs font-mono font-semibold text-studio-ink-muted'>
          +{more}
        </div>
      )}
    </div>
    <div
      className='absolute inset-x-0 bottom-0 h-3 bg-[#D9CFBF] border-t border-[#C4B8A5]'
      aria-hidden='true'
    />
  </div>
);
