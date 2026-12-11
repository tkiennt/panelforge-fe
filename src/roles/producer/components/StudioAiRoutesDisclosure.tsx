import { useTranslation } from '@/lib/i18n';
import type { AiRouteApiDto, AiRouteDto } from '@/services/admin.service';
import { Badge } from '@/shared/ui';
import { AI_IMAGE_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';

const ORDER = (['Text', 'Image', 'Translation'] as const).filter(
  (capability) => AI_IMAGE_UI_ENABLED || capability !== 'Image',
);

const dataUseTone = (api: AiRouteApiDto) =>
  api.dataUse === 'PaidNoTraining'
    ? 'success'
    : api.dataUse === 'FreeMayTrain'
      ? 'warning'
      : 'neutral';

/**
 * Plan 24 quy tắc 11: lượt gọi có thể đi qua API dự phòng, nên Producer thấy khai báo dữ liệu
 * của cả API chính và dự phòng ở từng tuyến. Chỉ đọc, Admin đặt tuyến.
 */
export function StudioAiRoutesDisclosure({ routes }: { routes: AiRouteDto[] | undefined }) {
  const { t } = useTranslation('workspace');
  const key = 'producer.settings.aiImage.routes';

  const apiLine = (api: AiRouteApiDto, fallback: boolean) => (
    <li key={`${api.id}-${fallback}`} className='flex flex-wrap items-center gap-2'>
      <span className='text-studio-ink'>
        {t(fallback ? `${key}.fallback` : `${key}.primary`, { name: api.name })}
      </span>
      <span className='text-xs font-medium text-studio-ink-muted'>
        {api.dataUse === 'PaidNoTraining'
          ? t('producer.settings.aiImage.keyPaidNoTraining')
          : api.dataUse === 'FreeMayTrain'
            ? t('producer.settings.aiImage.keyFreeMayTrain')
            : t('producer.settings.aiImage.keyUndeclared')}
      </span>
      {api.logRetentionDays != null && (
        <span className='text-studio-ink-subtle'>
          {t('producer.settings.aiImage.logRetention', { days: api.logRetentionDays })}
        </span>
      )}
    </li>
  );

  return (
    <div
      data-testid='studio-ai-routes'
      className='space-y-2 rounded-lg border border-studio-line-soft bg-studio-paper-warm px-3 py-2 text-xs text-studio-ink-muted'
    >
      <p className='font-semibold text-studio-ink'>{t(`${key}.title`)}</p>
      <dl className='space-y-2'>
        {ORDER.map((capability) => {
          const route = routes?.find((r) => r.capability === capability);
          return (
            <div key={capability}>
              <dt className='font-medium text-studio-ink'>
                {t(`${key}.capability.${capability}`)}
              </dt>
              <dd>
                {route?.primary ? (
                  <ul className='space-y-1'>
                    {apiLine(route.primary, false)}
                    {route.fallback && apiLine(route.fallback, true)}
                  </ul>
                ) : (
                  <span className='text-studio-ink-subtle'>{t(`${key}.notConfigured`)}</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
