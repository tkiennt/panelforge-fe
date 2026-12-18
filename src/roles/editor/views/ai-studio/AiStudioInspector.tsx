import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, GitCompare, ScanEye, Sparkles, Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatDateTime } from '@/lib/format';
import { Badge, Button, Field, Textarea } from '@/shared/ui';
import type { AiImageDraftDto } from '@/services/aiImageDrafts.service';
import type { ScriptVersionRow } from '@/services/chapter.service';
import type { ImageConsistencyResultDto } from '@/types/pipeline';
import { PanelModelSheetBlock } from '@/shared/features/series-bible/PanelModelSheetBlock';

export interface AiStudioInspectorProps {
  panelId: string;
  panelNumber: number;
  direction?: string | null;
  scriptRows: ScriptVersionRow[];
  selectedDraft: AiImageDraftDto | null;
  preview: AiImageDraftDto | null;
  previewLoading: boolean;
  busy: 'generate' | 'use' | 'discard' | 'preview' | null;
  /** Panel còn nháp đang chạy: chặn bấm sinh thêm. */
  generating: boolean;
  /** Chương đã nộp cho Producer: khoá sinh / chốt / bỏ ảnh tới khi Editor bấm "Chỉnh sửa" (Plan 19 §6). */
  locked?: boolean;
  onPreview: (instruction: string) => void;
  /** `fromParent`: sinh lại từ ảnh đang xem, gửi ảnh đó làm tham chiếu bố cục (Plan 19 §6.8). */
  onGenerate: (input: {
    instruction: string;
    editedPrompt: string | null;
    fromParent: boolean;
  }) => void;
  onUse: () => void;
  onDiscard: () => void;
  /** Kết quả Vision so ảnh đang xem với Model Sheet: chỉ tham khảo, không chặn "Chọn làm ảnh chính". */
  consistency?: ImageConsistencyResultDto | null;
  checkingConsistency?: boolean;
  onCheckConsistency?: () => void;
  onCompare?: () => void;
}

/** Cột phải AI Studio: kịch bản panel, prompt (phần sửa được + ràng buộc khoá), nút sinh/chốt/bỏ và nguồn gốc ảnh. */
export const AiStudioInspector: React.FC<AiStudioInspectorProps> = ({
  panelId,
  panelNumber,
  direction,
  scriptRows,
  selectedDraft,
  preview,
  previewLoading,
  busy,
  generating,
  locked = false,
  onPreview,
  onGenerate,
  onUse,
  onDiscard,
  consistency,
  checkingConsistency = false,
  onCheckConsistency,
  onCompare,
}) => {
  const { t } = useTranslation();
  const [instruction, setInstruction] = useState('');
  const [editedPrompt, setEditedPrompt] = useState<string | null>(null);
  const [fromParent, setFromParent] = useState(false);

  // Prompt xem trước mới (đổi panel / bấm xem lại) thay bản đang sửa.
  useEffect(() => {
    setEditedPrompt(null);
  }, [preview?.prompt]);

  const promptText = editedPrompt ?? preview?.editablePrompt ?? '';
  const promptEdited = editedPrompt !== null && editedPrompt !== preview?.editablePrompt;
  const canDecide = selectedDraft?.status === 'Ready';
  const hasImage = selectedDraft?.status === 'Ready' || selectedDraft?.status === 'Used';
  const generateFromParent = fromParent && hasImage;
  const checked = consistency?.characters?.length
    ? consistency.characters
    : consistency
      ? [consistency]
      : [];

  return (
    <div className='flex flex-col gap-4'>
      <section aria-labelledby='ai-studio-script-heading' className='flex flex-col gap-2'>
        <h3
          id='ai-studio-script-heading'
          className='text-xs font-semibold uppercase tracking-wide text-studio-ink-muted'
        >
          {t('features.aiStudio.inspector.script')}
        </h3>
        {direction && (
          <p className='rounded-lg bg-studio-paper px-2.5 py-2 text-xs text-studio-ink'>
            <span className='font-semibold'>{t('features.aiStudio.inspector.direction')}: </span>
            {direction}
          </p>
        )}
        {scriptRows.length === 0 ? (
          <p className='text-xs text-studio-ink-muted'>
            {t('features.aiStudio.inspector.noScript')}
          </p>
        ) : (
          <ul className='flex flex-col gap-1' data-testid='ai-studio-script-rows'>
            {scriptRows.map((row) => (
              <li key={row.key} className='text-xs text-studio-ink'>
                <span className='font-semibold text-studio-ink-muted'>
                  {row.label ? `${row.label} · ` : ''}
                  {row.type}
                </span>{' '}
                {row.text}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby='ai-studio-bible-heading' className='flex flex-col gap-2'>
        <h3
          id='ai-studio-bible-heading'
          className='text-xs font-semibold uppercase tracking-wide text-studio-ink-muted'
        >
          {t('features.aiStudio.inspector.bible')}
        </h3>
        <PanelModelSheetBlock panelId={panelId} panelNumber={panelNumber} />
      </section>

      <section aria-labelledby='ai-studio-prompt-heading' className='flex flex-col gap-2'>
        <div className='flex items-center justify-between gap-2'>
          <h3
            id='ai-studio-prompt-heading'
            className='text-xs font-semibold uppercase tracking-wide text-studio-ink-muted'
          >
            {t('features.aiStudio.inspector.prompt')}
          </h3>
          <Button
            size='sm'
            variant='ghost'
            leadingIcon={<Eye className='h-3.5 w-3.5' aria-hidden='true' />}
            loading={busy === 'preview' || previewLoading}
            onClick={() => onPreview(instruction)}
            data-testid='ai-studio-preview-btn'
          >
            {t('features.aiStudio.inspector.previewPrompt')}
          </Button>
        </div>
        <Field
          label={t('features.aiStudio.inspector.instruction')}
          hint={t('features.aiStudio.inspector.instructionHint')}
        >
          <Textarea
            rows={2}
            value={instruction}
            maxLength={1000}
            onChange={(e) => setInstruction(e.target.value)}
            data-testid='ai-studio-instruction'
          />
        </Field>
        {preview && (
          <>
            <Field label={t('features.aiStudio.inspector.editablePrompt')}>
              <Textarea
                rows={6}
                value={promptText}
                onChange={(e) => setEditedPrompt(e.target.value)}
                data-testid='ai-studio-edited-prompt'
              />
            </Field>
            {preview.lockedConstraints && (
              <div className='rounded-lg border border-studio-line-soft bg-studio-paper px-2.5 py-2'>
                <p className='text-xs font-semibold text-studio-ink-muted'>
                  {t('features.aiStudio.inspector.lockedConstraints')}
                </p>
                <p className='whitespace-pre-wrap text-xs text-studio-ink-subtle'>
                  {preview.lockedConstraints}
                </p>
              </div>
            )}
          </>
        )}
        {hasImage && (
          <label
            className='flex cursor-pointer items-start gap-2 text-xs text-studio-ink'
            title={t('features.aiStudio.inspector.fromParentHint')}
          >
            <input
              type='checkbox'
              checked={fromParent}
              onChange={(e) => setFromParent(e.target.checked)}
              data-testid='ai-studio-from-parent'
              className='mt-0.5 h-3.5 w-3.5 rounded border-studio-line text-violet-600'
            />
            <span>
              {t('features.aiStudio.inspector.fromParent')}
              <span className='block text-studio-ink-muted'>
                {t('features.aiStudio.inspector.fromParentHint')}
              </span>
            </span>
          </label>
        )}
        <Button
          variant='ai'
          leadingIcon={<Sparkles className='h-4 w-4' aria-hidden='true' />}
          loading={busy === 'generate'}
          disabled={locked || busy !== null || generating}
          onClick={() =>
            onGenerate({
              instruction,
              editedPrompt: promptEdited ? promptText : null,
              fromParent: generateFromParent,
            })
          }
          data-testid='ai-studio-generate-btn'
        >
          {generating
            ? t('features.aiStudio.inspector.generating')
            : t('features.aiStudio.inspector.generate')}
        </Button>
      </section>

      <section aria-labelledby='ai-studio-decide-heading' className='flex flex-col gap-2'>
        <div className='flex items-center justify-between gap-2'>
          <h3
            id='ai-studio-decide-heading'
            className='text-xs font-semibold uppercase tracking-wide text-studio-ink-muted'
          >
            {t('features.aiStudio.inspector.decide')}
          </h3>
          {onCompare && (
            <Button
              size='sm'
              variant='ghost'
              leadingIcon={<GitCompare className='h-3.5 w-3.5' aria-hidden='true' />}
              onClick={onCompare}
              data-testid='ai-studio-compare-btn'
            >
              {t('features.aiStudio.inspector.compare')}
            </Button>
          )}
        </div>
        {!selectedDraft ? (
          <p className='text-xs text-studio-ink-muted'>
            {t('features.aiStudio.inspector.pickDraft')}
          </p>
        ) : (
          <>
            <div className='flex flex-wrap items-center gap-1.5'>
              <Badge
                tone={
                  selectedDraft.status === 'Used'
                    ? 'success'
                    : selectedDraft.status === 'Failed'
                      ? 'danger'
                      : 'ai'
                }
                size='sm'
              >
                {t(`features.aiStudio.draftStatus.${selectedDraft.status}`)}
              </Badge>
              {selectedDraft.contentChanged && (
                <Badge tone='warning' size='sm'>
                  {t('features.aiStudio.inspector.outdated')}
                </Badge>
              )}
            </div>
            {selectedDraft.status === 'Failed' && selectedDraft.errorMessage && (
              <p className='text-xs text-rose-700'>{selectedDraft.errorMessage}</p>
            )}
            {hasImage && onCheckConsistency && (
              <div className='flex flex-col gap-1.5' data-testid='ai-studio-consistency'>
                <Button
                  size='sm'
                  variant='secondary'
                  leadingIcon={<ScanEye className='h-3.5 w-3.5' aria-hidden='true' />}
                  loading={checkingConsistency}
                  disabled={checkingConsistency}
                  onClick={onCheckConsistency}
                  data-testid='ai-studio-consistency-btn'
                >
                  {t('features.aiStudio.inspector.checkConsistency')}
                </Button>
                {consistency &&
                  (consistency.skipped ? (
                    <p className='text-xs text-studio-ink-muted'>
                      {t('features.aiStudio.inspector.consistencySkipped')}
                    </p>
                  ) : (
                    <>
                      <ul
                        className='flex flex-col gap-1.5'
                        data-testid='ai-studio-consistency-result'
                      >
                        {checked.map((r, i) => (
                          <li
                            key={r.characterId ?? i}
                            className='rounded-lg border border-studio-line-soft bg-studio-paper px-2.5 py-2 text-xs'
                          >
                            <div className='flex flex-wrap items-center gap-1.5'>
                              {r.characterName && (
                                <span className='font-semibold text-studio-ink'>
                                  {r.characterName}
                                </span>
                              )}
                              <Badge tone={r.passed ? 'success' : 'warning'} size='sm'>
                                {r.passed
                                  ? t('features.aiStudio.inspector.consistencyPassed')
                                  : t('features.aiStudio.inspector.consistencyWarning')}
                              </Badge>
                              <span className='text-studio-ink-muted'>
                                {t('features.aiStudio.inspector.consistencyScore', {
                                  score: r.score.toFixed(2),
                                  threshold: r.threshold.toFixed(2),
                                })}
                              </span>
                            </div>
                            {r.summaryReason && (
                              <p className='mt-1 text-studio-ink'>{r.summaryReason}</p>
                            )}
                            {r.deviations.length > 0 && (
                              <ul className='mt-1 list-disc pl-4 text-studio-ink-subtle'>
                                {r.deviations.map((d, j) => (
                                  <li key={j}>
                                    <span className='font-semibold'>{d.aspect}: </span>
                                    {d.description}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        ))}
                      </ul>
                      <p className='text-xs text-studio-ink-muted'>
                        {t('features.aiStudio.inspector.consistencyAdvisory')}
                      </p>
                    </>
                  ))}
              </div>
            )}
            {canDecide && (
              <div className='flex flex-wrap gap-2'>
                <Button
                  variant='success'
                  size='sm'
                  leadingIcon={<CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />}
                  loading={busy === 'use'}
                  disabled={locked || !canDecide || busy !== null}
                  onClick={onUse}
                  data-testid='ai-studio-use-btn'
                >
                  {t('features.aiStudio.inspector.use')}
                </Button>
                <Button
                  variant='danger'
                  size='sm'
                  leadingIcon={<Trash2 className='h-3.5 w-3.5' aria-hidden='true' />}
                  loading={busy === 'discard'}
                  disabled={locked || !canDecide || busy !== null}
                  onClick={onDiscard}
                  data-testid='ai-studio-discard-btn'
                >
                  {t('features.aiStudio.inspector.discard')}
                </Button>
              </div>
            )}
            <dl
              className='grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs'
              data-testid='ai-studio-provenance'
            >
              <dt className='text-studio-ink-muted'>{t('features.aiStudio.provenance.model')}</dt>
              <dd className='truncate text-studio-ink'>
                {selectedDraft.provider} · {selectedDraft.model}
              </dd>
              {selectedDraft.seed != null && (
                <>
                  <dt className='text-studio-ink-muted'>
                    {t('features.aiStudio.provenance.seed')}
                  </dt>
                  <dd className='text-studio-ink'>{selectedDraft.seed}</dd>
                </>
              )}
              <dt className='text-studio-ink-muted'>
                {t('features.aiStudio.provenance.createdAt')}
              </dt>
              <dd className='text-studio-ink'>{formatDateTime(selectedDraft.createdAt)}</dd>
              {selectedDraft.instruction && (
                <>
                  <dt className='text-studio-ink-muted'>
                    {t('features.aiStudio.provenance.instruction')}
                  </dt>
                  <dd className='text-studio-ink'>{selectedDraft.instruction}</dd>
                </>
              )}
            </dl>
          </>
        )}
      </section>
    </div>
  );
};
