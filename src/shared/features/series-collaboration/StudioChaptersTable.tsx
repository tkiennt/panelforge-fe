import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { seriesCollaborationService } from '@/services/seriesCollaboration.service';
import { Alert, Badge, Button } from '@/shared/ui';
import { useToast } from '@/shared/context/ToastContext';

/** COL-15: từng chương của Series viết riêng đã sang Studio hay chưa, và nút gửi chương đã có kịch bản. */
export const StudioChaptersTable: React.FC<{ seriesId: string; seriesTitle: string }> = ({
  seriesId,
  seriesTitle,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryKey = ['series', seriesId, 'studio-chapters'];
  const chapters = useQuery({
    queryKey,
    queryFn: () => seriesCollaborationService.studioChapters(seriesId),
    retry: false,
  });

  const send = async (chapterId: string, n: number) => {
    setBusy(chapterId);
    setError(null);
    try {
      const res = await seriesCollaborationService.sendToStudio(seriesId, chapterId);
      toast.success(t('workspace.collab.mine.sent', { n, version: res.versionNumber }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      await queryClient.invalidateQueries({ queryKey });
      setBusy(null);
    }
  };

  const note = 'border-t border-studio-line px-4 py-3 text-xs text-studio-ink-muted';
  if (chapters.isLoading)
    return (
      <p role='status' className={note}>
        {t('workspace.collab.mine.loading')}
      </p>
    );
  if (chapters.error)
    return (
      <Alert
        tone='danger'
        className='m-4'
        action={
          <Button size='sm' onClick={() => void chapters.refetch()}>
            {t('workspace.shelf.retry')}
          </Button>
        }
      >
        {chapters.error.message}
      </Alert>
    );
  if (!chapters.data?.length) return null;

  const cell = 'px-4 py-3 text-left align-middle';
  return (
    <>
      {error && (
        <Alert tone='warning' className='m-4'>
          {error}
        </Alert>
      )}
      <table
        className='w-full border-t border-studio-line text-sm'
        aria-label={t('workspace.collab.mine.chaptersOf', { title: seriesTitle })}
      >
        <thead className='bg-studio-zone text-xs text-studio-ink-muted'>
          <tr>
            <th className={`${cell} font-medium`}>{t('workspace.collab.mine.colChapter')}</th>
            <th className={`${cell} font-medium`}>{t('workspace.collab.mine.colStatus')}</th>
            <th className={cell}>
              <span className='sr-only'>{t('workspace.collab.mine.sendToStudio')}</span>
            </th>
          </tr>
        </thead>
        <tbody className='divide-y divide-studio-line'>
          {chapters.data.map((ch) => (
            <tr key={ch.chapterId} data-testid={`studio-chapter-state-${ch.chapterNumber}`}>
              <td className={`${cell} font-medium text-studio-ink`}>
                {t('workspace.collab.chapterLabel', { n: ch.chapterNumber })}
                {ch.title ? ` · ${ch.title}` : ''}
              </td>
              <td className={cell}>
                {ch.state === 'Ready' ? (
                  <span className='text-studio-ink-muted'>{t('workspace.collab.mine.Ready')}</span>
                ) : (
                  <Badge
                    size='sm'
                    tone={ch.state === 'InStudio' ? 'success' : 'neutral'}
                    icon={ch.state === 'InStudio' ? <CircleCheck aria-hidden='true' /> : undefined}
                  >
                    {t(`workspace.collab.mine.${ch.state}`)}
                  </Badge>
                )}
              </td>
              <td className={`${cell} text-right`}>
                {ch.state === 'Ready' && (
                  <Button
                    variant='primary'
                    size='sm'
                    disabled={busy !== null}
                    loading={busy === ch.chapterId}
                    onClick={() => void send(ch.chapterId, ch.chapterNumber)}
                    data-testid={`send-to-studio-${ch.chapterNumber}`}
                  >
                    {t('workspace.collab.mine.sendToStudio')}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
};
