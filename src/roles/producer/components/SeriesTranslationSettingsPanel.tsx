import { useState } from 'react';
import { isAxiosError } from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { seriesService, type SeriesTranslationSettings } from '@/services/series.service';
import { adminService } from '@/services/admin.service';
import type { TranslationStrategy } from '@/services/chapter-edition.service';
import { Languages } from 'lucide-react';
import { Alert, Button } from '@/shared/ui';
import { Field, Select } from '@/shared/ui/Field';
import { Panel } from '@/shared/ui/dashboard/Panel';

/** Spec Q50 (Q6): Producer chỉ chọn cách dịch. API, dự phòng, timeout do Admin đặt ở tuyến Dịch. */
const STRATEGIES: TranslationStrategy[] = ['Manual', 'Ai'];

/**
 * Mục AI của Series (Kiên 2026-12-09): Producer thấy tuyến Dịch Admin đặt; tuyến trống hoặc bị tắt thì
 * khoá "Dịch bằng AI" để không chọn cách dịch chắc chắn lỗi AI_NOT_CONFIGURED / AI_DISABLED.
 */
export function SeriesTranslationSettingsPanel({
  seriesId,
  workspaceId,
}: {
  seriesId: string;
  workspaceId?: string;
}) {
  const { t } = useTranslation('production');
  const key = 'producerTranslation.settings';
  const queryKey = ['series', seriesId, 'translation-config'];
  const queryClient = useQueryClient();
  const config = useQuery({
    queryKey,
    queryFn: () => seriesService.getTranslationConfig(seriesId),
    retry: false,
    enabled: !!seriesId,
  });
  const aiConfig = useQuery({
    queryKey: ['studio-ai-config', workspaceId],
    queryFn: () => adminService.getProducerWorkspaceAiConfig(workspaceId!),
    enabled: !!workspaceId,
    retry: false,
  });
  const translationRoute = aiConfig.data?.routes?.find((r) => r.capability === 'Translation');
  const routeState: 'unknown' | 'ready' | 'missing' | 'disabled' = !aiConfig.isSuccess
    ? 'unknown'
    : !translationRoute?.primary
      ? 'missing'
      : translationRoute.isEnabled === false
        ? 'disabled'
        : 'ready';
  const aiLocked = routeState === 'missing' || routeState === 'disabled';
  const [draft, setDraft] = useState<{
    settings: SeriesTranslationSettings;
    version: number | null;
  } | null>(null);
  const save = useMutation({
    mutationFn: (next: NonNullable<typeof draft>) =>
      seriesService.updateTranslationConfig(seriesId, next.settings, next.version),
    onSuccess: (value) => {
      queryClient.setQueryData(queryKey, value);
      setDraft(null);
    },
  });
  const settings = draft?.settings ?? config.data?.settings;
  const conflicted = isAxiosError(save.error) && save.error.response?.status === 409;
  const update = (patch: Partial<SeriesTranslationSettings>) => {
    if (!settings || !config.data) return;
    setDraft({
      settings: { ...settings, ...patch },
      version: draft ? draft.version : config.data.version,
    });
    save.reset();
  };
  const reload = () => {
    setDraft(null);
    save.reset();
    void config.refetch();
  };

  return (
    <Panel icon={Languages} title={t(`${key}.title`)} className='p-5'>
      {config.isPending && (
        <p role='status' className='text-xs text-studio-ink-subtle'>
          {t(`${key}.loading`)}
        </p>
      )}
      {config.isError && (
        <Alert tone='danger' title={t(`${key}.loadError`)}>
          <Button size='sm' variant='secondary' onClick={reload}>
            {t(`${key}.reload`)}
          </Button>
        </Alert>
      )}
      {settings && (
        <form
          className='space-y-4'
          onSubmit={(event) => {
            event.preventDefault();
            if (draft && !conflicted) save.mutate(draft);
          }}
        >
          <fieldset className='space-y-4' disabled={save.isPending || conflicted}>
            <div className='max-w-sm'>
              <Field label={t(`${key}.strategy`)}>
                <Select
                  value={settings.strategy}
                  onChange={(event) =>
                    update({ strategy: event.target.value as TranslationStrategy })
                  }
                >
                  {STRATEGIES.map((value) => (
                    <option key={value} value={value} disabled={value === 'Ai' && aiLocked}>
                      {value === 'Ai' && aiLocked
                        ? t(`${key}.strategyAiLocked`)
                        : t(`${key}.strategies.${value}`)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {routeState === 'ready' && translationRoute?.primary && (
              <p data-testid='series-translation-route' className='text-xs text-studio-ink-muted'>
                {t(`${key}.routeReady`, { name: translationRoute.primary.name })}
              </p>
            )}
            {aiLocked && (
              <Alert tone='warning' title={t(`${key}.route_${routeState}`)}>
                {settings.strategy === 'Ai' ? t(`${key}.routeLockedCurrentAi`) : undefined}
              </Alert>
            )}
            {settings.strategy === 'Ai' && (
              <>
                <div className='flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs font-medium text-studio-ink dark:text-stone-200'>
                  <label className='inline-flex items-center gap-2 cursor-pointer'>
                    <input
                      type='checkbox'
                      className='h-4 w-4 rounded-sm accent-orange-600 cursor-pointer'
                      checked={settings.useBibleContext}
                      onChange={(event) => update({ useBibleContext: event.target.checked })}
                    />
                    <span>{t(`${key}.context`)}</span>
                  </label>
                </div>
                <p className='text-xs text-studio-ink-subtle'>{t(`${key}.routeHint`)}</p>
              </>
            )}
          </fieldset>
          {conflicted && (
            <Alert tone='warning' title={t(`${key}.conflict`)}>
              <Button variant='secondary' size='sm' onClick={reload}>
                {t(`${key}.reload`)}
              </Button>
            </Alert>
          )}
          {save.isError && !conflicted && <Alert tone='danger' title={t(`${key}.saveError`)} />}
          {save.isSuccess && (
            <p role='status' className='text-xs font-medium text-emerald-700 dark:text-emerald-400'>
              {t(`${key}.saved`)}
            </p>
          )}
          <div className='flex flex-wrap gap-2 pt-1'>
            <Button
              type='submit'
              variant='primary'
              size='sm'
              disabled={!draft || conflicted}
              loading={save.isPending}
            >
              {t(`${key}.save`)}
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
