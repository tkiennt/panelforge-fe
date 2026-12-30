import React, { useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react';
import { useWorkspaceMembers } from '@/hooks/queries/useWorkspaces';
import { LOCALE_MAP } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';
import { aiImageDraftsService } from '@/services/aiImageDrafts.service';
import type { BibleRevisionEventDto } from '@/services/bible.service';
import { Alert, Button, Spinner } from '@/shared/ui';
import type { BibleEntity } from '@/types';
import {
  bibleDraftsKey,
  findMatchingBibleAiDraft,
  formatAiOriginTimestamp,
  parseReferenceEntryIds,
  resolveConceptImageSha256,
} from './bibleAiOrigin';

export interface BibleConceptAiOriginProps {
  seriesId?: string | null;
  entryId?: string | null;
  revisionId?: string | null;
  conceptEvent?: Pick<BibleRevisionEventDto, 'assetSha256' | 'imageUrl'> | null;
  fallbackImageUrl?: string | null;
  isPreviewingLocalFile?: boolean;
  workspaceId?: string | null;
  entries?: Pick<BibleEntity, 'id' | 'name'>[];
}

const OriginRow: React.FC<{
  label: string;
  children: React.ReactNode;
  testId?: string;
}> = ({ label, children, testId }) => (
  <div className='grid min-w-0 grid-cols-[7.5rem_minmax(0,1fr)] gap-2' data-testid={testId}>
    <dt className='text-studio-ink-subtle'>{label}</dt>
    <dd className='min-w-0 break-words text-studio-ink'>{children}</dd>
  </div>
);

const PromptBlock: React.FC<{
  label: string;
  value?: string | null;
  testId?: string;
}> = ({ label, value, testId }) => {
  const text = value?.trim() || '—';
  return (
    <div className='min-w-0 space-y-0.5' data-testid={testId}>
      <dt className='text-studio-ink-subtle'>{label}</dt>
      <dd className='min-w-0 whitespace-pre-wrap break-words text-studio-ink [overflow-wrap:anywhere]'>
        {text}
      </dd>
    </div>
  );
};

interface BibleConceptAiOriginContentProps extends BibleConceptAiOriginProps {
  seriesId: string;
  entryId: string;
  revisionId: string;
}

const BibleConceptAiOriginContent: React.FC<BibleConceptAiOriginContentProps> = ({
  seriesId,
  entryId,
  revisionId,
  conceptEvent,
  fallbackImageUrl,
  isPreviewingLocalFile = false,
  workspaceId,
  entries,
}) => {
  const { t, lang } = useTranslation();
  const headingId = useId();
  const detailsId = useId();
  const dateLocale = LOCALE_MAP[lang] ?? 'vi-VN';

  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const clearCopyTimer = useCallback(() => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, []);

  const draftsQuery = useQuery({
    queryKey: bibleDraftsKey(seriesId, entryId),
    queryFn: () => aiImageDraftsService.listBibleDrafts(seriesId, entryId),
    retry: false,
  });

  const { data: members = [] } = useWorkspaceMembers(workspaceId);

  const matchedDraft = findMatchingBibleAiDraft({
    drafts: draftsQuery.data,
    revisionId,
    conceptEvent,
    fallbackImageUrl,
    isPreviewingLocalFile,
  });

  useEffect(() => {
    setExpanded(false);
    setCopied(false);
    clearCopyTimer();
  }, [matchedDraft?.id, clearCopyTimer]);

  useEffect(() => () => clearCopyTimer(), [clearCopyTimer]);

  if (draftsQuery.isLoading) {
    return (
      <section
        data-testid='bible-ai-origin'
        aria-labelledby={headingId}
        className='min-w-0 space-y-2.5 px-4 py-4'
      >
        <h3 id={headingId} className='text-sm font-bold text-studio-ink'>
          {t('bible.detailModal.aiOrigin.title')}
        </h3>
        <div className='flex items-center gap-2 text-xs text-studio-ink-muted' role='status'>
          <Spinner size='xs' />
          <span>{t('bible.detailModal.aiOrigin.loading')}</span>
        </div>
      </section>
    );
  }

  if (draftsQuery.isError) {
    return (
      <section
        data-testid='bible-ai-origin'
        aria-labelledby={headingId}
        className='min-w-0 space-y-2.5 px-4 py-4'
      >
        <h3 id={headingId} className='text-sm font-bold text-studio-ink'>
          {t('bible.detailModal.aiOrigin.title')}
        </h3>
        <Alert tone='danger' className='rounded-none text-xs'>
          {t('bible.detailModal.aiOrigin.loadError')}
        </Alert>
        <div>
          <Button
            variant='secondary'
            size='sm'
            className='rounded-none'
            loading={draftsQuery.isFetching}
            onClick={() => void draftsQuery.refetch()}
            data-testid='bible-ai-origin-retry'
          >
            {t('bible.detailModal.aiOrigin.retryBtn')}
          </Button>
        </div>
      </section>
    );
  }

  if (!matchedDraft) return null;

  const resolveUserName = (userId?: string | null) => {
    const normalized = userId?.trim().toLowerCase();
    if (!normalized) return t('bible.detailModal.aiOrigin.unknownUser');
    const name = members
      .find((m) => m.userId?.trim().toLowerCase() === normalized)
      ?.fullName?.trim();
    return name || t('bible.detailModal.aiOrigin.unknownUser');
  };

  const provider = matchedDraft.provider?.trim() || '';
  const model = matchedDraft.model?.trim() || '';
  const providerModelText =
    provider && model
      ? `${provider} / ${model}`
      : provider || model || t('bible.detailModal.aiOrigin.unknownProvider');

  const parentDraftId = matchedDraft.parentDraftId?.trim() || '';
  const referenceIds = parseReferenceEntryIds(matchedDraft.referenceEntryIdsJson);
  const sha = matchedDraft.sha256?.trim() || '';

  const handleCopySha = async () => {
    if (!sha || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(sha);
      setCopied(true);
      clearCopyTimer();
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      // Bỏ qua khi clipboard không khả dụng hoặc bị từ chối quyền.
    }
  };

  return (
    <section
      data-testid='bible-ai-origin'
      aria-labelledby={headingId}
      className='min-w-0 space-y-2.5 px-4 py-4'
    >
      <h3 id={headingId} className='text-sm font-bold text-studio-ink'>
        {t('bible.detailModal.aiOrigin.title')}
      </h3>

      <dl className='space-y-1.5 text-xs' data-testid='bible-ai-origin-summary'>
        <OriginRow label={t('bible.detailModal.aiOrigin.providerModelLabel')}>
          {providerModelText}
        </OriginRow>
        <OriginRow label={t('bible.detailModal.aiOrigin.requestedByLabel')}>
          {resolveUserName(matchedDraft.requestedByUserId)}
        </OriginRow>
        <OriginRow label={t('bible.detailModal.aiOrigin.usedByLabel')}>
          {resolveUserName(matchedDraft.decidedByUserId)}
        </OriginRow>
        <OriginRow label={t('bible.detailModal.aiOrigin.requestedAtLabel')}>
          {formatAiOriginTimestamp(matchedDraft.createdAt, dateLocale) ?? '—'}
        </OriginRow>
        <OriginRow label={t('bible.detailModal.aiOrigin.completedAtLabel')}>
          {formatAiOriginTimestamp(matchedDraft.completedAt, dateLocale) ?? '—'}
        </OriginRow>
        <OriginRow label={t('bible.detailModal.aiOrigin.usedAtLabel')}>
          {formatAiOriginTimestamp(matchedDraft.decidedAt, dateLocale) ?? '—'}
        </OriginRow>
      </dl>

      <Button
        variant='ghost'
        size='sm'
        className='min-h-8 rounded-none px-0 text-xs text-studio-ink-muted hover:bg-transparent hover:text-studio-ink'
        aria-expanded={expanded}
        aria-controls={detailsId}
        trailingIcon={
          expanded ? (
            <ChevronUp className='size-3.5' aria-hidden='true' />
          ) : (
            <ChevronDown className='size-3.5' aria-hidden='true' />
          )
        }
        onClick={() => setExpanded((prev) => !prev)}
        data-testid='bible-ai-origin-toggle'
      >
        {expanded
          ? t('bible.detailModal.aiOrigin.hideDetailsBtn')
          : t('bible.detailModal.aiOrigin.viewDetailsBtn')}
      </Button>

      {expanded && (
        <div
          id={detailsId}
          data-testid='bible-ai-origin-details'
          className='min-w-0 space-y-2.5 border-t border-studio-line-soft pt-2.5'
        >
          <dl className='min-w-0 space-y-2 text-xs'>
            <PromptBlock
              label={t('bible.detailModal.aiOrigin.editablePromptLabel')}
              value={matchedDraft.editablePrompt}
              testId='bible-ai-origin-editable-prompt'
            />
            <PromptBlock
              label={t('bible.detailModal.aiOrigin.lockedConstraintsLabel')}
              value={matchedDraft.lockedConstraints}
              testId='bible-ai-origin-locked-constraints'
            />
            <PromptBlock
              label={t('bible.detailModal.aiOrigin.promptTemplateLabel')}
              value={matchedDraft.promptTemplate}
              testId='bible-ai-origin-prompt-template'
            />
            <PromptBlock
              label={t('bible.detailModal.aiOrigin.instructionLabel')}
              value={matchedDraft.instruction}
              testId='bible-ai-origin-instruction'
            />
            <OriginRow
              label={t('bible.detailModal.aiOrigin.draftIdLabel')}
              testId='bible-ai-origin-draft-id'
            >
              <span className='font-mono break-all'>{matchedDraft.id}</span>
            </OriginRow>
            {parentDraftId && (
              <OriginRow
                label={t('bible.detailModal.aiOrigin.parentDraftLabel')}
                testId='bible-ai-origin-parent-draft'
              >
                <span className='font-mono break-all'>{parentDraftId}</span>
              </OriginRow>
            )}
            {referenceIds.length > 0 && (
              <OriginRow
                label={t('bible.detailModal.aiOrigin.referenceEntriesLabel')}
                testId='bible-ai-origin-references'
              >
                <ul className='flex flex-wrap gap-1'>
                  {referenceIds.map((refId) => {
                    const label = entries?.find((e) => e.id === refId)?.name?.trim() || refId;
                    return (
                      <li
                        key={refId}
                        className='min-w-0 break-all border border-studio-line-soft bg-studio-hover px-1.5 py-0.5 text-xs text-studio-ink'
                      >
                        {label}
                      </li>
                    );
                  })}
                </ul>
              </OriginRow>
            )}
            {sha && (
              <OriginRow label={t('bible.detailModal.aiOrigin.sha256Label')}>
                <div className='flex flex-col gap-1.5'>
                  <span className='font-mono break-all' data-testid='bible-ai-origin-sha'>
                    {sha}
                  </span>
                  <div className='flex items-center gap-2'>
                    <Button
                      variant='secondary'
                      size='sm'
                      className='rounded-none'
                      leadingIcon={
                        copied ? (
                          <Check className='size-3.5' aria-hidden='true' />
                        ) : (
                          <Copy className='size-3.5' aria-hidden='true' />
                        )
                      }
                      aria-label={
                        copied
                          ? t('bible.detailModal.aiOrigin.copiedBtn')
                          : t('bible.detailModal.aiOrigin.copyShaAria')
                      }
                      onClick={() => void handleCopySha()}
                      data-testid='bible-ai-origin-copy-sha'
                    >
                      {copied
                        ? t('bible.detailModal.aiOrigin.copiedBtn')
                        : t('bible.detailModal.aiOrigin.copyShaBtn')}
                    </Button>
                    <span className='sr-only' aria-live='polite'>
                      {copied ? t('bible.detailModal.aiOrigin.copiedBtn') : ''}
                    </span>
                  </div>
                </div>
              </OriginRow>
            )}
          </dl>
        </div>
      )}
    </section>
  );
};

/**
 * Hiển thị nguồn gốc ảnh AI cho ảnh concept đang xem trong chi tiết Series Bible.
 * Tự ẩn khi thiếu ngữ cảnh QueryClient, đang xem ảnh tạm chưa nộp, không có SHA-256,
 * hoặc ảnh hiện tại không khớp với nháp AI đã dùng.
 */
export const BibleConceptAiOrigin: React.FC<BibleConceptAiOriginProps> = (props) => {
  const queryClient = useContext(QueryClientContext);
  const currentSha = resolveConceptImageSha256(props.conceptEvent, props.fallbackImageUrl);

  if (
    !queryClient ||
    !props.seriesId ||
    !props.entryId ||
    !props.revisionId ||
    props.isPreviewingLocalFile ||
    !currentSha
  ) {
    return null;
  }

  return (
    <BibleConceptAiOriginContent
      {...props}
      seriesId={props.seriesId}
      entryId={props.entryId}
      revisionId={props.revisionId}
    />
  );
};
