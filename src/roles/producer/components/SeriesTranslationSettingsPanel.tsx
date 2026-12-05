import { useState } from 'react';
import { isAxiosError } from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { seriesService, type SeriesTranslationSettings } from '@/services/series.service';
import type { TranslationProvider } from '@/services/quota.service';
import { Alert, Button } from '@/shared/ui';
import { Field, Input, Select } from '@/shared/ui/Field';
import { Panel } from '@/shared/ui/dashboard/Panel';

export function SeriesTranslationSettingsPanel({ seriesId }: { seriesId: string }) {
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
  const probe = useMutation({
    mutationFn: (provider: TranslationProvider) =>
      seriesService.testTranslationProvider(seriesId, provider),
  });
  const settings = draft?.settings ?? config.data?.settings;
  const providers = config.data?.availableProviders ?? [];
  const conflicted = isAxiosError(save.error) && save.error.response?.status === 409;
  const update = (patch: Partial<SeriesTranslationSettings>) => {
    if (!settings || !config.data) return;
    setDraft({
      settings: { ...settings, ...patch },
      version: draft ? draft.version : config.data.version,
    });
    save.reset();
    probe.reset();
  };
  const reload = () => {
    setDraft(null);
    save.reset();
    probe.reset();
    void config.refetch();
  };
  const primaryAvailable =
    settings?.primaryProvider != null && providers.includes(settings.primaryProvider);
  const valid =
    settings?.strategy === 'Manual' ||
    (primaryAvailable &&
      (!settings?.autoFallback ||
        (settings.fallbackProvider &&
          providers.includes(settings.fallbackProvider) &&
          settings.fallbackProvider !== settings.primaryProvider)));

  return (
    <Panel title={t(`${key}.title`)}>
      {config.isPending && <p role='status'>{t(`${key}.loading`)}</p>}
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
            if (draft && valid && !conflicted) save.mutate(draft);
          }}
        >
          <fieldset className='space-y-3' disabled={save.isPending || conflicted}>
            <Field label={t(`${key}.strategy`)}>
              <Select
                value={settings.strategy}
                onChange={(event) => {
                  const strategy = event.target.value as SeriesTranslationSettings['strategy'];
                  update(
                    strategy === 'Manual'
                      ? {
                          strategy,
                          primaryProvider: null,
                          fallbackProvider: null,
                          autoFallback: false,
                        }
                      : { strategy },
                  );
                }}
              >
                {(['Manual', 'Machine', 'Ai'] as const).map((value) => (
                  <option key={value} value={value}>
                    {t(`${key}.strategies.${value}`)}
                  </option>
                ))}
              </Select>
            </Field>
            {settings.strategy !== 'Manual' && (
              <>
                <Field label={t(`${key}.primary`)}>
                  <Select
                    value={primaryAvailable ? settings.primaryProvider! : ''}
                    onChange={(event) => {
                      const primaryProvider = (event.target.value ||
                        null) as TranslationProvider | null;
                      update({
                        primaryProvider,
                        fallbackProvider:
                          primaryProvider === settings.fallbackProvider
                            ? null
                            : settings.fallbackProvider,
                      });
                    }}
                  >
                    <option value=''>{t(`${key}.choose`)}</option>
                    {providers.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </Select>
                </Field>
                <label className='flex items-center gap-2'>
                  <input
                    type='checkbox'
                    checked={settings.autoFallback}
                    onChange={(event) => update({ autoFallback: event.target.checked })}
                  />
                  {t(`${key}.autoFallback`)}
                </label>
                {settings.autoFallback && (
                  <Field label={t(`${key}.fallback`)}>
                    <Select
                      value={
                        settings.fallbackProvider &&
                        providers.includes(settings.fallbackProvider) &&
                        settings.fallbackProvider !== settings.primaryProvider
                          ? settings.fallbackProvider
                          : ''
                      }
                      onChange={(event) =>
                        update({
                          fallbackProvider: (event.target.value ||
                            null) as TranslationProvider | null,
                        })
                      }
                    >
                      <option value=''>{t(`${key}.choose`)}</option>
                      {providers
                        .filter((id) => id !== settings.primaryProvider)
                        .map((id) => (
                          <option key={id} value={id}>
                            {id}
                          </option>
                        ))}
                    </Select>
                  </Field>
                )}
                <label className='flex items-center gap-2'>
                  <input
                    type='checkbox'
                    checked={settings.useBibleContext}
                    onChange={(event) => update({ useBibleContext: event.target.checked })}
                  />
                  {t(`${key}.context`)}
                </label>
                <label className='flex items-center gap-2'>
                  <input
                    type='checkbox'
                    checked={settings.enforceBalloonFit}
                    onChange={(event) => update({ enforceBalloonFit: event.target.checked })}
                  />
                  {t(`${key}.balloonFit`)}
                </label>
                <details className='space-y-2'>
                  <summary>{t(`${key}.advanced`)}</summary>
                  <div className='grid gap-2 sm:grid-cols-2'>
                    <Field label={t(`${key}.timeout`)}>
                      <Input
                        type='number'
                        required
                        min={1}
                        max={120}
                        value={settings.timeoutSeconds}
                        onChange={(event) => update({ timeoutSeconds: Number(event.target.value) })}
                      />
                    </Field>
                    <Field label={t(`${key}.retries`)}>
                      <Input
                        type='number'
                        required
                        min={0}
                        max={3}
                        value={settings.retries}
                        onChange={(event) => update({ retries: Number(event.target.value) })}
                      />
                    </Field>
                  </div>
                </details>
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
          {save.isSuccess && <p role='status'>{t(`${key}.saved`)}</p>}
          {probe.isError && <Alert tone='warning' title={t(`${key}.probeError`)} />}
          {probe.data && (
            <p role='status'>
              {t(`${key}.${probe.data.healthy ? 'probeOk' : 'probeError'}`, {
                ms: probe.data.latencyMs,
              })}
            </p>
          )}
          <div className='flex flex-wrap gap-2'>
            <Button
              type='submit'
              variant='primary'
              size='sm'
              disabled={!draft || !valid || conflicted}
              loading={save.isPending}
            >
              {t(`${key}.save`)}
            </Button>
            {settings.strategy !== 'Manual' && (
              <Button
                variant='secondary'
                size='sm'
                disabled={!primaryAvailable}
                loading={probe.isPending}
                onClick={() => settings.primaryProvider && probe.mutate(settings.primaryProvider)}
              >
                {t(`${key}.probe`)}
              </Button>
            )}
          </div>
        </form>
      )}
    </Panel>
  );
}
