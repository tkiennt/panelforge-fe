import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { AlertCircle, ChevronDown, FlaskConical, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  adminService,
  type AiCapability,
  type AiKeyDataUse,
  type AiProviderCredentialDto,
  type AiProviderModelDto,
  type AiProviderType,
  type CreateAiProviderCredentialRequest,
} from '@/services/admin.service';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminField,
  AdminModal,
  AdminTableState,
} from '../../components/AdminUi';
import { adminFieldClass, adminFocusRing, adminTable } from '../../components/adminUiStyles';

export type ShowToast = (m: string, t?: 'success' | 'warning' | 'error') => void;

const usesRoute = (p: AiProviderCredentialDto, capability: AiCapability) =>
  p.routeUses.some((u) => u.capability === capability);

const DEFAULT_TEXT_MODEL: Record<AiProviderType, string> = {
  Gemini: 'gemini-3.8-flash',
  Cloudflare: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  OpenAI: 'gpt-4.1-mini',
};

const DEFAULT_IMAGE_PLACEHOLDER: Record<AiProviderType, string> = {
  Gemini: 'gemini-2.5-flash-image',
  Cloudflare: '@cf/black-forest-labs/flux-1-schnell',
  OpenAI: '',
};

const ModelCostTag: React.FC<{ modelId: string }> = ({ modelId }) => {
  const { t } = useTranslation();
  const isFree = modelId.startsWith('@cf/');
  return (
    <AdminBadge tone={isFree ? 'success' : 'warning'} className='shrink-0 whitespace-nowrap'>
      {isFree
        ? t('admin.aiConfig.providers.modelBadgeFree')
        : t('admin.aiConfig.providers.modelBadgePaid')}
    </AdminBadge>
  );
};

const CloudflareModelPicker: React.FC<{
  id: string;
  value: string;
  options: AiProviderModelDto[];
  allowEmpty?: boolean;
  placeholder?: string;
  onChange: (next: string) => void;
}> = ({ id, value, options, allowEmpty, placeholder, onChange }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const matches = options.filter(
    (m) =>
      !q ||
      m.id.toLowerCase().includes(q) ||
      (m.description && m.description.toLowerCase().includes(q)),
  );
  const freeList = matches.filter((m) => m.free);
  const paidList = matches.filter((m) => !m.free);
  const trimmedCustom = query.trim();
  const hasExactMatch = options.some((m) => m.id === trimmedCustom);

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery('');
  };

  const renderGroup = (label: string, items: AiProviderModelDto[]) =>
    items.length > 0 ? (
      <div>
        <div className='px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-admin-muted bg-admin-subtle border-y border-admin-line'>
          {label}
        </div>
        {items.map((m) => (
          <button
            key={m.id}
            type='button'
            role='option'
            aria-selected={value === m.id}
            onClick={() => pick(m.id)}
            className={cn(
              'w-full text-left px-3 py-2 text-xs hover:bg-admin-hover transition-colors cursor-pointer',
              value === m.id && 'bg-admin-accent-soft',
            )}
          >
            <div className='flex items-center justify-between gap-2'>
              <span className='font-mono font-medium text-admin-ink-strong break-all'>{m.id}</span>
              <AdminBadge
                tone={m.free ? 'success' : 'warning'}
                className='shrink-0 whitespace-nowrap'
              >
                {m.free
                  ? t('admin.aiConfig.providers.modelBadgeFree')
                  : t('admin.aiConfig.providers.modelBadgePaid')}
              </AdminBadge>
            </div>
            {m.description && (
              <div className='mt-0.5 text-admin-muted line-clamp-1'>{m.description}</div>
            )}
          </button>
        ))}
      </div>
    ) : null;

  return (
    <div ref={wrapRef} className='relative'>
      <button
        id={id}
        type='button'
        role='combobox'
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          adminFieldClass,
          'flex items-center justify-between gap-2 text-left cursor-pointer',
        )}
      >
        <span className={cn('truncate font-mono text-xs', !value && 'text-admin-muted font-sans')}>
          {value || placeholder || t('admin.aiConfig.providers.modelClearImage')}
        </span>
        <ChevronDown className='w-4 h-4 shrink-0 text-admin-muted' aria-hidden />
      </button>

      {open && (
        <div className='absolute left-0 right-0 z-30 mt-1 rounded-xl border border-admin-line bg-admin-card shadow-lg overflow-hidden'>
          <div className='p-2 border-b border-admin-line flex items-center gap-2 bg-admin-field'>
            <Search className='w-4 h-4 text-admin-muted shrink-0' aria-hidden />
            <input
              type='text'
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('admin.aiConfig.providers.modelSearchPlaceholder')}
              className='w-full bg-transparent text-xs text-admin-ink focus:outline-none'
            />
          </div>
          <div role='listbox' className='max-h-60 overflow-y-auto'>
            {allowEmpty && !q && (
              <button
                type='button'
                role='option'
                aria-selected={value === ''}
                onClick={() => pick('')}
                className={cn(
                  'w-full text-left px-3 py-2 text-xs text-admin-muted hover:bg-admin-hover cursor-pointer',
                  value === '' && 'bg-admin-accent-soft text-admin-ink-strong font-medium',
                )}
              >
                {t('admin.aiConfig.providers.modelClearImage')}
              </button>
            )}
            {renderGroup(t('admin.aiConfig.providers.modelGroupFree'), freeList)}
            {renderGroup(t('admin.aiConfig.providers.modelGroupPaid'), paidList)}
            {freeList.length === 0 && paidList.length === 0 && (
              <div className='px-3 py-3 text-xs text-admin-muted text-center'>
                {t('admin.aiConfig.providers.modelNoMatch')}
              </div>
            )}
            {trimmedCustom && !hasExactMatch && (
              <button
                type='button'
                onClick={() => pick(trimmedCustom)}
                className='w-full text-left px-3 py-2 text-xs font-mono border-t border-admin-line text-admin-accent-text hover:bg-admin-hover cursor-pointer'
              >
                {t('admin.aiConfig.providers.modelUseCustom', { value: trimmedCustom })}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* API AI dùng chung của nền tảng: thêm, sửa, thử key, xoá. Tuyến đặt ở tab Tuyến & dự phòng. */
export const AiProvidersPanel: React.FC<{
  providers: AiProviderCredentialDto[];
  loading: boolean;
  error: boolean;
  onReload: () => void;
  onMutated: () => void;
  showToast: ShowToast;
}> = ({ providers, loading, error, onReload, onMutated, showToast }) => {
  const { t } = useTranslation();
  const [modal, setModal] = useState<
    { kind: 'add' } | { kind: 'edit'; item: AiProviderCredentialDto } | null
  >(null);
  const [deleting, setDeleting] = useState<AiProviderCredentialDto | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [providerType, setProviderType] = useState<AiProviderType>('Gemini');
  const [accountId, setAccountId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [textModel, setTextModel] = useState(DEFAULT_TEXT_MODEL.Gemini);
  const [imageModel, setImageModel] = useState('');
  const [imageFallbackModel, setImageFallbackModel] = useState('');
  const [dataUse, setDataUse] = useState<AiKeyDataUse>('Unknown');
  const [logRetentionDays, setLogRetentionDays] = useState('');
  const [isEnabled, setIsEnabled] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    accountId?: string;
    apiKey?: string;
    textModel?: string;
    imageModel?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [cfModels, setCfModels] = useState<AiProviderModelDto[]>([]);
  const [cfModelsLoading, setCfModelsLoading] = useState(false);
  const [cfModelsError, setCfModelsError] = useState(false);

  const loadCloudflareModels = useCallback(async (credentialId: string) => {
    if (!adminService.getAiProviderModels) return;
    setCfModelsLoading(true);
    setCfModelsError(false);
    try {
      const list = await adminService.getAiProviderModels(credentialId);
      setCfModels(list || []);
    } catch {
      setCfModels([]);
      setCfModelsError(true);
    } finally {
      setCfModelsLoading(false);
    }
  }, []);

  const openAdd = () => {
    setName('');
    setProviderType('Gemini');
    setAccountId('');
    setApiKey('');
    setTextModel(DEFAULT_TEXT_MODEL.Gemini);
    setImageModel('');
    setImageFallbackModel('');
    setDataUse('Unknown');
    setLogRetentionDays('');
    setIsEnabled(true);
    setFieldErrors({});
    setSubmitError(null);
    setCfModels([]);
    setCfModelsError(false);
    setModal({ kind: 'add' });
  };

  const openEdit = (item: AiProviderCredentialDto) => {
    const type =
      item.providerType === 'Cloudflare' || item.providerType === 'OpenAI'
        ? item.providerType
        : 'Gemini';
    setName(item.name);
    setProviderType(type);
    setAccountId(item.accountId ?? '');
    setApiKey('');
    setTextModel(item.textModel);
    setImageModel(item.imageModel ?? '');
    setImageFallbackModel(item.imageFallbackModel ?? '');
    setDataUse(item.dataUse ?? 'Unknown');
    setLogRetentionDays(item.logRetentionDays != null ? String(item.logRetentionDays) : '');
    setIsEnabled(item.isEnabled);
    setFieldErrors({});
    setSubmitError(null);
    setCfModels([]);
    setCfModelsError(false);
    setModal({ kind: 'edit', item });
    if (type === 'Cloudflare' && item.keyDecryptable !== false) {
      loadCloudflareModels(item.id);
    }
  };

  const handleTypeChange = (next: AiProviderType) => {
    const prevDefaultText = DEFAULT_TEXT_MODEL[providerType];
    const prevDefaultImg = DEFAULT_IMAGE_PLACEHOLDER[providerType];
    setProviderType(next);
    if (!textModel.trim() || textModel === prevDefaultText) {
      setTextModel(DEFAULT_TEXT_MODEL[next]);
    }
    if (next === 'OpenAI') {
      setImageModel('');
    } else if (next === 'Cloudflare' && (!imageModel.trim() || imageModel === prevDefaultImg)) {
      setImageModel(DEFAULT_IMAGE_PLACEHOLDER.Cloudflare);
    } else if (next === 'Gemini' && imageModel === DEFAULT_IMAGE_PLACEHOLDER.Cloudflare) {
      setImageModel('');
    }
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal || submitting) return;

    const errs: typeof fieldErrors = {};
    if (!name.trim() || name.trim().length > 100) {
      errs.name = t('admin.aiConfig.providers.validationName');
    }
    if (providerType === 'Cloudflare' && !accountId.trim()) {
      errs.accountId = t('admin.aiConfig.providers.validationAccountId');
    }
    const trimmedKey = apiKey.trim();
    if (modal.kind === 'add' && !trimmedKey) {
      errs.apiKey = t('admin.aiConfig.providers.validationApiKey');
    } else if (trimmedKey.startsWith('••••')) {
      errs.apiKey = t('admin.aiConfig.providers.validationMaskedKey');
    } else if (trimmedKey && (trimmedKey.length > 512 || !/^[\x21-\x7E]+$/.test(trimmedKey))) {
      errs.apiKey = t('admin.aiConfig.providers.validationInvalidKeyChars');
    }
    if (!textModel.trim() || textModel.trim().length > 200) {
      errs.textModel = t('admin.aiConfig.providers.validationTextModel');
    }
    if (modal.kind === 'edit' && usesRoute(modal.item, 'Image') && !imageModel.trim()) {
      errs.imageModel = t('admin.aiConfig.providers.validationRouteImageModelRequired');
    }
    setFieldErrors(errs);
    setSubmitError(null);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const cleanAccount = providerType === 'Cloudflare' ? accountId.trim() || null : null;
      // OpenAI chỉ dùng cho văn bản/dịch: không gửi model ảnh hay model ảnh dự phòng.
      const cleanImage = providerType === 'OpenAI' ? null : imageModel.trim() || null;
      const cleanFallback = providerType === 'OpenAI' ? null : imageFallbackModel.trim() || null;
      const parsedRetention =
        logRetentionDays.trim() !== '' && Number.isFinite(Number(logRetentionDays))
          ? Math.max(0, Math.floor(Number(logRetentionDays)))
          : null;
      if (modal.kind === 'add') {
        const createPayload: CreateAiProviderCredentialRequest = {
          name: name.trim(),
          providerType,
          accountId: cleanAccount,
          apiKey: apiKey.trim(),
          textModel: textModel.trim(),
          imageModel: cleanImage,
          ...(dataUse !== 'Unknown' ? { dataUse } : {}),
          ...(parsedRetention !== null ? { logRetentionDays: parsedRetention } : {}),
          ...(cleanFallback ? { imageFallbackModel: cleanFallback } : {}),
        };
        const created = await adminService.createAiProvider(createPayload);
        setApiKey('');
            setModal(null);

        showToast(t('admin.aiConfig.providers.createSuccess', { name: created.name }));
        onMutated();
      } else {
        const updated = await adminService.updateAiProvider(modal.item.id, {
          name: name.trim(),
          accountId: cleanAccount,
          apiKey: apiKey.trim() || null,
          textModel: textModel.trim(),
          imageModel: cleanImage,
          isEnabled,
          dataUse,
          logRetentionDays: parsedRetention,
          imageFallbackModel: cleanFallback,
        });
        setApiKey('');
        setModal(null);
        showToast(t('admin.aiConfig.providers.updateSuccess', { name: updated.name }));
        onMutated();
      }
    } catch (err: any) {
      setSubmitError(err.message || t('admin.aiConfig.providers.saveFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleTest = async (item: AiProviderCredentialDto) => {
    if (testingId) return;
    setTestingId(item.id);
    try {
      await adminService.testAiProvider(item.id);
      showToast(t('admin.aiConfig.providers.testSuccess', { name: item.name }));
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setTestingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleting || deletingBusy) return;
    setDeletingBusy(true);
    const target = deleting;
    try {
      await adminService.deleteAiProvider(target.id);
      setDeleting(null);
      showToast(t('admin.aiConfig.providers.deleteSuccess', { name: target.name }));
      onMutated();
    } catch (err: any) {
      setDeleting(null);
      showToast(err.message, 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  const COLS = 7;

  return (
    <>
      <AdminCard
        title={t('admin.aiConfig.providers.cardTitle')}
        description={t('admin.aiConfig.providers.cardDesc')}
        bodyClassName='p-0'
        actions={
          <AdminButton
            variant='primary'
            size='sm'
            icon={<Plus className='w-4 h-4' />}
            onClick={openAdd}
          >
            {t('admin.aiConfig.providers.addButton')}
          </AdminButton>
        }
      >
        <div className={adminTable.wrap}>
          <table className={adminTable.table}>
            <thead className={adminTable.thead}>
              <tr>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colName')}</th>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colType')}</th>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colKeyHint')}</th>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colModels')}</th>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colRoutes')}</th>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colStatus')}</th>
                <th className={`${adminTable.th} text-right`}>
                  {t('admin.aiConfig.providers.colActions')}
                </th>
              </tr>
            </thead>
            <tbody className={adminTable.tbody}>
              {loading ? (
                <AdminTableState
                  colSpan={COLS}
                  kind='loading'
                  message={t('admin.aiConfig.providers.loading')}
                />
              ) : error ? (
                <AdminTableState
                  colSpan={COLS}
                  kind='error'
                  message={t('admin.aiConfig.providers.loadError')}
                  action={
                    <AdminButton size='sm' onClick={onReload}>
                      {t('admin.aiConfig.providers.retry')}
                    </AdminButton>
                  }
                />
              ) : providers.length === 0 ? (
                <AdminTableState
                  colSpan={COLS}
                  kind='empty'
                  message={t('admin.aiConfig.providers.empty')}
                />
              ) : (
                providers.map((p) => (
                  <tr key={p.id} className={adminTable.tr}>
                    <td className={adminTable.td}>
                      <div className='flex flex-wrap items-center gap-1.5'>
                        <span className='font-semibold text-admin-ink-strong'>{p.name}</span>
                      </div>
                    </td>
                    <td className={adminTable.td}>
                      <AdminBadge tone={p.providerType === 'Cloudflare' ? 'info' : 'accent'}>
                        {p.providerType}
                      </AdminBadge>
                      {p.accountId && (
                        <div
                          className='mt-1 text-xs text-admin-muted font-mono truncate max-w-[160px]'
                          title={p.accountId}
                        >
                          {p.accountId}
                        </div>
                      )}
                    </td>
                    <td className={`${adminTable.td} font-mono text-xs whitespace-nowrap`}>
                      {p.keyHint || '—'}
                    </td>
                    <td className={adminTable.td}>
                      <div className='font-mono text-xs text-admin-ink-strong'>{p.textModel}</div>
                      <div className='font-mono text-xs text-admin-muted'>
                        {p.imageModel || t('admin.aiConfig.providers.imageDefault')}
                      </div>
                    </td>
                    <td className={adminTable.td}>
                      {p.routeUses.length === 0 ? (
                        <span className='text-xs text-admin-muted'>
                          {t('admin.aiConfig.providers.routesNone')}
                        </span>
                      ) : (
                        <div className='flex flex-wrap gap-1'>
                          {p.routeUses.map((u) => (
                            <AdminBadge key={`${u.capability}-${u.isFallback}`} tone='neutral'>
                              {t(
                                u.isFallback
                                  ? 'admin.aiConfig.providers.routeUseFallback'
                                  : 'admin.aiConfig.providers.routeUsePrimary',
                                { capability: t(`admin.aiConfig.routes.capability.${u.capability}`) },
                              )}
                            </AdminBadge>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className={adminTable.td}>
                      {p.keyDecryptable === false ? (
                        <AdminBadge tone='danger'>
                          {t('admin.aiConfig.providers.statusKeyBroken')}
                        </AdminBadge>
                      ) : (
                        <AdminBadge tone={p.isEnabled ? 'success' : 'neutral'}>
                          {p.isEnabled
                            ? t('admin.aiConfig.providers.statusEnabled')
                            : t('admin.aiConfig.providers.statusDisabled')}
                        </AdminBadge>
                      )}
                    </td>
                    <td className={`${adminTable.td} text-right whitespace-nowrap`}>
                      <div className='inline-flex items-center justify-end gap-1.5'>
                        <AdminButton
                          size='sm'
                          icon={<FlaskConical className='w-3.5 h-3.5' />}
                          isLoading={testingId === p.id}
                          disabled={!!testingId && testingId !== p.id}
                          onClick={() => handleTest(p)}
                        >
                          {t('admin.aiConfig.providers.testButton')}
                        </AdminButton>
                        <AdminButton
                          size='sm'
                          icon={<Pencil className='w-3.5 h-3.5' />}
                          onClick={() => openEdit(p)}
                        >
                          {t('admin.aiConfig.providers.editButton')}
                        </AdminButton>
                        <AdminButton
                          size='sm'
                          variant='danger'
                          icon={<Trash2 className='w-3.5 h-3.5' />}
                          disabled={p.routeUses.length > 0}
                          title={
                            p.routeUses.length > 0
                              ? t('admin.aiConfig.providers.deleteDisabledRouteHint')
                              : undefined
                          }
                          onClick={() => setDeleting(p)}
                        >
                          {t('admin.aiConfig.providers.deleteButton')}
                        </AdminButton>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminCard>

      {modal && (
        <AdminModal
          title={
            modal.kind === 'add'
              ? t('admin.aiConfig.providers.modalAddTitle')
              : t('admin.aiConfig.providers.modalEditTitle')
          }
          size='lg'
          onClose={() => !submitting && setModal(null)}
          footer={
            <>
              <AdminButton onClick={() => setModal(null)} disabled={submitting}>
                {t('admin.aiConfig.providers.cancel')}
              </AdminButton>
              <AdminButton
                type='submit'
                form='ai-provider-form'
                variant='primary'
                isLoading={submitting}
              >
                {t('admin.aiConfig.providers.save')}
              </AdminButton>
            </>
          }
        >
          <form id='ai-provider-form' onSubmit={handleSubmitModal} noValidate className='space-y-4'>
            {submitError && (
              <div
                role='alert'
                className='flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700'
              >
                <AlertCircle className='w-4 h-4 mt-0.5 shrink-0' aria-hidden />
                <span>{submitError}</span>
              </div>
            )}

            <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
              <AdminField
                label={t('admin.aiConfig.providers.fieldName')}
                htmlFor='aip-name'
                required
                error={fieldErrors.name}
              >
                <input
                  id='aip-name'
                  type='text'
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('admin.aiConfig.providers.fieldNamePlaceholder')}
                  className={adminFieldClass}
                />
              </AdminField>

              <AdminField
                label={t('admin.aiConfig.providers.fieldType')}
                htmlFor='aip-type'
                required
                hint={
                  modal.kind === 'edit' ? t('admin.aiConfig.providers.fieldTypeLockedHint') : null
                }
              >
                <select
                  id='aip-type'
                  value={providerType}
                  disabled={modal.kind === 'edit'}
                  onChange={(e) => handleTypeChange(e.target.value as AiProviderType)}
                  className={adminFieldClass}
                >
                  <option value='Gemini'>Gemini</option>
                  <option value='Cloudflare'>Cloudflare</option>
                  <option value='OpenAI'>OpenAI (ChatGPT)</option>
                </select>
              </AdminField>
            </div>

            {providerType === 'Cloudflare' && (
              <AdminField
                label={t('admin.aiConfig.providers.fieldAccountId')}
                htmlFor='aip-account-id'
                required
                hint={t('admin.aiConfig.providers.fieldAccountIdHint')}
                error={fieldErrors.accountId}
              >
                <input
                  id='aip-account-id'
                  type='text'
                  maxLength={100}
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className={cn(adminFieldClass, 'font-mono')}
                />
              </AdminField>
            )}

            <AdminField
              label={t('admin.aiConfig.providers.fieldApiKey')}
              htmlFor='aip-api-key'
              required={modal.kind === 'add'}
              hint={
                modal.kind === 'add'
                  ? t('admin.aiConfig.providers.fieldApiKeyCreateHint')
                  : modal.item.keyDecryptable === false
                    ? t('admin.aiConfig.providers.fieldApiKeyBrokenHint')
                    : t('admin.aiConfig.providers.fieldApiKeyEditHint', {
                        hint: modal.item.keyHint || '••••',
                      })
              }
              error={fieldErrors.apiKey}
            >
              <input
                id='aip-api-key'
                type='password'
                autoComplete='off'
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={modal.kind === 'edit' ? modal.item.keyHint || '••••••••' : undefined}
                className={cn(adminFieldClass, 'font-mono')}
              />
            </AdminField>

            {modal.kind === 'edit' && providerType === 'Cloudflare' && cfModelsLoading && (
              <p className='text-xs text-admin-muted'>
                {t('admin.aiConfig.providers.modelLoading')}
              </p>
            )}

            {modal.kind === 'edit' && providerType === 'Cloudflare' && cfModelsError && (
              <p className='text-xs text-amber-800'>
                {t('admin.aiConfig.providers.modelLoadFallback')}
              </p>
            )}

            <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
              <AdminField
                label={t('admin.aiConfig.providers.fieldTextModel')}
                htmlFor='aip-text-model'
                required
                error={fieldErrors.textModel}
              >
                {modal.kind === 'edit' &&
                providerType === 'Cloudflare' &&
                !cfModelsLoading &&
                !cfModelsError &&
                cfModels.some((m) => m.kind === 'text') ? (
                  <CloudflareModelPicker
                    id='aip-text-model'
                    value={textModel}
                    options={cfModels.filter((m) => m.kind === 'text')}
                    placeholder={DEFAULT_TEXT_MODEL.Cloudflare}
                    onChange={setTextModel}
                  />
                ) : (
                  <input
                    id='aip-text-model'
                    type='text'
                    maxLength={200}
                    value={textModel}
                    onChange={(e) => setTextModel(e.target.value)}
                    placeholder={DEFAULT_TEXT_MODEL[providerType]}
                    className={cn(adminFieldClass, 'font-mono')}
                  />
                )}
              </AdminField>

              {providerType !== 'OpenAI' && (
                <AdminField
                  label={t('admin.aiConfig.providers.fieldImageModel')}
                  htmlFor='aip-image-model'
                  required={modal.kind === 'edit' && usesRoute(modal.item, 'Image')}
                  hint={t('admin.aiConfig.providers.fieldImageModelHint')}
                  error={fieldErrors.imageModel}
                >
                  {modal.kind === 'edit' &&
                  providerType === 'Cloudflare' &&
                  !cfModelsLoading &&
                  !cfModelsError &&
                  cfModels.some((m) => m.kind === 'image') ? (
                    <CloudflareModelPicker
                      id='aip-image-model'
                      value={imageModel}
                      allowEmpty={!usesRoute(modal.item, 'Image')}
                      options={cfModels.filter((m) => m.kind === 'image')}
                      placeholder={DEFAULT_IMAGE_PLACEHOLDER.Cloudflare}
                      onChange={setImageModel}
                    />
                  ) : (
                    <input
                      id='aip-image-model'
                      type='text'
                      maxLength={200}
                      value={imageModel}
                      onChange={(e) => setImageModel(e.target.value)}
                      placeholder={DEFAULT_IMAGE_PLACEHOLDER[providerType]}
                      className={cn(adminFieldClass, 'font-mono')}
                    />
                  )}
                </AdminField>
              )}
            </div>

            {/* TASK-425.33 & TASK-425.34: Model dự phòng + Loại gói dữ liệu (NDA) + Số ngày lưu log */}
            <div className='grid grid-cols-1 md:grid-cols-3 gap-4'>
              <AdminField
                label='Model ảnh dự phòng'
                htmlFor='aip-image-fallback-model'
                hint='Cùng nhà cung cấp; bỏ trống khi sửa sẽ xoá model dự phòng.'
              >
                <input
                  id='aip-image-fallback-model'
                  data-testid='aip-image-fallback-model'
                  type='text'
                  maxLength={200}
                  value={imageFallbackModel}
                  onChange={(e) => setImageFallbackModel(e.target.value)}
                  placeholder={t('admin.optionalPlaceholder')}
                  className={cn(adminFieldClass, 'font-mono')}
                />
              </AdminField>

              <AdminField
                label='Loại gói dữ liệu (NDA)'
                htmlFor='aip-data-use'
                hint='Hiển thị cạnh công tắc AI của Series để Producer nắm trước khi bật.'
              >
                <select
                  id='aip-data-use'
                  data-testid='aip-data-use'
                  value={dataUse}
                  onChange={(e) =>
                    setDataUse(e.target.value as 'Unknown' | 'FreeMayTrain' | 'PaidNoTraining')
                  }
                  className={adminFieldClass}
                >
                  <option value='Unknown'>{t('admin.aiConfig.providers.dataUseUnknown')}</option>
                  <option value='FreeMayTrain'>{t('admin.aiConfig.providers.dataUseFree')}</option>
                  <option value='PaidNoTraining'>{t('admin.aiConfig.providers.dataUsePaid')}</option>
                </select>
              </AdminField>

              <AdminField
                label='Số ngày lưu log'
                htmlFor='aip-log-retention-days'
                hint='Số ngày nhà cung cấp lưu log; để trống nếu chưa rõ.'
              >
                <input
                  id='aip-log-retention-days'
                  data-testid='aip-log-retention-days'
                  type='number'
                  min={0}
                  max={3650}
                  value={logRetentionDays}
                  onChange={(e) => setLogRetentionDays(e.target.value)}
                  placeholder='VD: 30'
                  className={adminFieldClass}
                />
              </AdminField>
            </div>

            {providerType === 'Cloudflare' && (
              <div className='space-y-1 text-xs text-admin-muted'>
                {modal.kind === 'add' && <p>{t('admin.aiConfig.providers.cfAddDefaultNote')}</p>}
                <p>{t('admin.aiConfig.providers.cfNeuronNote')}</p>
              </div>
            )}

            {modal.kind === 'edit' &&
              (() => {
                const lockDefaultEnabled = modal.item.isEnabled && modal.item.routeUses.length > 0;
                return (
                  <div>
                    <label
                      className={cn(
                        'flex items-center gap-3 pt-1',
                        lockDefaultEnabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer',
                      )}
                    >
                      <input
                        type='checkbox'
                        checked={isEnabled}
                        disabled={lockDefaultEnabled}
                        onChange={(e) => setIsEnabled(e.target.checked)}
                        className='w-4 h-4 accent-[#F97316]'
                      />
                      <span className='text-sm font-medium text-admin-ink'>
                        {t('admin.aiConfig.providers.fieldEnabled')}
                      </span>
                    </label>
                    {lockDefaultEnabled && (
                      <p className='mt-1 text-xs text-admin-muted'>
                        {t('admin.aiConfig.providers.routeCannotDisableHint')}
                      </p>
                    )}
                  </div>
                );
              })()}
          </form>
        </AdminModal>
      )}

      {deleting && (
        <AdminModal
          title={t('admin.aiConfig.providers.deleteModalTitle')}
          onClose={() => !deletingBusy && setDeleting(null)}
          footer={
            <>
              <AdminButton onClick={() => setDeleting(null)} disabled={deletingBusy}>
                {t('admin.aiConfig.providers.cancel')}
              </AdminButton>
              <AdminButton variant='danger' isLoading={deletingBusy} onClick={handleConfirmDelete}>
                {t('admin.aiConfig.providers.deleteConfirmButton')}
              </AdminButton>
            </>
          }
        >
          <p className='text-sm text-admin-ink'>
            {t('admin.aiConfig.providers.deleteModalConfirm', { name: deleting.name })}
          </p>
        </AdminModal>
      )}
    </>
  );
};
