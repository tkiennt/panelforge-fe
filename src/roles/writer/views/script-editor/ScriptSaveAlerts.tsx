import { Lock } from 'lucide-react';
import { Alert, Button } from '@/shared/ui';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptVersions } from './useScriptVersions';
import type { ScriptDraft } from './useScriptDraft';
import type { ScriptContentState } from './useScriptPages';
import type { ScriptWorkingCopy } from './useScriptWorkingCopy';
import type { ScriptReload } from './useScriptReload';
import { formatAutosaveTime } from './formatAutosaveTime';
import { ScriptContentLoadAlert } from './ScriptContentLoadAlert';

interface ScriptSaveAlertsProps {
  chapter: SelectedChapterScriptInfo;
  versions: ScriptVersions;
  draft: ScriptDraft;
  contentState: ScriptContentState;
  workingCopy: ScriptWorkingCopy;
  reload: ScriptReload;
}

export function ScriptSaveAlerts({
  chapter,
  versions,
  draft,
  contentState,
  workingCopy,
  reload,
}: ScriptSaveAlertsProps) {
  const { t, isChapterLocked, canEditScript } = chapter;
  const { setVersionsTick, versionsLoadError } = versions;
  const {
    pendingDraft,
    discardingDraft,
    unsavedDraftSubmitError,
    setUnsavedDraftSubmitError,
    scriptLockedReason,
    setScriptLockedReason,
    concurrencyError,
    setConcurrencyError,
    deleteBlockedError,
    setDeleteBlockedError,
    draftLoadFailed,
    retryDraftLoad,
  } = draft;
  const { triggerManualSave, handleRestorePendingDraft, handleDiscardPendingDraft } = workingCopy;
  const { handleReloadLatestWorkingCopy, retryContentLoad } = reload;

  return (
    <>
      {deleteBlockedError && (
        <Alert
          tone='danger'
          data-testid='delete-blocked-banner'
          icon={<Lock className='size-4' aria-hidden='true' />}
          dismissLabel={t('common.close', 'Đóng')}
          onDismiss={() => setDeleteBlockedError(null)}
          className='shrink-0 rounded-none border-x-0 border-t-0'
        >
          {deleteBlockedError}
        </Alert>
      )}

      {scriptLockedReason && (
        <Alert
          tone='danger'
          announce
          data-testid='script-locked-reason-banner'
          icon={<Lock className='size-4' aria-hidden='true' />}
          dismissLabel={t('common.close', 'Đóng')}
          onDismiss={() => setScriptLockedReason(null)}
          className='shrink-0 rounded-none border-x-0 border-t-0'
        >
          <span className='font-bold'>{t('scriptStudio.save.lockedTitle')}</span>
          <span className='ml-2'>{scriptLockedReason}</span>
        </Alert>
      )}

      {contentState === 'stale' && (
        <ScriptContentLoadAlert
          chapter={chapter}
          state='stale'
          onRetry={retryContentLoad}
          className='shrink-0 rounded-none border-x-0 border-t-0'
        />
      )}

      {versionsLoadError !== null && canEditScript && (
        <Alert
          tone='danger'
          data-testid='script-versions-load-error-banner'
          className='shrink-0 rounded-none border-x-0 border-t-0'
          action={
            <Button
              size='sm'
              variant='secondary'
              data-testid='script-versions-retry-btn'
              onClick={() => setVersionsTick((n) => n + 1)}
            >
              {t('scriptStudio.save.versionsRetry')}
            </Button>
          }
        >
          {t('scriptStudio.save.versionsLoadFailed')} {versionsLoadError}
        </Alert>
      )}

      {draftLoadFailed && contentState === 'ready' && (
        <Alert
          tone='warning'
          data-testid='script-draft-load-error-banner'
          className='shrink-0 rounded-none border-x-0 border-t-0'
          action={
            <Button
              size='sm'
              variant='secondary'
              data-testid='script-draft-retry-btn'
              onClick={retryDraftLoad}
            >
              {t('scriptStudio.save.versionsRetry')}
            </Button>
          }
        >
          {t('scriptStudio.autosave.draftLoadFailed')}
        </Alert>
      )}

      {concurrencyError && (
        <Alert
          tone='warning'
          data-testid='concurrency-error-banner'
          dismissLabel={t('common.close', 'Đóng')}
          onDismiss={() => setConcurrencyError(null)}
          className='shrink-0 rounded-none border-x-0 border-t-0'
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => void handleReloadLatestWorkingCopy()}
            >
              {t('scriptStudio.gn.reloadLatest', 'Tải lại bản mới nhất')}
            </Button>
          }
        >
          {concurrencyError}
        </Alert>
      )}

      {unsavedDraftSubmitError && (
        <Alert
          tone='warning'
          data-testid='unsaved-draft-submit-banner'
          dismissLabel={t('common.close', 'Đóng')}
          onDismiss={() => setUnsavedDraftSubmitError(null)}
          className='shrink-0 rounded-none border-x-0 border-t-0'
          action={
            canEditScript && !isChapterLocked ? (
              <Button
                size='sm'
                variant='primary'
                data-testid='save-before-submit-btn'
                onClick={triggerManualSave}
              >
                {t('scriptStudio.autosave.saveNowBtn', 'Lưu ngay (Ctrl+S)')}
              </Button>
            ) : undefined
          }
        >
          {unsavedDraftSubmitError}
        </Alert>
      )}

      {pendingDraft && canEditScript && !isChapterLocked && (
        <Alert
          tone={pendingDraft.isBaseOutdated ? 'warning' : 'info'}
          announce={!pendingDraft.isBaseOutdated}
          data-testid='script-draft-recovery-banner'
          className='shrink-0 rounded-none border-x-0 border-t-0'
          title={
            <>
              {t(
                'scriptStudio.autosave.draftBannerTitle',
                'Có bản nháp tự lưu chưa được lưu thành phiên bản',
              )}
              <span className='ml-2 font-normal opacity-80'>
                {t('scriptStudio.autosave.draftBannerMeta', {
                  time: formatAutosaveTime(pendingDraft.updatedAt),
                  count: pendingDraft.lineCount,
                  defaultValue: `Tự lưu lúc ${formatAutosaveTime(pendingDraft.updatedAt)} · ${pendingDraft.lineCount} dòng`,
                })}
              </span>
            </>
          }
          action={
            <div className='flex items-center gap-2'>
              <Button
                size='sm'
                variant='primary'
                data-testid='restore-script-draft-btn'
                disabled={discardingDraft || contentState !== 'ready'}
                onClick={handleRestorePendingDraft}
              >
                {t('scriptStudio.autosave.restoreDraftBtn', 'Khôi phục bản nháp')}
              </Button>
              <Button
                size='sm'
                variant='secondary'
                data-testid='discard-script-draft-btn'
                disabled={discardingDraft}
                onClick={() => void handleDiscardPendingDraft()}
              >
                {discardingDraft
                  ? t('scriptStudio.autosave.discardingDraftBtn', 'Đang bỏ...')
                  : t('scriptStudio.autosave.discardDraftBtn', 'Bỏ')}
              </Button>
            </div>
          }
        >
          {pendingDraft.isBaseOutdated && (
            <p data-testid='script-draft-outdated-warning' className='font-medium'>
              {t(
                'scriptStudio.autosave.draftOutdatedWarning',
                'Cảnh báo: Bản nháp này được dựng trên phiên bản kịch bản cũ hơn bản mới nhất hiện tại.',
              )}
            </p>
          )}
        </Alert>
      )}
    </>
  );
}
