import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useWorkspaceMembers } from '@/hooks/queries/useWorkspaces';
import { useTranslation } from '@/lib/i18n';
import { aiImageDraftsService } from '@/services/aiImageDrafts.service';
import { assignmentService } from '@/services/assignment.service';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { Spinner } from '@/shared/ui';
import type { AssetReferenceDto, PanelDto, VisualDeviationDto } from '@/types/pipeline';
import { VisionFindingItem } from './ArtistVisualConsistencyPanel';

export interface ArtworkVersionOriginProps {
  version: AssetReferenceDto;
  workspaceId?: string | null;
  /** Ô lưới của trang ở công đoạn này; thiếu thì không có lần nộp để tra. */
  taskId?: string | null;
  /** Cảnh báo Vision đã chấm trên đúng phiên bản này. */
  findings: VisualDeviationDto[];
  panels: Pick<PanelDto, 'id' | 'panelNumber' | 'readingOrder'>[];
  formatTime: (iso: string) => string;
  onPreviewArtwork?: (preview: { imageUrl: string; title: string }) => void;
}

/**
 * Nguồn được ghi nhận của file. Không có dấu AI chỉ nghĩa là "file tải lên", không chứng minh vẽ tay.
 */
const sourceKey = (version: AssetReferenceDto): string => {
  if (version.sourceAiImageDraftId || version.sourceAiSuggestionId) return 'sourceAi';
  if (version.aiMarkClearedAt) return 'sourceAiCleared';
  if (version.aiDownloadDeclined) return 'sourceAiDeclined';
  if (version.hasAiLineage || version.aiDownloadDraftIds?.length) return 'sourceAiBased';
  return 'sourceUpload';
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className='grid grid-cols-[5rem_minmax(0,1fr)] gap-2'>
    <dt className='text-studio-ink-subtle'>{label}</dt>
    <dd className='min-w-0 break-words text-studio-ink'>{children}</dd>
  </div>
);

/** Nguồn gốc của một phiên bản ảnh, chỉ dựng (và chỉ tải dữ liệu) khi người dùng mở phiên bản đó. */
export const ArtworkVersionOrigin: React.FC<ArtworkVersionOriginProps> = ({
  version,
  workspaceId,
  taskId,
  findings,
  panels,
  formatTime,
  onPreviewArtwork,
}) => {
  const { t, lang } = useTranslation('artist');
  const { t: tc } = useTranslation('collaboration');
  const { chapterId, pageId, pipelineStageId, sourceAiImageDraftId } = version;

  const { data: members = [] } = useWorkspaceMembers(workspaceId);
  const submissions = useQuery({
    queryKey: ['stage-task-submissions', chapterId, taskId],
    queryFn: () => assignmentService.getStageTaskSubmissions(chapterId, taskId!),
    enabled: Boolean(taskId),
    // Lần nộp đổi theo thao tác nộp/duyệt nên mở lại là đọc mới.
    staleTime: 0,
    retry: false,
  });
  const drafts = useQuery({
    queryKey: ['page-ai-image-drafts', chapterId, pageId, pipelineStageId],
    queryFn: () =>
      aiImageDraftsService.listPageDrafts(chapterId, pageId, { stageId: pipelineStageId }),
    enabled: Boolean(sourceAiImageDraftId),
    retry: false,
  });

  const nameOf = (userId?: string | null) =>
    userId ? members.find((m) => m.userId === userId)?.fullName : undefined;
  const uploader = nameOf(version.uploadedByUserId);
  const draft = drafts.data?.find((d) => d.id === sourceAiImageDraftId);
  const attempts = (submissions.data ?? []).filter((s) =>
    s.artworkReferenceIds?.includes(version.id),
  );
  const panelNumberOf = (finding: VisualDeviationDto) => {
    const panel = panels.find((p) => p.id === finding.panelId);
    return panel?.panelNumber ?? panel?.readingOrder ?? finding.panelNumber ?? null;
  };

  return (
    <>
      <dl className='space-y-1.5 text-xs'>
        {uploader && <Row label={t('artworkVersions.origin.uploader')}>{uploader}</Row>}
        <Row label={t('artworkVersions.origin.source')}>
          {t(`artworkVersions.origin.${sourceKey(version)}`)}
          {draft?.model && <span className='text-studio-ink-subtle'> · {draft.model}</span>}
        </Row>
        {draft?.inputStageName && (
          <Row label={t('artworkVersions.origin.basedOn')}>
            {workStageLabel(draft.inputStageName, lang)}
            {draft.inputVersionNumber != null && ` v${draft.inputVersionNumber}`}
          </Row>
        )}
        {version.fileName && sourceKey(version) !== 'sourceAi' && (
          <Row label={t('artworkVersions.origin.file')}>
            <span className='break-all'>{version.fileName}</span>
          </Row>
        )}
        {attempts.map((s) => {
          const decider = nameOf(s.decidedByUserId);
          return (
            <Row
              key={s.id}
              label={t('artworkVersions.origin.attempt', { number: s.attemptNumber })}
            >
              <span className='font-semibold'>
                {tc(`submissionHistory.status.${s.status}`, String(s.status))}
              </span>
              <span className='text-studio-ink-subtle'>
                {' · '}
                {formatTime(s.decidedAt || s.submittedAt)}
                {decider && ` · ${decider}`}
              </span>
              {s.decisionComment && <p className='text-studio-ink-muted'>{s.decisionComment}</p>}
            </Row>
          );
        })}
      </dl>
      {submissions.isLoading && <Spinner size='xs' label={t('common.loading')} />}
      {submissions.isError && (
        <p role='alert' className='text-xs text-studio-danger'>
          {t('artworkVersions.origin.attemptsError')}
        </p>
      )}
      {findings.length > 0 && (
        <section aria-label={t('visualConsistency.panelTitle')}>
          <h4 className='pb-1 text-xs text-studio-ink-subtle'>
            {t('visualConsistency.badgeLabel')} ({findings.length})
          </h4>
          <ul>
            {findings.map((finding) => (
              <VisionFindingItem
                key={finding.findingId}
                finding={finding}
                panelNumber={version.panelId ? null : panelNumberOf(finding)}
                replaced
                onPreviewArtwork={onPreviewArtwork}
              />
            ))}
          </ul>
        </section>
      )}
    </>
  );
};
