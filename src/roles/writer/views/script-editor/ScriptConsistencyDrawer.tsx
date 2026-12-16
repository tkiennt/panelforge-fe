import { AlertTriangle, RotateCcw, ShieldAlert } from 'lucide-react';
import { Badge, CountChip, Drawer } from '@/shared/ui';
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
          <ShieldAlert
            className={`w-4 h-4 ${
              blockingFindingsCount > 0
                ? 'text-rose-600'
                : openConsistencyFindings.length > 0
                  ? 'text-amber-600'
                  : 'text-stone-600'
            }`}
            aria-hidden='true'
          />
          <span>{t('scriptStudio.consistency.drawerTitle')}</span>
          {openConsistencyFindings.length > 0 && (
            <CountChip className='font-mono'>{openConsistencyFindings.length}</CountChip>
          )}
        </span>
      }
    >
      <div className='p-4 space-y-4'>
        <div className='flex items-center justify-between gap-2 pb-3 border-b border-stone-200'>
          <p className='text-xs text-stone-600'>
            {openConsistencyFindings.length > 0
              ? t('scriptStudio.consistency.summaryOpen', {
                  open: openConsistencyFindings.length,
                  blocking: blockingFindingsCount,
                })
              : t('scriptStudio.consistency.summaryClean')}
          </p>
          {!isArtistReference && currentChapter?.id && (
            <button
              type='button'
              data-testid='consistency-recheck-btn'
              disabled={runningConsistencyCheck || loadingFindings}
              onClick={() => void handleRunConsistencyCheck()}
              className='inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-50 cursor-pointer shrink-0'
            >
              <RotateCcw
                className={`w-3.5 h-3.5 ${runningConsistencyCheck ? 'animate-spin' : ''}`}
                aria-hidden='true'
              />
              <span>
                {runningConsistencyCheck
                  ? t('scriptStudio.consistency.rechecking')
                  : t('scriptStudio.consistency.recheckBtn')}
              </span>
            </button>
          )}
        </div>

        {consistencyError && (
          <div
            role='alert'
            data-testid='consistency-drawer-error'
            className='rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-start gap-2'
          >
            <AlertTriangle className='w-4 h-4 shrink-0 mt-0.5 text-rose-600' aria-hidden='true' />
            <span>{consistencyError}</span>
          </div>
        )}

        {openConsistencyFindings.length === 0 ? (
          <div className='rounded-xl border border-dashed border-studio-line-soft bg-studio-paper p-6 text-center text-xs text-studio-ink-muted'>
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
                      ? 'border-rose-200 border-l-rose-500 dark:border-rose-800/60'
                      : isWarning
                        ? 'border-amber-200 border-l-amber-500 dark:border-amber-800/60'
                        : 'border-studio-line-soft border-l-stone-400'
                  }`}
                >
                  <div className='flex items-center justify-between gap-2'>
                    <span className='font-mono text-xs text-studio-ink-subtle'>{f.ruleCode}</span>
                    <Badge
                      size='sm'
                      tone={isBlocking ? 'danger' : isWarning ? 'warning' : 'neutral'}
                    >
                      {tReview(`scriptReview.severity.${severity}`, severity)}
                    </Badge>
                  </div>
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
                    <p className='text-xs text-studio-ink-faint'>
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
                    className='rounded-lg border border-studio-line-soft bg-studio-paper-warm p-2.5 opacity-60 space-y-1'
                  >
                    <div className='flex items-center justify-between gap-2'>
                      <span className='font-mono text-xs text-studio-ink-subtle'>{f.ruleCode}</span>
                      <Badge tone='neutral' size='sm'>
                        {statusStr === 'Stale'
                          ? t('scriptStudio.consistency.staleLabel')
                          : tReview(`scriptReview.findingStatus.${statusStr}`, statusStr)}
                      </Badge>
                    </div>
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
