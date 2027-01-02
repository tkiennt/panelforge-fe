import { AlertTriangle, RotateCcw, ShieldAlert } from 'lucide-react';
import { Button, CountChip, Drawer } from '@/shared/ui';
import { SCRIPT_TOOL_TILE } from '../../components/script/scriptToolTone';
import { WriterStatusText } from '../../components/WriterStatusText';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptConsistency } from './useScriptConsistency';

interface ScriptConsistencyDrawerProps {
  chapter: SelectedChapterScriptInfo;
  consistency: ScriptConsistency;
}

export function ScriptConsistencyDrawer({ chapter, consistency }: ScriptConsistencyDrawerProps) {
  const { t, tReview, isArtistReference, currentChapter, setActiveRightDrawer, activeRightDrawer } =
    chapter;
  const {
    loadingFindings,
    runningConsistencyCheck,
    consistencyError,
    openConsistencyFindings,
    mutedConsistencyFindings,
    blockingFindingsCount,
    handleRunConsistencyCheck,
    handleJumpToFinding,
  } = consistency;

  return (
    /* TASK-418: Drawer Nhất quán (dùng shared/ui/Drawer) — Writer chỉ xem & kiểm lại, không triage */
    <Drawer
      isOpen={activeRightDrawer === 'consistency'}
      onClose={() => setActiveRightDrawer(null)}
      placement='right'
      size='md'
      closeLabel={t('scriptStudio.consistency.closeDrawer')}
      data-testid='script-consistency-drawer'
      title={
        <span className='inline-flex items-center gap-2'>
          <span
            className={`${SCRIPT_TOOL_TILE} ${
              blockingFindingsCount > 0
                ? 'bg-studio-danger'
                : openConsistencyFindings.length > 0
                  ? 'bg-studio-warning'
                  : 'bg-studio-ink-faint'
            }`}
          >
            <ShieldAlert aria-hidden='true' />
          </span>
          <span>{t('scriptStudio.consistency.drawerTitle')}</span>
          {openConsistencyFindings.length > 0 && (
            <CountChip className='font-mono'>{openConsistencyFindings.length}</CountChip>
          )}
        </span>
      }
    >
      <div className='p-4 space-y-4'>
        <div className='flex items-center justify-between gap-2 pb-3 border-b border-studio-line-soft'>
          <p className='text-xs text-studio-ink-muted'>
            {openConsistencyFindings.length > 0
              ? t('scriptStudio.consistency.summaryOpen', {
                  open: openConsistencyFindings.length,
                  blocking: blockingFindingsCount,
                })
              : t('scriptStudio.consistency.summaryClean')}
          </p>
          {!isArtistReference && currentChapter?.id && (
            <Button
              size='sm'
              variant='secondary'
              data-testid='consistency-recheck-btn'
              disabled={loadingFindings}
              loading={runningConsistencyCheck}
              leadingIcon={<RotateCcw aria-hidden='true' />}
              onClick={() => void handleRunConsistencyCheck()}
            >
              {runningConsistencyCheck
                ? t('scriptStudio.consistency.rechecking')
                : t('scriptStudio.consistency.recheckBtn')}
            </Button>
          )}
        </div>

        {consistencyError && (
          <div
            role='alert'
            data-testid='consistency-drawer-error'
            className='rounded-lg border border-studio-danger/30 bg-studio-danger-soft px-3 py-2 text-xs text-studio-danger flex items-start gap-2'
          >
            <AlertTriangle
              className='w-4 h-4 shrink-0 mt-0.5 text-studio-danger'
              aria-hidden='true'
            />
            <span>{consistencyError}</span>
          </div>
        )}

        {openConsistencyFindings.length === 0 ? (
          <div className='rounded-xl border border-dashed border-studio-line-soft bg-studio-paper-warm p-6 text-center text-xs text-studio-ink-muted'>
            {t('scriptStudio.consistency.emptyOpen')}
          </div>
        ) : (
          <ul className='space-y-2.5' data-testid='consistency-open-findings-list'>
            {openConsistencyFindings.map((f) => {
              const severity = String(f.severity);
              const isBlocking = severity === 'Blocking';
              const isWarning = severity === 'Warning';
              const hasLine = Boolean(f.scriptLineId);
              return (
                <li
                  key={f.id}
                  data-testid={`consistency-finding-item-${f.id}`}
                  data-severity={severity}
                  className={`rounded-xl border border-l-4 bg-studio-paper-pure p-3 space-y-1.5 transition-colors ${
                    isBlocking
                      ? 'border-studio-danger/30 border-l-studio-danger'
                      : isWarning
                        ? 'border-studio-warning-line border-l-studio-warning'
                        : 'border-studio-line-soft border-l-studio-line-strong'
                  }`}
                >
                  <WriterStatusText
                    tone={isBlocking ? 'danger' : isWarning ? 'warning' : 'neutral'}
                    label={tReview(`scriptReview.severity.${severity}`, severity)}
                  />
                  <p className='text-xs font-medium leading-relaxed text-studio-ink'>{f.message}</p>
                  {f.evidence && (
                    <p className='border-l-2 border-studio-line-soft pl-2 text-xs italic text-studio-ink-muted'>
                      {f.evidence}
                    </p>
                  )}
                  {String(f.status) !== 'Open' && (
                    <p className='text-xs text-studio-ink-subtle'>
                      {tReview(`scriptReview.findingStatus.${String(f.status)}`, String(f.status))}
                      {f.triageNote ? ` · ${f.triageNote}` : ''}
                    </p>
                  )}
                  {hasLine ? (
                    <button
                      type='button'
                      data-testid={`consistency-finding-jump-${f.id}`}
                      onClick={() => handleJumpToFinding(f)}
                      className='inline-flex items-center gap-1 text-xs font-semibold text-studio-accent-text hover:underline cursor-pointer'
                    >
                      <span>{t('scriptStudio.consistency.jumpToLine')} →</span>
                    </button>
                  ) : (
                    <p className='text-xs text-studio-ink-subtle'>
                      {t('scriptStudio.consistency.noLineAttached')}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {mutedConsistencyFindings.length > 0 && (
          <div
            className='pt-3 border-t border-studio-line-soft space-y-2'
            data-testid='consistency-muted-findings-section'
          >
            <h3 className='text-xs font-semibold text-studio-ink-subtle'>
              {t('scriptStudio.consistency.mutedSectionTitle', {
                count: mutedConsistencyFindings.length,
              })}
            </h3>
            <ul className='space-y-2'>
              {mutedConsistencyFindings.map((f) => {
                const statusStr = String(f.status);
                return (
                  <li
                    key={f.id}
                    data-testid={`consistency-muted-item-${f.id}`}
                    className='rounded-lg border border-studio-line-soft bg-studio-paper-warm p-2.5 space-y-1'
                  >
                    <WriterStatusText
                      tone='neutral'
                      label={
                        statusStr === 'Stale'
                          ? t('scriptStudio.consistency.staleLabel')
                          : tReview(`scriptReview.findingStatus.${statusStr}`, statusStr)
                      }
                    />
                    <p className='text-xs text-studio-ink-muted'>{f.message}</p>
                    {f.evidence && (
                      <p className='border-l-2 border-studio-line pl-2 text-xs italic text-studio-ink-subtle'>
                        {f.evidence}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </Drawer>
  );
}
