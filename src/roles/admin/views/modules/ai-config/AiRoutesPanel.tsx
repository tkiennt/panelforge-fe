import { AlertTriangle } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import {
  adminService,
  AiRouteSaveError,
  type AiCapability,
  type AiProviderCredentialDto,
  type AiRouteDto,
} from '@/services/admin.service';
import { useTranslation } from '@/lib/i18n';
import { Badge, Button, Card, Field } from '@/shared/ui';
import { adminFieldClass } from '../../components/adminUiStyles';
import type { ShowToast } from './AiProvidersPanel';
import { AI_IMAGE_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';

const CAPABILITIES = (['Text', 'Image'] as AiCapability[]).filter(
  (capability) => AI_IMAGE_UI_ENABLED || capability !== 'Image',
);

/** Nền tảng chỉ dùng Gemini (chính) và OpenAI (dự phòng); API Cloudflare cũ không đặt vào tuyến được (plan 24). */
const ROUTE_PROVIDER_TYPES = new Set(['Gemini', 'OpenAI']);

/** API dùng được cho tuyến: đang bật, key giải mã được, đúng nhà cung cấp, có model đúng loại việc. Khớp kiểm tra 400 của BE. */
export function isEligibleForRoute(p: AiProviderCredentialDto, capability: AiCapability): boolean {
  if (!p.isEnabled || p.keyDecryptable === false || !ROUTE_PROVIDER_TYPES.has(p.providerType))
    return false;
  if (capability === 'Image') return !!p.imageModel?.trim();
  return !!p.textModel?.trim();
}

const RouteRow: React.FC<{
  route: AiRouteDto;
  providers: AiProviderCredentialDto[];
  onSaved: (next: AiRouteDto) => void;
  onConflict: () => void;
  showToast: ShowToast;
}> = ({ route, providers, onSaved, onConflict, showToast }) => {
  const { t, lang } = useTranslation();
  const capability = route.capability;
  const [primaryId, setPrimaryId] = useState(route.primary?.id ?? '');
  const [fallbackId, setFallbackId] = useState(route.fallback?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enabled = route.isEnabled !== false;

  useEffect(() => {
    setPrimaryId(route.primary?.id ?? '');
    setFallbackId(route.fallback?.id ?? '');
    setError(null);
  }, [route]);

  const eligible = providers.filter((p) => isEligibleForRoute(p, capability));
  const optionLabel = (p: AiProviderCredentialDto) => {
    const model = capability === 'Image' ? p.imageModel : p.textModel;
    return `${p.name} (${p.providerType}${model ? ` · ${model}` : ''})`;
  };
  // API đang trong tuyến mà không còn hợp lệ (bị tắt, hỏng key) vẫn hiện để Admin thấy và đổi.
  const staleOption = (id: string, name?: string) =>
    id && !eligible.some((p) => p.id === id) ? (
      <option value={id} disabled>
        {t('admin.aiConfig.routes.staleOption', { name: name ?? id })}
      </option>
    ) : null;

  const dirty =
    primaryId !== (route.primary?.id ?? '') || fallbackId !== (route.fallback?.id ?? '');

  const handleSave = async () => {
    if (saving) return;
    if (!primaryId) {
      setError(t('admin.aiConfig.routes.validationPrimary'));
      return;
    }
    if (fallbackId && fallbackId === primaryId) {
      setError(t('admin.aiConfig.routes.validationSame'));
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const next = await adminService.updateAiRoute(capability, {
        primaryCredentialId: primaryId,
        fallbackCredentialId: fallbackId || null,
        version: route.version ?? null,
      });
      onSaved(next);
      showToast(
        t('admin.aiConfig.routes.saveSuccess', {
          capability: t(`admin.aiConfig.routes.capability.${capability}`),
        }),
      );
    } catch (err) {
      if (err instanceof AiRouteSaveError && err.status === 409) {
        showToast(t('admin.aiConfig.routes.conflict'), 'warning');
        onConflict();
        return;
      }
      setError(err instanceof Error ? err.message : t('admin.aiConfig.routes.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (next: boolean) => {
    if (toggling) return;
    setToggling(true);
    setError(null);
    try {
      const saved = await adminService.setAiRouteEnabled(capability, {
        isEnabled: next,
        version: route.version ?? null,
      });
      onSaved(saved);
      showToast(t(next ? 'admin.aiConfig.routes.enabledOn' : 'admin.aiConfig.routes.enabledOff'));
    } catch (err) {
      if (err instanceof AiRouteSaveError && err.status === 409) {
        showToast(t('admin.aiConfig.routes.conflict'), 'warning');
        onConflict();
        return;
      }
      setError(err instanceof Error ? err.message : t('admin.aiConfig.routes.saveFailed'));
    } finally {
      setToggling(false);
    }
  };

  const fallbackNote =
    route.fallbackCount24h > 0 && route.lastFallbackAt
      ? t('admin.aiConfig.routes.fallbackUsed', {
          count: route.fallbackCount24h,
          at: new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'vi-VN', {
            dateStyle: 'short',
            timeStyle: 'short',
          }).format(new Date(route.lastFallbackAt)),
        })
      : t('admin.aiConfig.routes.fallbackNotUsed');

  const primarySelectId = `ai-route-${capability}-primary`;
  const fallbackSelectId = `ai-route-${capability}-fallback`;

  return (
    <li className='py-5 first:pt-0 last:pb-0' data-testid={`ai-route-${capability}`}>
      <div className='flex flex-wrap items-center gap-2'>
        <h3 className='text-sm font-semibold text-studio-ink'>
          {t(`admin.aiConfig.routes.capability.${capability}`)}
        </h3>
        {!route.primary && (
          <Badge radius='md' wrap tone='warning'>
            {t('admin.aiConfig.routes.notConfigured')}
          </Badge>
        )}
        {route.primary && !enabled && (
          <Badge radius='md' wrap tone='danger'>
            {t('admin.aiConfig.routes.disabledBadge')}
          </Badge>
        )}
      </div>
      <p className='mt-0.5 text-sm text-studio-ink-subtle'>
        {t(`admin.aiConfig.routes.capabilityHint.${capability}`)}
      </p>

      {capability === 'Image' && route.primary && (
        <label className='mt-3 flex items-start gap-3 cursor-pointer'>
          <input
            type='checkbox'
            checked={enabled}
            disabled={toggling}
            onChange={(e) => void handleToggle(e.target.checked)}
            className='mt-0.5 w-4 h-4 accent-[#F97316]'
          />
          <span>
            <span className='block text-sm font-medium text-studio-ink-muted'>
              {t('admin.aiConfig.routes.imageEnabledLabel')}
            </span>
            <span className='block text-xs text-studio-ink-subtle'>
              {t('admin.aiConfig.routes.imageEnabledHint')}
            </span>
          </span>
        </label>
      )}

      <div className='mt-3 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-4 items-end'>
        <Field
          labelSize='sm'
          label={t('admin.aiConfig.routes.primaryLabel')}
          htmlFor={primarySelectId}
          required
        >
          <select
            id={primarySelectId}
            value={primaryId}
            disabled={saving}
            onChange={(e) => setPrimaryId(e.target.value)}
            className={adminFieldClass}
          >
            <option value=''>{t('admin.aiConfig.routes.primaryNone')}</option>
            {staleOption(primaryId, route.primary?.name)}
            {eligible.map((p) => (
              <option key={p.id} value={p.id}>
                {optionLabel(p)}
              </option>
            ))}
          </select>
        </Field>
        <Field
          labelSize='sm'
          label={t('admin.aiConfig.routes.fallbackLabel')}
          htmlFor={fallbackSelectId}
        >
          <select
            id={fallbackSelectId}
            value={fallbackId}
            disabled={saving}
            onChange={(e) => setFallbackId(e.target.value)}
            className={adminFieldClass}
          >
            <option value=''>{t('admin.aiConfig.routes.fallbackNone')}</option>
            {staleOption(fallbackId, route.fallback?.name)}
            {eligible
              .filter((p) => p.id !== primaryId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {optionLabel(p)}
                </option>
              ))}
          </select>
        </Field>
        <Button
          radius='xl'
          density='comfortable'
          variant='primary'
          onClick={handleSave}
          loading={saving}
          disabled={!dirty}
        >
          {t('admin.aiConfig.routes.save')}
        </Button>
      </div>

      {error ? (
        <p role='alert' className='mt-2 text-xs text-studio-danger'>
          {error}
        </p>
      ) : (
        <p className='mt-2 text-xs text-studio-ink-subtle'>{fallbackNote}</p>
      )}
      {eligible.length === 0 && (
        <p className='mt-1 text-xs text-studio-ink-subtle'>
          {t(`admin.aiConfig.routes.noEligible.${capability}`)}
        </p>
      )}
    </li>
  );
};

/** Tuyến Chữ, Ảnh, Dịch của nền tảng: mỗi tuyến một API chính và tối đa một API dự phòng (plan 24). */
export const AiRoutesPanel: React.FC<{ showToast: ShowToast }> = ({ showToast }) => {
  const { t } = useTranslation();
  const [routes, setRoutes] = useState<AiRouteDto[]>([]);
  const [providers, setProviders] = useState<AiProviderCredentialDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [nextRoutes, nextProviders] = await Promise.all([
        adminService.getAiRoutes(),
        adminService.getAiProviders(),
      ]);
      setRoutes(nextRoutes);
      setProviders(nextProviders);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const routeFor = (capability: AiCapability): AiRouteDto =>
    routes.find((r) => r.capability === capability) ?? {
      capability,
      primary: null,
      fallback: null,
      fallbackCount24h: 0,
      version: null,
    };

  return (
    <Card radius='2xl' title={t('admin.aiConfig.routes.cardTitle')}>
      {loading ? (
        <p className='py-6 text-center text-sm text-studio-ink-subtle'>
          {t('admin.aiConfig.routes.loading')}
        </p>
      ) : error ? (
        <div className='flex flex-wrap items-center justify-between gap-3 text-sm text-studio-danger'>
          {t('admin.aiConfig.routes.loadError')}
          <Button radius='xl' density='comfortable' size='sm' onClick={load}>
            {t('admin.aiConfig.routes.retry')}
          </Button>
        </div>
      ) : (
        <>
          {!loading && CAPABILITIES.some((c) => !routeFor(c).primary) && (
            <p
              role='status'
              className='mb-4 flex items-center gap-2 rounded-xl border border-studio-warning-line bg-studio-warning-soft px-3.5 py-2.5 text-sm text-studio-warning'
            >
              <AlertTriangle className='size-4 shrink-0' aria-hidden />
              {t('admin.aiConfig.routes.missingRoutes', {
                names: CAPABILITIES.filter((c) => !routeFor(c).primary)
                  .map((c) => t(`admin.aiConfig.routes.capability.${c}`))
                  .join(', '),
              })}
            </p>
          )}
          <ul className='divide-y divide-studio-line'>
            {CAPABILITIES.map((c) => (
              <RouteRow
                key={c}
                route={routeFor(c)}
                providers={providers}
                showToast={showToast}
                onConflict={load}
                onSaved={(next) =>
                  setRoutes((prev) => [...prev.filter((r) => r.capability !== c), next])
                }
              />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
};
