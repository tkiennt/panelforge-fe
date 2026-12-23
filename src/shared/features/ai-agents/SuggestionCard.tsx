import React, { useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import {
  Check,
  Eye,
  EyeOff,
  FileText,
  GitCompare,
  Image as ImageIcon,
  LayoutTemplate,
  Lock,
  MessageSquareWarning,
  Scissors,
  BookOpen,
  Palette,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AiSuggestionDto,
  AiSuggestionKind,
  AiSuggestionStatus,
  ArtistPromptSet,
  BibleStubCitation,
  BibleStubSuggestion,
  BubbleShortenSuggestion,
  ImpactRippleSuggestion,
  LetteringSuggestionSet,
  ScriptDraft,
  StoryboardLayout,
  LineRewriteSuggestion,
  NextLineSuggestion,
  SeriesMetadataSuggestion,
  ThumbnailSuggestion,
} from '@/services/aiAgents.service';
import { ArtistPromptsView, LetteringDiffView } from './AgentOutputViews';
import { LayoutPreview } from './LayoutPreview';
import { KIND_META, type LineInfo } from './aiViewUtils';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';

const STATUS_STYLE: Record<AiSuggestionStatus, string> = {
  Pending: 'border-studio-warning-line bg-studio-warning-soft text-studio-warning',
  Accepted: 'border-studio-success/40 bg-studio-mint-soft text-studio-success',
  Rejected: 'border-studio-danger/40 bg-studio-danger-soft text-studio-danger',
  ChangesRequested: 'border-studio-info/30 bg-studio-info/10 text-studio-info',
};
const KIND_ICON: Record<AiSuggestionKind, React.ElementType> = {
  Script: FileText,
  Layout: LayoutTemplate,
  ImagePrompt: ImageIcon,
  Lettering: Scissors,
  LineRewrite: Sparkles,
  ScriptLineInsert: Sparkles,
  SeriesMetadata: BookOpen,
  Thumbnail: Palette,
  BibleStub: BookOpen,
  ChapterRecap: BookOpen,
  ImpactRipple: GitCompare,
};

function isBubbleShortenPayload(payload: unknown): payload is BubbleShortenSuggestion {
  return (
    !!payload &&
    typeof payload === 'object' &&
    ('originalText' in payload || 'suggestedText' in payload) &&
    !('suggestions' in payload)
  );
}

function getBibleCitations(bs?: BibleStubSuggestion | null): BibleStubCitation[] {
  return bs?.draft?.citations ?? bs?.citations ?? [];
}

function formatImpactDecision(decision?: string | null): string {
  if (!decision) return '';
  const norm = decision.trim().toLowerCase();
  if (norm === 'keep' || norm === 'giữ nguyên') return 'Giữ nguyên';
  if (norm === 'rework' || norm === 'làm lại') return 'Làm lại';
  return decision;
}

interface Props {
  suggestion: AiSuggestionDto;
  seriesId?: string;
  /** Trạng thái đề xuất cha (Script) — chỉ có nghĩa khi suggestion.parentSuggestionId có giá trị. */
  parentStatus?: AiSuggestionStatus;
  busy: boolean;
  nameById?: Record<string, string>;
  hasPanels?: boolean;
  /** lineId → thứ tự dòng, để khung xem trước Layout ghi đúng "Dòng n". */
  lines?: Record<string, LineInfo>;
  /** Số lượt tự sửa của AI run (AiRunDto.revisionRounds); undefined nếu không gắn run. */
  revisionRounds?: number | null;
  onDecide: (decision: 'accept' | 'reject' | 'request-changes', reason?: string) => void;
}

/** Số liệu tóm tắt của payload theo loại đề xuất. */
function detailOf(
  s: AiSuggestionDto,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  switch (s.kind) {
    case 'Script':
      return t('aiAgents.suggestionCard.detail.scriptLines', {
        count: (s.payload as ScriptDraft | undefined)?.lines?.length ?? 0,
      });
    case 'Layout': {
      const l = s.payload as StoryboardLayout | undefined;
      return t('aiAgents.suggestionCard.detail.layoutSummary', {
        pages: l?.pages?.length ?? 0,
        panels: l?.pages?.reduce((n, p) => n + p.panels.length, 0) ?? 0,
      });
    }
    case 'LineRewrite': {
      const lr = s.payload as LineRewriteSuggestion | undefined;
      if (lr?.task === 'letterer.shorten') {
        return lr.maxChars
          ? t('aiAgents.suggestionCard.detail.lineRewriteShortenMax', { maxChars: lr.maxChars })
          : t('aiAgents.suggestionCard.detail.lineRewriteShortenFrame');
      }
      return t('aiAgents.suggestionCard.detail.lineRewriteVoice');
    }
    case 'ScriptLineInsert': {
      const nl = s.payload as NextLineSuggestion | undefined;
      if (nl?.speaker) {
        return t('aiAgents.suggestionCard.detail.scriptLineInsertSpeaker', {
          kind: nl.kind,
          speaker: nl.speaker,
        });
      }
      return t('aiAgents.suggestionCard.detail.scriptLineInsertKind', {
        kind: nl?.kind ?? 'Action',
      });
    }
    case 'SeriesMetadata': {
      const sm = s.payload as SeriesMetadataSuggestion | undefined;
      return sm?.metadata?.genre
        ? t('aiAgents.suggestionCard.detail.seriesMetadataGenre', { genre: sm.metadata.genre })
        : t('aiAgents.suggestionCard.detail.seriesMetadataFallback');
    }
    case 'Thumbnail': {
      const tn = s.payload as ThumbnailSuggestion | undefined;
      return tn?.provider
        ? t('aiAgents.suggestionCard.detail.thumbnailModel', {
            model: tn.model,
            provider: tn.provider,
          })
        : t('aiAgents.suggestionCard.detail.thumbnailFallback');
    }
    case 'ImagePrompt':
      return t('aiAgents.suggestionCard.detail.imagePromptCount', {
        count: (s.payload as ArtistPromptSet | undefined)?.panels?.length ?? 0,
      });
    case 'BibleStub':
      return t('aiAgents.suggestionCard.detail.bibleStubCitations', {
        count: getBibleCitations(s.payload as BibleStubSuggestion | undefined).length,
      });
    case 'ImpactRipple': {
      const ir = s.payload as ImpactRippleSuggestion | undefined;
      const decisionNorm = ir?.decision?.trim().toLowerCase();
      const decisionLabel =
        decisionNorm === 'keep' || decisionNorm === 'giữ nguyên'
          ? t('aiAgents.suggestionCard.impactDecision.keep')
          : decisionNorm === 'rework' || decisionNorm === 'làm lại'
            ? t('aiAgents.suggestionCard.impactDecision.rework')
            : formatImpactDecision(ir?.decision);
      return t('aiAgents.suggestionCard.detail.impactRippleChanges', {
        decision: decisionLabel,
        count: ir?.changes?.length ?? 0,
      });
    }
    case 'Lettering': {
      if (isBubbleShortenPayload(s.payload)) {
        return s.payload.maxChars
          ? t('aiAgents.suggestionCard.detail.letteringBubbleMax', {
              maxChars: s.payload.maxChars,
            })
          : t('aiAgents.suggestionCard.detail.letteringBubbleDefault');
      }
      return t('aiAgents.suggestionCard.detail.letteringSuggestionsCount', {
        count: (s.payload as LetteringSuggestionSet | undefined)?.suggestions?.length ?? 0,
      });
    }
    default:
      return '';
  }
}

/**
 * Đề xuất của AI (Script / Layout / Prompt ảnh / Rút gọn thoại): chỉ người đúng vai trò mới được Accept / Reject / RequestChanges.
 * Quyền do Backend tính (canDecide); UI chỉ hiển thị, Backend vẫn kiểm lại khi nhận quyết định.
 */
export const SuggestionCard: React.FC<Props> = ({
  suggestion: s,
  seriesId,
  parentStatus,
  busy,
  nameById = {},
  hasPanels,
  lines = {},
  revisionRounds,
  onDecide,
}) => {
  const { t, lang } = useTranslation('features');
  const [form, setForm] = useState<'reject' | 'request-changes' | null>(null);
  const [reason, setReason] = useState('');
  const inlineOpenByDefault =
    s.kind === 'LineRewrite' ||
    s.kind === 'ScriptLineInsert' ||
    s.kind === 'BibleStub' ||
    s.kind === 'ImpactRipple' ||
    (s.kind === 'Lettering' && isBubbleShortenPayload(s.payload));
  const [showContent, setShowContent] = useState(inlineOpenByDefault);

  const baseMeta = KIND_META[s.kind];
  const meta =
    s.kind === 'Lettering' && isBubbleShortenPayload(s.payload)
      ? {
          ...baseMeta,
          applyNote: t('aiAgents.suggestionCard.bubbleShortenApplyNote'),
        }
      : baseMeta;
  const Icon = KIND_ICON[s.kind];
  const pending = s.status === 'Pending';
  // BE cũ không trả canDecide / canAccept → không ẩn nút (Backend vẫn là nơi chặn)
  const allowed = s.canDecide !== false;
  const canAccept = allowed && s.canAccept !== false;
  const needsParent = !!s.parentSuggestionId;
  const blockedByScript = needsParent && parentStatus !== 'Accepted';
  const acceptDisabledReason = !pending
    ? t('aiAgents.suggestionCard.disabledReason.alreadyDecided')
    : s.hasBlockingFindings
      ? t('aiAgents.suggestionCard.disabledReason.blockingFindings')
      : blockedByScript
        ? t('aiAgents.suggestionCard.disabledReason.needsParentScript')
        : hasPanels && s.kind === 'Layout'
          ? t('aiAgents.suggestionCard.disabledReason.hasPanels')
          : '';
  const canPreview =
    s.kind === 'ImagePrompt' ||
    s.kind === 'Lettering' ||
    s.kind === 'LineRewrite' ||
    s.kind === 'ScriptLineInsert' ||
    s.kind === 'SeriesMetadata' ||
    s.kind === 'Thumbnail' ||
    s.kind === 'Layout' ||
    s.kind === 'BibleStub' ||
    s.kind === 'ImpactRipple';

  const submit = () => {
    if (!form) return;
    if (form === 'request-changes' && !reason.trim()) return;
    onDecide(form, reason.trim() || undefined);
    setForm(null);
    setReason('');
  };

  const impactDecisionRaw = (s.payload as ImpactRippleSuggestion | undefined)?.decision;
  const impactNorm = impactDecisionRaw?.trim().toLowerCase();
  const impactIsRework = impactNorm === 'rework' || impactNorm === 'làm lại';
  const impactDecisionLabel =
    impactNorm === 'keep' || impactNorm === 'giữ nguyên'
      ? t('aiAgents.suggestionCard.impactDecision.keep')
      : impactIsRework
        ? t('aiAgents.suggestionCard.impactDecision.rework')
        : formatImpactDecision(impactDecisionRaw);

  return (
    <div
      className='rounded-xl border-[1.5px] border-[#171717] bg-studio-paper-pure p-4'
      data-kind={s.kind}
    >
      <div className='flex flex-wrap items-center gap-2'>
        <Icon size={16} />
        <h4 className='text-sm font-bold'>
          {t('aiAgents.suggestionCard.titlePrefix', { title: meta.title })}
        </h4>
        <span
          className={`rounded border px-1.5 py-0.5 text-xs font-bold ${STATUS_STYLE[s.status]}`}
        >
          {t(`aiAgents.suggestionCard.status.${s.status}`)}
        </span>
        <span className='ml-auto font-mono text-xs text-studio-ink-subtle'>
          hash {s.payloadHash.slice(0, 10)} · base v{s.baseChapterVersion}
        </span>
      </div>
      <p className='mt-1 text-xs text-[#404040]'>{s.summary}</p>
      <p className='mt-0.5 text-xs text-studio-ink-subtle'>{detailOf(s, t)}</p>

      {canPreview && s.payload != null && (
        <div className='mt-2'>
          <button
            type='button'
            onClick={() => setShowContent((v) => !v)}
            className='flex items-center gap-1 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink'
          >
            {showContent ? <EyeOff size={12} /> : <Eye size={12} />}
            {showContent
              ? t('aiAgents.suggestionCard.hideContent')
              : t('aiAgents.suggestionCard.showContent')}
          </button>
          {showContent && (
            <div className='mt-2'>
              {s.kind === 'SeriesMetadata' ? (
                (() => {
                  const sm = s.payload as SeriesMetadataSuggestion | undefined;
                  const md = sm?.metadata;
                  const logline = md?.logline?.trim();
                  const teaser = md?.teaser?.trim();
                  const ageRating = md?.ageRating?.trim();
                  const hasRefFields = Boolean(logline || teaser || ageRating);
                  return (
                    <div className='space-y-2 rounded border border-studio-line-soft bg-studio-hover p-3 text-xs'>
                      <div className='space-y-1'>
                        <div>
                          <span className='font-bold text-studio-ink'>
                            {t('aiAgents.suggestionCard.synopsisLabel')}
                          </span>
                          <span className='text-[#404040]'>{md?.synopsis}</span>
                        </div>
                        <div className='text-xs text-studio-ink-muted'>
                          {t('aiAgents.suggestionCard.genreLabel')} <b>{md?.genre}</b>
                        </div>
                      </div>
                      {hasRefFields && (
                        <div
                          className='space-y-1 rounded border border-dashed border-[#D4D4D4] bg-studio-paper-pure/80 p-2 text-xs text-studio-ink-muted'
                          data-testid='series-metadata-reference-only'
                        >
                          <div className='font-semibold text-studio-ink-subtle'>
                            {t('aiAgents.suggestionCard.referenceOnlyNote')}
                          </div>
                          {logline && (
                            <div>
                              <span className='font-semibold text-studio-ink-muted'>Logline: </span>
                              <span>{logline}</span>
                            </div>
                          )}
                          {teaser && (
                            <div>
                              <span className='font-semibold text-studio-ink-muted'>Teaser: </span>
                              <span>{teaser}</span>
                            </div>
                          )}
                          {ageRating && (
                            <div>
                              <span className='font-semibold text-studio-ink-muted'>
                                {t('aiAgents.suggestionCard.ageRatingLabel')}
                              </span>
                              <b>{ageRating}</b>
                            </div>
                          )}
                        </div>
                      )}
                      {sm?.reason && (
                        <div className='text-xs italic text-studio-ink-subtle'>
                          {t('aiAgents.suggestionCard.reasonLabel')} {sm.reason}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : s.kind === 'Thumbnail' ? (
                <div className='rounded border border-studio-line-soft bg-studio-hover p-3 text-xs space-y-2'>
                  {(s.payload as ThumbnailSuggestion)?.sha256 && (
                    <div className='w-full max-w-xs h-40 bg-stone-900 rounded-lg overflow-hidden border border-studio-line-soft flex items-center justify-center mx-auto'>
                      <AuthenticatedImage
                        src={
                          seriesId
                            ? `/api/series/${seriesId}/bible/assets/${(s.payload as ThumbnailSuggestion).sha256}`
                            : ''
                        }
                        alt={t('aiAgents.thumbnailPreviewAlt')}
                        className='max-w-full max-h-full object-contain'
                      />
                    </div>
                  )}
                  <div className='font-medium text-studio-ink'>
                    Prompt: {(s.payload as ThumbnailSuggestion)?.prompt}
                  </div>
                  <div className='mt-1 text-xs text-studio-ink-subtle'>
                    Provider: {(s.payload as ThumbnailSuggestion)?.provider} · Model:{' '}
                    {(s.payload as ThumbnailSuggestion)?.model} · SHA-256:{' '}
                    {(s.payload as ThumbnailSuggestion)?.sha256?.slice(0, 12)}...
                  </div>
                </div>
              ) : s.kind === 'LineRewrite' ? (
                <div className='rounded border border-studio-line-soft bg-studio-hover p-3 text-xs'>
                  <div className='text-xs text-studio-ink-subtle line-through'>
                    {(s.payload as LineRewriteSuggestion)?.originalText}
                  </div>
                  <div className='mt-1 font-medium text-studio-success'>
                    {(s.payload as LineRewriteSuggestion)?.suggestedText}
                  </div>
                  {(s.payload as LineRewriteSuggestion)?.reason && (
                    <div className='mt-2 text-xs italic text-studio-ink-muted'>
                      {t('aiAgents.suggestionCard.reasonLabel')}{' '}
                      {(s.payload as LineRewriteSuggestion)?.reason}
                    </div>
                  )}
                </div>
              ) : s.kind === 'ScriptLineInsert' ? (
                (() => {
                  const nl = s.payload as NextLineSuggestion | undefined;
                  return (
                    <div className='rounded border border-studio-line-soft bg-studio-hover p-3 text-xs space-y-1'>
                      <div className='font-medium text-studio-success'>
                        {nl?.speaker ? `${nl.speaker}: ` : nl?.kind === 'Sfx' ? 'SFX: ' : ''}
                        {nl?.text}
                      </div>
                      {nl?.reason && (
                        <div className='text-xs italic text-studio-ink-muted'>
                          {t('aiAgents.suggestionCard.reasonLabel')} {nl.reason}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : s.kind === 'Layout' ? (
                <LayoutPreview
                  layout={s.payload as StoryboardLayout}
                  lines={lines}
                  nameById={nameById}
                />
              ) : s.kind === 'Lettering' ? (
                isBubbleShortenPayload(s.payload) ? (
                  <div className='space-y-1.5 rounded border border-studio-line-soft bg-studio-hover p-3 text-xs'>
                    <div>
                      <span className='text-xs font-semibold text-studio-ink-subtle'>
                        {t('aiAgents.suggestionCard.originalLabel')}
                      </span>
                      <span className='text-xs text-studio-ink-subtle line-through'>
                        {s.payload.originalText}
                      </span>
                    </div>
                    <div>
                      <span className='text-xs font-semibold text-studio-success'>
                        {t('aiAgents.suggestionCard.shortenedLabel')}
                      </span>
                      <span className='font-medium text-studio-success'>
                        {s.payload.suggestedText}
                      </span>
                    </div>
                    {s.payload.reason && (
                      <div className='text-xs italic text-studio-ink-muted'>
                        {t('aiAgents.suggestionCard.reasonLabel')} {s.payload.reason}
                      </div>
                    )}
                  </div>
                ) : (
                  <LetteringDiffView set={s.payload as LetteringSuggestionSet} />
                )
              ) : s.kind === 'BibleStub' ? (
                <div className='space-y-2 rounded border border-studio-line-soft bg-studio-hover p-3 text-xs'>
                  {(s.payload as BibleStubSuggestion)?.draft?.subtitle && (
                    <div className='font-bold text-studio-ink'>
                      {(s.payload as BibleStubSuggestion).draft.subtitle}
                    </div>
                  )}
                  <div className='whitespace-pre-line text-[#404040]'>
                    {(s.payload as BibleStubSuggestion)?.draft?.description}
                  </div>
                  {(s.payload as BibleStubSuggestion)?.reason && (
                    <div className='text-xs italic text-studio-ink-muted'>
                      {t('aiAgents.suggestionCard.reasonLabel')}{' '}
                      {(s.payload as BibleStubSuggestion).reason}
                    </div>
                  )}
                  {getBibleCitations(s.payload as BibleStubSuggestion).length > 0 && (
                    <ul className='mt-2 space-y-1.5 border-t border-studio-line-soft pt-2'>
                      {getBibleCitations(s.payload as BibleStubSuggestion).map((c, idx) => (
                        <li
                          key={c.lineId ? `${c.lineId}-${idx}` : idx}
                          className='rounded border border-studio-line-soft bg-studio-paper-pure p-2'
                        >
                          <div className='font-semibold text-studio-ink'>{c.claim}</div>
                          <blockquote className='mt-0.5 text-xs italic text-studio-ink-muted'>
                            “{c.quote}”
                          </blockquote>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : s.kind === 'ImpactRipple' ? (
                <div className='space-y-2 rounded border border-studio-line-soft bg-studio-hover p-3 text-xs'>
                  <div className='flex items-center gap-2'>
                    <span className='font-bold text-studio-ink'>
                      {t('aiAgents.suggestionCard.decisionLabel')}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-xs font-bold ${
                        impactIsRework
                          ? 'border-studio-warning-line bg-studio-warning-soft text-studio-warning'
                          : 'border-studio-success/40 bg-studio-mint-soft text-studio-success'
                      }`}
                    >
                      {impactDecisionLabel}
                    </span>
                  </div>
                  {(s.payload as ImpactRippleSuggestion)?.reason && (
                    <div className='text-[#404040]'>
                      {(s.payload as ImpactRippleSuggestion).reason}
                    </div>
                  )}
                  {((s.payload as ImpactRippleSuggestion)?.changes?.length ?? 0) > 0 && (
                    <ul className='space-y-1.5 border-t border-studio-line-soft pt-2'>
                      {(s.payload as ImpactRippleSuggestion).changes.map((ch, idx) => {
                        const heading = [ch.type, ch.label].filter(Boolean).join(' · ');
                        return (
                          <li
                            key={idx}
                            className='rounded border border-studio-line-soft bg-studio-paper-pure p-2'
                          >
                            {heading && (
                              <div className='text-xs font-semibold text-studio-ink-muted'>
                                {heading}
                              </div>
                            )}
                            {ch.before != null && ch.before !== '' && (
                              <div className='text-xs text-studio-ink-subtle line-through'>
                                {ch.before}
                              </div>
                            )}
                            {ch.after != null && ch.after !== '' && (
                              <div className='mt-0.5 font-medium text-studio-success'>
                                {ch.after}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ) : (
                <ArtistPromptsView set={s.payload as ArtistPromptSet} nameById={nameById} />
              )}
            </div>
          )}
        </div>
      )}

      {s.hasBlockingFindings && (
        <div
          data-testid='blocking-findings-warning'
          className='mt-2 flex items-start gap-1.5 rounded border border-studio-danger/40 bg-studio-danger-soft p-2 text-xs text-studio-danger'
        >
          <MessageSquareWarning size={13} className='mt-0.5 shrink-0' />
          {typeof revisionRounds === 'number' && revisionRounds > 0
            ? t('aiAgents.suggestionCard.blockingFindingsWarning', { count: revisionRounds })
            : revisionRounds === 0
              ? t('aiAgents.suggestionCard.blockingFindingsWarningNoRevision')
              : t('aiAgents.suggestionCard.blockingFindingsWarningGeneric')}
        </div>
      )}

      {s.decisions.map((d) => (
        <div key={d.id} className='mt-2 rounded bg-studio-hover p-2 text-xs text-studio-ink-muted'>
          <b>{t(`aiAgents.suggestionCard.status.${d.decision}`)}</b>{' '}
          {t('aiAgents.suggestionCard.decidedAt', {
            time: new Date(d.decidedAtUtc).toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN'),
          })}
          {d.reason ? ` — “${d.reason}”` : ''}
          {d.resultRevisionId && (
            <div className='font-mono text-xs'>
              {t('aiAgents.suggestionCard.createdRevision', {
                id: d.resultRevisionId.slice(0, 8),
                from: d.chapterVersionAtDecision,
                to: d.chapterVersionAtDecision + 1,
              })}
            </div>
          )}
        </div>
      ))}

      {pending && !allowed && (
        <div
          className='mt-3 flex items-start gap-1.5 rounded border border-studio-line-soft bg-studio-hover p-2 text-xs text-studio-ink-muted'
          data-testid='no-decision-rights'
        >
          <Lock size={12} className='mt-0.5 shrink-0' />
          <span>
            {t('aiAgents.suggestionCard.noDecisionRights', {
              title: meta.title,
              roles: s.decisionRoles?.length
                ? t('aiAgents.suggestionCard.requiredRoles', {
                    roles: s.decisionRoles.join(', '),
                  })
                : '',
            })}
          </span>
        </div>
      )}

      {pending && allowed && (
        <div className='mt-3'>
          {form ? (
            <div className='space-y-2'>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                placeholder={
                  form === 'request-changes'
                    ? t('aiAgents.suggestionCard.reasonRequiredPlaceholder')
                    : t('aiAgents.suggestionCard.reasonOptionalPlaceholder')
                }
                className='w-full rounded border-[1.5px] border-[#171717] p-2 text-xs outline-none focus:border-studio-accent'
              />
              <div className='flex gap-2'>
                <button
                  type='button'
                  disabled={busy || (form === 'request-changes' && !reason.trim())}
                  onClick={submit}
                  className='rounded border-[1.5px] border-[#171717] bg-[#171717] px-3 py-1 text-xs font-semibold text-white disabled:opacity-50'
                >
                  {form === 'reject'
                    ? t('aiAgents.suggestionCard.confirmReject')
                    : t('aiAgents.suggestionCard.confirmRequestChanges')}
                </button>
                <button
                  type='button'
                  onClick={() => setForm(null)}
                  className='rounded border-[1.5px] border-[#171717] px-3 py-1 text-xs font-semibold'
                >
                  {t('aiAgents.suggestionCard.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className='flex flex-wrap gap-2'>
              {canAccept && (
                <button
                  type='button'
                  disabled={busy || !!acceptDisabledReason}
                  title={acceptDisabledReason || meta.applyNote}
                  onClick={() => onDecide('accept')}
                  className='flex items-center gap-1 rounded border-[1.5px] border-studio-success bg-studio-success px-3 py-1 text-xs font-semibold text-studio-paper-pure disabled:cursor-not-allowed disabled:opacity-40'
                >
                  <Check size={13} /> {meta.applyLabel}
                </button>
              )}
              <button
                type='button'
                disabled={busy}
                onClick={() => setForm('request-changes')}
                className='rounded border-[1.5px] border-[#171717] px-3 py-1 text-xs font-semibold hover:bg-studio-hover disabled:opacity-50'
              >
                {t('aiAgents.suggestionCard.requestChanges')}
              </button>
              <button
                type='button'
                disabled={busy}
                onClick={() => setForm('reject')}
                className='flex items-center gap-1 rounded border-[1.5px] border-studio-danger px-3 py-1 text-xs font-semibold text-studio-danger hover:bg-studio-danger-soft disabled:opacity-50'
              >
                <X size={13} /> Reject
              </button>
            </div>
          )}
          {canAccept && !!acceptDisabledReason && !form && (
            <p className='mt-1 text-xs text-studio-ink-subtle'>{acceptDisabledReason}</p>
          )}
        </div>
      )}
    </div>
  );
};
