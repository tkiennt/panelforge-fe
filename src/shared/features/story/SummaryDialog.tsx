import { useState } from 'react';
import { isAxiosError } from 'axios';
import { History } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { aiAgentsService } from '@/services/aiAgents.service';
import { storyService, type StoryChapterDto } from '@/services/story.service';
import { Alert, Button, Field, Modal, Textarea } from '@/shared/ui';
import { StoryActivity } from './StoryActivity';

interface Props {
  seriesId: string;
  workspaceId?: string;
  role?: string | null;
  chapter: StoryChapterDto;
  busy: boolean;
  error?: string;
  onClose: () => void;
  onReverted?: () => void | Promise<unknown>;
  save: (request: () => Promise<unknown>) => void;
}

export function SummaryDialog({
  seriesId,
  workspaceId,
  role,
  chapter,
  busy,
  error,
  onClose,
  onReverted,
  save,
}: Props) {
  const { t } = useTranslation();
  const [text, setText] = useState(chapter.summary?.text ?? '');
  const [pending, setPending] = useState<{ id: string; text: string } | null>(null);
  const [accepted, setAccepted] = useState<string>();
  const [working, setWorking] = useState(false);
  const [aiError, setAiError] = useState('');
  const [activityOpen, setActivityOpen] = useState(false);
  const locked = working || busy;

  async function act(decision?: 'accept' | 'reject') {
    setWorking(true);
    setAiError('');
    try {
      if (!decision) {
        const draft = await storyService.draftChapterSummary(seriesId, chapter.id);
        const payload = draft.payload;
        if (
          !payload ||
          typeof payload !== 'object' ||
          !('text' in payload) ||
          typeof payload.text !== 'string' ||
          !payload.text.trim()
        ) {
          throw new Error(t('features.story.failed'));
        }
        setPending({ id: draft.id, text: payload.text });
      } else if (pending) {
        await aiAgentsService.review(seriesId, pending.id, decision);
        if (decision === 'accept') {
          setText(pending.text);
          setAccepted(pending.id);
        }
        setPending(null);
      }
    } catch (e) {
      setAiError(
        (isAxiosError(e) && e.response?.data?.error) ||
          (e instanceof Error && e.message) ||
          t('features.story.failed'),
      );
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      <Modal
        isOpen
        dismissible={!locked}
        onClose={onClose}
        title={t('features.story.summary.title')}
        description={t('features.story.chapter', { number: chapter.chapterNumber })}
        closeLabel={t('common.actions.close')}
        headerActions={
          <Button
            size='icon'
            variant='ghost'
            aria-label={t('features.story.activity.openFor', {
              title: t('features.story.summary.title'),
            })}
            onClick={() => setActivityOpen(true)}
          >
            <History size={16} />
          </Button>
        }
        footer={
          <>
            <Button variant='secondary' disabled={locked} onClick={onClose}>
              {t('common.actions.cancel')}
            </Button>
            <Button variant='primary'
              disabled={locked || !!pending || !text.trim() || text.length > 2000}
              onClick={() =>
                save(() =>
                  storyService.saveChapterSummary(seriesId, chapter.id, {
                    text: text.trim(),
                    ...(accepted
                      ? { source: 'AiAccepted', suggestionId: accepted }
                      : { source: 'Manual' }),
                    ...(chapter.summary && { rowVersion: chapter.summary.rowVersion }),
                  }),
                )
              }
            >
              {t('common.actions.save')}
            </Button>
          </>
        }
      >
        <div className='space-y-3'>
          {(aiError || error) && <Alert tone='danger'>{aiError || error}</Alert>}
          <Field
            label={t('features.story.summary.title')}
            hint={t('features.story.summary.counter', { count: text.length })}
          >
            <Textarea
              maxLength={2000}
              value={text}
              disabled={locked}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          {pending ? (
            <div className='space-y-2'>
              <p className='whitespace-pre-wrap text-sm'>{pending.text}</p>
              <div className='flex gap-2'>
                <Button disabled={locked} onClick={() => void act('accept')}>
                  {t('features.story.summary.accept')}
                </Button>
                <Button variant='secondary' disabled={locked} onClick={() => void act('reject')}>
                  {t('features.story.summary.reject')}
                </Button>
              </div>
            </div>
          ) : (
            <Button variant='ai' disabled={locked} onClick={() => void act()}>
              {t('features.story.summary.draft')}
            </Button>
          )}
        </div>
      </Modal>
      {activityOpen && (
        <StoryActivity
          seriesId={seriesId}
          workspaceId={workspaceId}
          role={role}
          target={{
            targetType: 'Summary',
            targetId: chapter.id,
            title: t('features.story.summary.title'),
            rowVersion: chapter.summary?.rowVersion ?? 0,
          }}
          onClose={() => setActivityOpen(false)}
          onReverted={onReverted}
        />
      )}
    </>
  );
}
