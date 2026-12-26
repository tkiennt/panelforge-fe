import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { ElementSnapshotDto } from '@/services/element.service';
import { aiAgentsService, type AiSuggestionDto } from '@/services/aiAgents.service';
import { SuggestionCard } from '@/shared/features/ai-agents/SuggestionCard';
import { useTranslation } from '@/lib/i18n';
import { Spinner } from '@/shared/ui';

export interface LetteringAiShortenProps {
  element: ElementSnapshotDto;
  seriesId: string;
  pageId: string;
  onReloadPage?: () => Promise<void> | void;
  /** Số ký tự tối đa gợi ý ban đầu theo độ dài câu; mặc định "dài − 5". */
  defaultMaxChars?: (textLength: number) => number;
}

const legacyDefaultMax = (len: number) => (len > 5 ? len - 5 : 40);

/**
 * Rút gọn thoại bằng AI (`letterer.shorten`): kết quả là AiSuggestion chờ người duyệt
 * (chấp nhận / từ chối qua `aiAgentsService.review`), BE giữ ghi nhận provenance.
 */
export const LetteringAiShorten: React.FC<LetteringAiShortenProps> = ({
  element,
  seriesId,
  pageId,
  onReloadPage,
  defaultMaxChars = legacyDefaultMax,
}) => {
  const { t } = useTranslation('artist');
  const currentBubbleText = (element.renderedText || element.content || '').trim();
  const initialMax = () =>
    String(Math.max(10, Math.min(500, defaultMaxChars(currentBubbleText.length))));

  const [maxCharsDraft, setMaxCharsDraft] = useState(initialMax);
  const [runningAi, setRunningAi] = useState(false);
  const [decidingAi, setDecidingAi] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<AiSuggestionDto | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const prevElementIdRef = useRef(element.elementId);
  useEffect(() => {
    if (prevElementIdRef.current === element.elementId) return;
    prevElementIdRef.current = element.elementId;
    setMaxCharsDraft(initialMax());
    setAiSuggestion(null);
    setAiError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [element.elementId, currentBubbleText.length]);

  const parsedMaxChars = Math.floor(Number(maxCharsDraft));
  const validMaxChars =
    Number.isFinite(parsedMaxChars) && parsedMaxChars >= 1 && parsedMaxChars <= 500;

  const handleRunShorten = async () => {
    if (!validMaxChars) return;
    setRunningAi(true);
    setAiError(null);
    try {
      const sug = await aiAgentsService.runCopilot(seriesId, {
        task: 'letterer.shorten',
        pageId,
        elementId: element.elementId,
        maxChars: parsedMaxChars,
        revisionOfSuggestionId:
          aiSuggestion?.status === 'ChangesRequested' ? aiSuggestion.id : undefined,
      });
      setAiSuggestion(sug);
    } catch (err: any) {
      setAiError(err?.message || t('letteringProperty.aiCopilotError'));
    } finally {
      setRunningAi(false);
    }
  };

  const handleDecideAi = async (
    decision: 'accept' | 'reject' | 'request-changes',
    reason?: string,
  ) => {
    if (!aiSuggestion) return;
    setDecidingAi(true);
    setAiError(null);
    try {
      const res = await aiAgentsService.review(
        seriesId,
        aiSuggestion.id,
        decision,
        reason ? { reason } : {},
      );
      if (decision === 'accept') {
        setAiSuggestion(null);
        await onReloadPage?.();
      } else {
        setAiSuggestion({
          ...aiSuggestion,
          status: res.status,
          canDecide: false,
          canAccept: false,
        });
      }
    } catch (err: any) {
      setAiError(err?.message || t('letteringProperty.aiDecisionError'));
      if (err?.status === 409) {
        await onReloadPage?.();
      }
    } finally {
      setDecidingAi(false);
    }
  };

  return (
    <section
      data-testid='lettering-ai-shorten-section'
      className='space-y-2.5 rounded-none border-t border-studio-line-soft py-3'
    >
      <h4 className='text-xs font-semibold text-studio-ink flex items-center gap-1.5'>
        <Sparkles className='w-3.5 h-3.5 text-studio-ink' aria-hidden='true' />{' '}
        {t('letteringProperty.aiShortenTitle')}
      </h4>
      <div className='flex items-end gap-2'>
        <div className='flex-1'>
          <label
            htmlFor={`shorten-max-chars-${element.elementId}`}
            className='block text-xs font-semibold text-studio-ink-muted mb-1'
          >
            {t('letteringProperty.maxCharsLabel')}
          </label>
          <input
            id={`shorten-max-chars-${element.elementId}`}
            data-testid='lettering-shorten-max-chars'
            type='number'
            min={1}
            max={500}
            value={maxCharsDraft}
            onChange={(e) => setMaxCharsDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                e.preventDefault();
                void handleRunShorten();
              }
            }}
            className='w-full h-8 max-sm:min-h-10 px-2.5 rounded-none border border-studio-line-soft bg-studio-paper-pure text-xs font-semibold text-studio-ink focus:outline-none focus:border-studio-accent'
          />
        </div>
        <button
          type='button'
          data-testid='lettering-ai-shorten-btn'
          onClick={() => void handleRunShorten()}
          disabled={runningAi || decidingAi || !validMaxChars || !currentBubbleText}
          className='h-8 max-sm:min-h-10 px-3 inline-flex items-center gap-1.5 rounded-none border border-studio-line-control hover:bg-studio-hover text-studio-ink text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0'
        >
          {runningAi ? (
            <Spinner size='sm' tone='current' />
          ) : (
            <Sparkles className='w-3.5 h-3.5' aria-hidden='true' />
          )}
          {t('letteringProperty.shortenBtn')}
        </button>
      </div>

      {aiError && (
        <div
          role='alert'
          className='rounded-none border-l-2 border-studio-line-control px-2.5 py-1.5 text-xs text-studio-danger'
        >
          {aiError}
        </div>
      )}

      {aiSuggestion && (
        <SuggestionCard
          suggestion={aiSuggestion}
          seriesId={seriesId}
          busy={decidingAi}
          onDecide={(decision, reason) => void handleDecideAi(decision, reason)}
        />
      )}
    </section>
  );
};
