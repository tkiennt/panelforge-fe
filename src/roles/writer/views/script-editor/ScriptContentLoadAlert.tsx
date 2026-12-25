import { useState } from 'react';
import { Alert, Button } from '@/shared/ui';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';

interface ScriptContentLoadAlertProps {
  chapter: SelectedChapterScriptInfo;
  state: 'failed' | 'stale';
  onRetry: () => Promise<void>;
  className?: string;
}

/** The chapter's pages, panels or lines did not load, so writing is locked until a retry succeeds. */
export function ScriptContentLoadAlert({
  chapter,
  state,
  onRetry,
  className,
}: ScriptContentLoadAlertProps) {
  const { t, canEditScript, isChapterLocked } = chapter;
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };
  return (
    <Alert
      tone='danger'
      data-testid={`script-content-${state}`}
      title={t(`scriptStudio.save.content${state === 'failed' ? 'Failed' : 'Stale'}Title`)}
      className={className}
      action={
        <Button
          size='sm'
          variant='secondary'
          data-testid='script-content-retry-btn'
          loading={retrying}
          onClick={() => void retry()}
        >
          {t('scriptStudio.save.versionsRetry')}
        </Button>
      }
    >
      {canEditScript &&
        !isChapterLocked &&
        t(`scriptStudio.save.content${state === 'failed' ? 'Failed' : 'Stale'}Body`)}
    </Alert>
  );
}
