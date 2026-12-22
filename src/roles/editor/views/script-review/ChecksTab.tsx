import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  MessageSquarePlus,
  RotateCcw,
  Unlock,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterCastDto } from '@/services/chapterCast.service';
import type { ConsistencyFindingDto } from '@/types/pipeline';
import { anchorKey } from '@/shared/features/script-review/scriptReviewModel';
import {
  OPEN_FINDING_STATUSES,
  isAiFinding,
  isVisualFinding,
} from '@/shared/features/script-review/reviewModel';
import { ReasonForm } from '@/shared/components/ReasonForm';

export type FindingDecision = 'Confirmed' | 'Rejected' | 'Ignored' | 'NeedsClarification';

interface ChecksTabProps {
  chapter: ChapterDto;
  cast: ChapterCastDto | null;
  findings: ConsistencyFindingDto[];
  locateLabel: (lineId: string | null | undefined) => string;
  locatePanelLabel?: (panelId: string) => string;
  onSelectAnchor: (key: string) => void;
  canTriage: boolean;
  canComment: boolean;
  isProducer: boolean;
  busy: string | null;
  onRunCheck: () => void;
  /** Thời điểm kiểm tra gần nhất (BE tự kiểm khi bắt đầu sản xuất, khi Accept script AI và khi Producer duyệt chương). */
  checkedAt: string | null;
  triageConflict?: string | null;
  onReloadFindings?: () => void;
  onTriage: (finding: ConsistencyFindingDto, decision: FindingDecision, note?: string) => void;
  onFindingToComment: (finding: ConsistencyFindingDto) => void;
  openComments?: number;
  onOpenEntities?: () => void;
  /** Chỉ Producer bắt đầu sản xuất; bỏ trống thì không hiện nút. */
  onFreeze?: () => void;
}

const OPEN_FINDING = new Set(OPEN_FINDING_STATUSES);

const SEVERITY_BADGE: Record<string, string> = {
  Blocking: 'bg-studio-danger-soft text-studio-danger border-studio-danger/30',
  Warning: 'bg-studio-warning-soft text-studio-warning border-studio-warning-line',
  Info: 'bg-studio-hover text-studio-ink-muted border-studio-line-soft',
};

export const ChecksTab: React.FC<ChecksTabProps> = ({
  chapter,
  cast,
  findings,
  locateLabel,
  locatePanelLabel,
  onSelectAnchor,
  canTriage,
  canComment,
  isProducer,
  busy,
  onRunCheck,
  checkedAt,
  triageConflict,
  onReloadFindings,
  onTriage,
  onFindingToComment,
  openComments,
  onOpenEntities,
  onFreeze,
}) => {
  const { t, lang } = useTranslation('review');
  const [noteFor, setNoteFor] = useState<{ id: string; decision: FindingDecision } | null>(null);

  const openFindings = findings.filter((f) => OPEN_FINDING.has(String(f.status)));
  const blockingOpen = openFindings.filter((f) => String(f.severity) === 'Blocking').length;

  const isFrozen = chapter.isScriptFrozen === true;
  const isGatePassed = cast?.gate?.canStart ?? false;
  const blockers = cast?.gate?.blockers ?? [];
  const freezeBlocked = Boolean(cast && !isGatePassed);
  const allEntities = cast?.entities ?? [];
  const requiredEntities = allEntities.filter((e) => !e.isCrowd);
  const passedEntitiesCount = Math.max(0, requiredEntities.length - blockers.length);

  return (
    <div className='space-y-5 p-4'>
      {/* Compact Bible Gate Summary (không lặp lại toàn bộ danh sách thực thể đã có ở tab Tài liệu tham chiếu) */}
      <section className='space-y-2.5 rounded-xl border border-studio-line-soft bg-studio-hover p-3.5'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='text-sm font-bold text-studio-ink'>
            {/* Không có link sang danh sách nghĩa là danh sách nằm ngay bên dưới: chỉ nêu kết quả Gate. */}
            {onOpenEntities
              ? t('scriptReview.checks.entitiesTitle', { count: allEntities.length })
              : t('scriptReview.checks.bibleTitle', 'Bible Gate của chương')}
          </h3>
          {onOpenEntities && (
            <button
              type='button'
              onClick={onOpenEntities}
              className='text-xs font-semibold text-accent-dark hover:underline cursor-pointer shrink-0'
            >
              {t('scriptReview.checks.viewReferences', 'Xem danh sách →')}
            </button>
          )}
        </div>

        {!cast ? (
          <p className='text-xs text-studio-ink-subtle'>
            {t('scriptReview.checks.bibleUnavailable')}
          </p>
        ) : (
          <>
            <p
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                isGatePassed ? 'text-studio-success' : 'text-studio-danger'
              }`}
            >
              {isGatePassed ? (
                <CheckCircle2 className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
              ) : (
                <AlertTriangle className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
              )}
              {isGatePassed
                ? t('scriptReview.checks.biblePassed', { count: passedEntitiesCount })
                : t('scriptReview.checks.bibleFailed', { count: blockers.length })}
            </p>

            {blockers.length > 0 && (
              <div className='p-2.5 bg-studio-danger-soft border border-studio-danger/30 rounded-lg text-xs text-studio-danger flex items-start gap-2'>
                <AlertTriangle className='w-4 h-4 text-studio-danger shrink-0 mt-0.5' />
                <p>
                  {t('scriptReview.checks.blockedByEntitiesPrefix')}{' '}
                  <strong>{blockers.map((b) => b.entryName).join(', ')}</strong>{' '}
                  {t('scriptReview.checks.blockedByEntitiesSuffix')}
                </p>
              </div>
            )}
          </>
        )}
      </section>

      {/* Kiểm tra nhất quán: AI và luật code nêu phát hiện, người quyết (BR-02, BR-21) */}
      <section>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='text-sm font-semibold text-studio-ink'>
            {t('scriptReview.checks.consistencyTitle')}
          </h3>
          <button
            type='button'
            onClick={onRunCheck}
            disabled={busy === 'consistency'}
            className='inline-flex items-center gap-1 rounded-full border border-studio-line-soft bg-studio-paper-pure px-3 py-1 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover disabled:opacity-50'
          >
            <RotateCcw className='h-3.5 w-3.5' aria-hidden='true' />
            {busy === 'consistency'
              ? t('scriptReview.checks.running')
              : t('scriptReview.checks.recheck')}
          </button>
        </div>
        <p className='mt-1 text-xs text-studio-ink-subtle'>
          {checkedAt
            ? t('scriptReview.checks.checkedAt', {
                time: new Intl.DateTimeFormat(lang, {
                  hour: '2-digit',
                  minute: '2-digit',
                }).format(new Date(checkedAt)),
              })
            : t('scriptReview.checks.codeRules')}
        </p>
        <p className='mt-1 text-xs text-studio-ink-subtle'>
          {findings.length === 0
            ? t('scriptReview.checks.noFindings')
            : t('scriptReview.checks.findingSummary', {
                open: openFindings.length,
                blocking: blockingOpen,
              })}
        </p>
        {triageConflict && (
          <div
            role='alert'
            data-testid='checks-triage-conflict'
            className='mt-2 flex items-start justify-between gap-2 rounded-lg border border-studio-warning-line bg-studio-warning-soft p-2.5 text-xs text-studio-warning'
          >
            <span className='min-w-0 flex-1'>{triageConflict}</span>
            {onReloadFindings && (
              <button
                type='button'
                data-testid='checks-triage-reload-btn'
                onClick={onReloadFindings}
                className='shrink-0 rounded-full border border-studio-warning-line bg-studio-paper-pure px-2.5 py-0.5 text-xs font-semibold text-studio-warning hover:bg-studio-warning-soft'
              >
                {t('scriptReview.common.retry')}
              </button>
            )}
          </div>
        )}
        {openFindings.length > 0 && (
          <ul className='mt-2 space-y-2'>
            {openFindings.map((f) => {
              const severity = String(f.severity);
              const visual = isVisualFinding(f.ruleCode);
              const hasAnchor = !visual && !!f.scriptLineId;
              const panelBadge = f.panelId
                ? (locatePanelLabel?.(f.panelId) ??
                  t('artworkReview.checks.panel', { number: `#${f.panelId.slice(0, 8)}` }))
                : null;
              return (
                <li
                  key={f.id}
                  data-panel-id={f.panelId ?? undefined}
                  className={`rounded-lg border border-l-2 border-studio-line-soft/80 bg-studio-paper-pure p-3 ${
                    isAiFinding(f.ruleCode) ? 'border-l-violet-500' : 'border-l-studio-warning'
                  }`}
                >
                  <div className='flex items-start justify-between gap-2'>
                    <span className='font-mono text-xs font-medium text-studio-ink-subtle'>
                      {f.ruleCode}
                    </span>
                    <span
                      className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold ${
                        SEVERITY_BADGE[severity] ?? SEVERITY_BADGE.Info
                      }`}
                    >
                      {t(`scriptReview.severity.${severity}`, severity)}
                    </span>
                  </div>
                  <p className='mt-1.5 text-sm leading-relaxed text-studio-ink'>{f.message}</p>
                  {f.evidence && (
                    <p className='mt-1.5 inline-block rounded bg-studio-hover px-2 py-0.5 text-xs font-medium text-studio-ink-muted'>
                      {f.evidence}
                    </p>
                  )}
                  {panelBadge && (
                    <p
                      data-panel-id={f.panelId ?? undefined}
                      className='mt-1 font-mono text-xs text-studio-ink-muted'
                    >
                      {panelBadge}
                    </p>
                  )}
                  {hasAnchor && (
                    <button
                      type='button'
                      onClick={() => onSelectAnchor(anchorKey(f.scriptLineId))}
                      className='mt-1 block font-mono text-xs text-studio-ink-muted hover:text-studio-accent-text hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent rounded-xs'
                    >
                      {locateLabel(f.scriptLineId)}
                    </button>
                  )}
                  {String(f.status) !== 'Open' && (
                    <p className='mt-1.5 text-xs text-studio-ink-subtle'>
                      {t(`scriptReview.findingStatus.${String(f.status)}`, String(f.status))}
                      {f.triageNote ? ` · ${f.triageNote}` : ''}
                    </p>
                  )}

                  {canTriage && noteFor?.id !== f.id && (
                    <div className='mt-2.5 pt-2 border-t border-studio-line-soft/70 flex flex-wrap gap-1.5'>
                      {canComment && hasAnchor && (
                        <button
                          type='button'
                          onClick={() => onFindingToComment(f)}
                          className='inline-flex items-center gap-1 rounded-md border border-studio-accent-border bg-studio-accent-soft px-2 py-1 text-xs font-semibold text-studio-accent-text hover:bg-studio-accent-soft cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent'
                        >
                          <MessageSquarePlus className='h-3.5 w-3.5' aria-hidden='true' />
                          {t('scriptReview.checks.toComment')}
                        </button>
                      )}
                      {String(f.status) !== 'Confirmed' && (
                        <button
                          type='button'
                          onClick={() => onTriage(f, 'Confirmed')}
                          className='rounded-md border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-xs font-semibold text-studio-ink hover:bg-studio-hover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent'
                        >
                          {t('scriptReview.checks.confirm')}
                        </button>
                      )}
                      <button
                        type='button'
                        onClick={() => setNoteFor({ id: f.id, decision: 'Rejected' })}
                        className='rounded-md border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-xs font-medium text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent'
                      >
                        {t('scriptReview.checks.notAnIssue')}
                      </button>
                      <button
                        type='button'
                        onClick={() => setNoteFor({ id: f.id, decision: 'Ignored' })}
                        className='rounded-md border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-xs font-medium text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent'
                      >
                        {t('scriptReview.checks.ignore')}
                      </button>
                      <button
                        type='button'
                        onClick={() => setNoteFor({ id: f.id, decision: 'NeedsClarification' })}
                        className='rounded-md border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-xs font-medium text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent'
                      >
                        {t('scriptReview.checks.clarify')}
                      </button>
                    </div>
                  )}
                  {noteFor?.id === f.id && (
                    <ReasonForm
                      tone='neutral'
                      label={
                        noteFor.decision === 'Ignored'
                          ? t('scriptReview.checks.ignoreReason')
                          : noteFor.decision === 'Rejected'
                            ? t('scriptReview.checks.rejectReason')
                            : t('scriptReview.checks.clarifyQuestion')
                      }
                      confirmLabel={
                        noteFor.decision === 'Ignored'
                          ? t('scriptReview.checks.ignore')
                          : noteFor.decision === 'Rejected'
                            ? t('scriptReview.checks.notAnIssue')
                            : t('scriptReview.checks.clarify')
                      }
                      onCancel={() => setNoteFor(null)}
                      onConfirm={(note) => {
                        onTriage(f, noteFor.decision, note);
                        setNoteFor(null);
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Cổng canon: Producer đóng băng kịch bản sau khi đã duyệt và qua Bible Gate (CF2 bước 7) */}
      <section>
        <h3 className='text-sm font-semibold text-studio-ink'>
          {t('scriptReview.checks.canonTitle')}
        </h3>
        <p className='mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-studio-ink-muted'>
          {isFrozen ? (
            <Lock className='h-3.5 w-3.5' aria-hidden='true' />
          ) : (
            <Unlock className='h-3.5 w-3.5' aria-hidden='true' />
          )}
          {isFrozen ? t('scriptReview.checks.frozen') : t('scriptReview.checks.notFrozen')}
        </p>

        {isProducer && onFreeze && !isFrozen && (
          <div className='mt-2'>
            {openComments !== undefined && openComments > 0 && (
              <p
                data-testid='checks-open-comments-warning'
                className='mb-1.5 inline-flex items-center gap-1 text-xs text-studio-warning'
              >
                <AlertTriangle className='h-3.5 w-3.5 text-studio-warning' aria-hidden='true' />
                {t('scriptReview.lifecycle.openCommentsWarning', { count: openComments })}
              </p>
            )}
            <div>
              <button
                type='button'
                disabled={!!freezeBlocked || busy === 'freeze'}
                onClick={onFreeze}
                className='inline-flex items-center gap-1 rounded-full bg-studio-accent-hover px-3 py-1 text-xs font-semibold text-studio-accent-ink hover:bg-studio-accent-dark disabled:cursor-not-allowed disabled:opacity-50'
              >
                <Lock className='h-3.5 w-3.5' aria-hidden='true' />
                {t('scriptReview.checks.freeze')}
              </button>
            </div>
            {freezeBlocked && (
              <p className='mt-1 text-xs text-studio-danger'>
                {t('scriptReview.checks.freezeBlocked')}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
