import React, { useState, useMemo } from 'react';
import { AlertCircle, FlaskConical, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  adminService,
  type AiCapability,
  type AiKeyDataUse,
  type AiProviderCredentialDto,
  type AiProviderType,
  type CreateAiProviderCredentialRequest,
} from '@/services/admin.service';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { Badge, Button, Card, Field, Modal, TableStateRow } from '@/shared/ui';
import { adminFieldClass, adminFocusRing, adminTable } from '../../components/adminUiStyles';
import { AI_IMAGE_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';

export type ShowToast = (m: string, t?: 'success' | 'warning' | 'error') => void;

const usesRoute = (p: AiProviderCredentialDto, capability: AiCapability) =>
  p.routeUses.some((u) => u.capability === capability);

const shownRouteUses = (p: AiProviderCredentialDto) =>
  AI_IMAGE_UI_ENABLED ? p.routeUses : p.routeUses.filter((u) => u.capability !== 'Image');

const DEFAULT_TEXT_MODEL: Record<AiProviderType, string> = {
  Gemini: 'gemini-3.8-flash',
  OpenAI: 'gpt-5.4-mini',
};

/** Model chữ cho chọn nhanh; model đầu là mặc định. "Model khác…" để gõ tên model chưa có trong danh sách. */
const TEXT_MODEL_OPTIONS: Record<AiProviderType, readonly string[]> = {
  Gemini: ['gemini-3.8-flash', 'gemini-3.1-pro-preview', 'gemini-2.5-flash', 'gemini-2.5-pro'],
  OpenAI: ['gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.4', 'gpt-4.1-mini'],
};

const CUSTOM_MODEL = '__custom__';

const DEFAULT_IMAGE_PLACEHOLDER: Record<AiProviderType, string> = {
  Gemini: 'gemini-2.5-flash-image',
  OpenAI: 'gpt-image-2',
};

/** API Cloudflare khai báo trước khi nền tảng chỉ còn Gemini/OpenAI: tuyến bỏ qua, Admin chỉ còn xoá được. */
const isLegacyProvider = (p: AiProviderCredentialDto) =>
  p.providerType !== 'Gemini' && p.providerType !== 'OpenAI';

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
  const [apiKey, setApiKey] = useState('');
  const [textModel, setTextModel] = useState(DEFAULT_TEXT_MODEL.Gemini);
  const [customTextModel, setCustomTextModel] = useState(false);
  const [imageModel, setImageModel] = useState('');
  const [imageFallbackModel, setImageFallbackModel] = useState('');
  const [dataUse, setDataUse] = useState<AiKeyDataUse>('Unknown');
  const [logRetentionDays, setLogRetentionDays] = useState('');
  const [isEnabled, setIsEnabled] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    apiKey?: string;
    textModel?: string;
    imageModel?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const openAdd = () => {
    setName('');
    setProviderType('Gemini');
    setApiKey('');
    setTextModel(DEFAULT_TEXT_MODEL.Gemini);
    setCustomTextModel(false);
    setImageModel('');
    setImageFallbackModel('');
    setDataUse('Unknown');
    setLogRetentionDays('');
    setIsEnabled(true);
    setFieldErrors({});
    setSubmitError(null);
    setModal({ kind: 'add' });
  };

  const openEdit = (item: AiProviderCredentialDto) => {
    setName(item.name);
    setProviderType(item.providerType === 'OpenAI' ? 'OpenAI' : 'Gemini');
    setApiKey('');
    setTextModel(item.textModel);
    setCustomTextModel(false);
    setImageModel(item.imageModel ?? '');
    setImageFallbackModel(item.imageFallbackModel ?? '');
    setDataUse(item.dataUse ?? 'Unknown');
    setLogRetentionDays(item.logRetentionDays != null ? String(item.logRetentionDays) : '');
    setIsEnabled(item.isEnabled);
    setFieldErrors({});
    setSubmitError(null);
    setModal({ kind: 'edit', item });
  };

  const textModelIsCustom =
    customTextModel || !TEXT_MODEL_OPTIONS[providerType].includes(textModel);

  const handleTypeChange = (next: AiProviderType) => {
    const prevDefaultText = DEFAULT_TEXT_MODEL[providerType];
    const prevDefaultImg = DEFAULT_IMAGE_PLACEHOLDER[providerType];
    setProviderType(next);
    if (!textModel.trim() || textModel === prevDefaultText) {
      setTextModel(DEFAULT_TEXT_MODEL[next]);
      setCustomTextModel(false);
    }
    if (imageModel === prevDefaultImg) setImageModel('');
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal || submitting) return;

    const errs: typeof fieldErrors = {};
    if (!name.trim() || name.trim().length > 100) {
      errs.name = t('admin.aiConfig.providers.validationName');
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
    if (
      AI_IMAGE_UI_ENABLED &&
      modal.kind === 'edit' &&
      usesRoute(modal.item, 'Image') &&
      !imageModel.trim()
    ) {
      errs.imageModel = t('admin.aiConfig.providers.validationRouteImageModelRequired');
    }
    setFieldErrors(errs);
    setSubmitError(null);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const cleanImage = imageModel.trim() || null;
      const cleanFallback = imageFallbackModel.trim() || null;
      const parsedRetention =
        logRetentionDays.trim() !== '' && Number.isFinite(Number(logRetentionDays))
          ? Math.max(0, Math.floor(Number(logRetentionDays)))
          : null;
      if (modal.kind === 'add') {
        const createPayload: CreateAiProviderCredentialRequest = {
          name: name.trim(),
          providerType,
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
      <Card
        radius='2xl'
        title={t('admin.aiConfig.providers.cardTitle')}
        bodyClassName='p-0'
        actions={
          <Button
            radius='xl'
            density='comfortable'
            variant='primary'
            size='sm'
            leadingIcon={<Plus className='w-4 h-4' />}
            onClick={openAdd}
          >
            {t('admin.aiConfig.providers.addButton')}
          </Button>
        }
      >
        <div className={adminTable.wrap}>
          <table className={adminTable.table}>
            <thead className={adminTable.thead}>
              <tr>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colName')}</th>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colType')}</th>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colKeyHint')}</th>
                <th className={adminTable.th}>
                  {t(
                    AI_IMAGE_UI_ENABLED
                      ? 'admin.aiConfig.providers.colModels'
                      : 'admin.aiConfig.providers.colTextModel',
                  )}
                </th>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colRoutes')}</th>
                <th className={adminTable.th}>{t('admin.aiConfig.providers.colStatus')}</th>
                <th className={`${adminTable.th} text-right`}>
                  {t('admin.aiConfig.providers.colActions')}
                </th>
              </tr>
            </thead>
            <tbody className={adminTable.tbody}>
              {loading ? (
                <TableStateRow
                  emptyTestId='admin-table-empty'
                  colSpan={COLS}
                  kind='loading'
                  message={t('admin.aiConfig.providers.loading')}
                />
              ) : error ? (
                <TableStateRow
                  emptyTestId='admin-table-empty'
                  colSpan={COLS}
                  kind='error'
                  message={t('admin.aiConfig.providers.loadError')}
                  action={
                    <Button radius='xl' density='comfortable' size='sm' onClick={onReload}>
                      {t('admin.aiConfig.providers.retry')}
                    </Button>
                  }
                />
              ) : providers.length === 0 ? (
                <TableStateRow
                  emptyTestId='admin-table-empty'
                  colSpan={COLS}
                  kind='empty'
                  message={t('admin.aiConfig.providers.empty')}
                />
              ) : (
                providers.map((p) => (
                  <tr key={p.id} className={adminTable.tr}>
                    <td className={adminTable.td}>
                      <div className='flex flex-wrap items-center gap-1.5'>
                        <span className='font-semibold text-studio-ink'>{p.name}</span>
                      </div>
                    </td>
                    <td className={adminTable.td}>
                      {isLegacyProvider(p) ? (
                        <Badge radius='md' wrap tone='warning'>
                          {p.providerType}
                        </Badge>
                      ) : (
                        <span className='text-studio-ink-muted'>{p.providerType}</span>
                      )}
                      {isLegacyProvider(p) && (
                        <div className='mt-1 text-xs text-studio-ink-subtle'>
                          {t('admin.aiConfig.providers.legacyProvider')}
                        </div>
                      )}
                    </td>
                    <td className={`${adminTable.td} font-mono text-xs whitespace-nowrap`}>
                      {p.keyHint || '—'}
                    </td>
                    <td className={adminTable.td}>
                      <div className='font-mono text-xs text-studio-ink'>{p.textModel}</div>
                      {AI_IMAGE_UI_ENABLED && (
                        <div className='font-mono text-xs text-studio-ink-subtle'>
                          {p.imageModel || t('admin.aiConfig.providers.imageDefault')}
                        </div>
                      )}
                    </td>
                    <td className={adminTable.td}>
                      {shownRouteUses(p).length === 0 ? (
                        <span className='text-xs text-studio-ink-subtle'>
                          {t('admin.aiConfig.providers.routesNone')}
                        </span>
                      ) : (
                        <div className='flex flex-col gap-0.5 text-studio-ink-muted'>
                          {shownRouteUses(p).map((u) => (
                            <span key={`${u.capability}-${u.isFallback}`}>
                              {t(
                                u.isFallback
                                  ? 'admin.aiConfig.providers.routeUseFallback'
                                  : 'admin.aiConfig.providers.routeUsePrimary',
                                {
                                  capability: t(`admin.aiConfig.routes.capability.${u.capability}`),
                                },
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className={adminTable.td}>
                      {p.keyDecryptable === false ? (
                        <Badge radius='md' wrap tone='danger'>
                          {t('admin.aiConfig.providers.statusKeyBroken')}
                        </Badge>
                      ) : (
                        <span
                          className={
                            p.isEnabled ? 'text-studio-ink-muted' : 'text-studio-ink-subtle'
                          }
                        >
                          {p.isEnabled
                            ? t('admin.aiConfig.providers.statusEnabled')
                            : t('admin.aiConfig.providers.statusDisabled')}
                        </span>
                      )}
                    </td>
                    <td className={`${adminTable.td} text-right whitespace-nowrap`}>
                      <div className='inline-flex items-center justify-end gap-1.5'>
                        <Button
                          radius='xl'
                          density='comfortable'
                          size='sm'
                          leadingIcon={<FlaskConical className='w-3.5 h-3.5' />}
                          loading={testingId === p.id}
                          disabled={!!testingId && testingId !== p.id}
                          onClick={() => handleTest(p)}
                        >
                          {t('admin.aiConfig.providers.testButton')}
                        </Button>
                        <Button
                          radius='xl'
                          density='comfortable'
                          size='sm'
                          leadingIcon={<Pencil className='w-3.5 h-3.5' />}
                          onClick={() => openEdit(p)}
                        >
                          {t('admin.aiConfig.providers.editButton')}
                        </Button>
                        <Button
                          radius='xl'
                          density='comfortable'
                          size='sm'
                          variant='danger'
                          leadingIcon={<Trash2 className='w-3.5 h-3.5' />}
                          disabled={p.routeUses.length > 0}
                          title={
                            p.routeUses.length > 0
                              ? t('admin.aiConfig.providers.deleteDisabledRouteHint')
                              : undefined
                          }
                          onClick={() => setDeleting(p)}
                        >
                          {t('admin.aiConfig.providers.deleteButton')}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {modal && (
        <Modal
          isOpen={true}
          className='pf-admin bg-studio-paper-card border-studio-line text-studio-ink-muted'
          title={
            modal.kind === 'add'
              ? t('admin.aiConfig.providers.modalAddTitle')
              : t('admin.aiConfig.providers.modalEditTitle')
          }
          size='lg'
          onClose={() => !submitting && setModal(null)}
          footer={
            <>
              <Button
                radius='xl'
                density='comfortable'
                onClick={() => setModal(null)}
                disabled={submitting}
              >
                {t('admin.aiConfig.providers.cancel')}
              </Button>
              <Button
                radius='xl'
                density='comfortable'
                type='submit'
                form='ai-provider-form'
                variant='primary'
                loading={submitting}
              >
                {t('admin.aiConfig.providers.save')}
              </Button>
            </>
          }
        >
          <form id='ai-provider-form' onSubmit={handleSubmitModal} noValidate className='space-y-4'>
            {submitError && (
              <div
                role='alert'
                className='flex items-start gap-2 rounded-xl border border-studio-danger/40 bg-studio-danger-soft px-3.5 py-2.5 text-sm text-studio-danger'
              >
                <AlertCircle className='w-4 h-4 mt-0.5 shrink-0' aria-hidden />
                <span>{submitError}</span>
              </div>
            )}

            <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
              <Field
                labelSize='sm'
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
              </Field>

              <Field
                labelSize='sm'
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
                  <option value='OpenAI'>OpenAI (ChatGPT)</option>
                </select>
              </Field>
            </div>

            <Field
              labelSize='sm'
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
            </Field>

            <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
              <Field
                labelSize='sm'
                label={t(
                  AI_IMAGE_UI_ENABLED
                    ? 'admin.aiConfig.providers.fieldTextModel'
                    : 'admin.aiConfig.providers.fieldModel',
                )}
                htmlFor='aip-text-model'
                required
                error={fieldErrors.textModel}
              >
                <select
                  id='aip-text-model'
                  value={textModelIsCustom ? CUSTOM_MODEL : textModel}
                  onChange={(e) => {
                    const custom = e.target.value === CUSTOM_MODEL;
                    setCustomTextModel(custom);
                    setTextModel(custom ? '' : e.target.value);
                  }}
                  className={cn(adminFieldClass, 'font-mono')}
                >
                  {TEXT_MODEL_OPTIONS[providerType].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                  <option value={CUSTOM_MODEL}>
                    {t('admin.aiConfig.providers.modelCustomOption')}
                  </option>
                </select>
                {textModelIsCustom && (
                  <input
                    type='text'
                    maxLength={200}
                    value={textModel}
                    onChange={(e) => setTextModel(e.target.value)}
                    placeholder={DEFAULT_TEXT_MODEL[providerType]}
                    aria-label={t('admin.aiConfig.providers.modelCustomLabel')}
                    className={cn(adminFieldClass, 'mt-2 font-mono')}
                  />
                )}
              </Field>

              {AI_IMAGE_UI_ENABLED && (
                <Field
                  labelSize='sm'
                  label={t('admin.aiConfig.providers.fieldImageModel')}
                  htmlFor='aip-image-model'
                  required={modal.kind === 'edit' && usesRoute(modal.item, 'Image')}
                  hint={t('admin.aiConfig.providers.fieldImageModelHint')}
                  error={fieldErrors.imageModel}
                >
                  <input
                    id='aip-image-model'
                    type='text'
                    maxLength={200}
                    value={imageModel}
                    onChange={(e) => setImageModel(e.target.value)}
                    placeholder={DEFAULT_IMAGE_PLACEHOLDER[providerType]}
                    className={cn(adminFieldClass, 'font-mono')}
                  />
                </Field>
              )}
            </div>

            {/* TASK-425.33 & TASK-425.34: Model dự phòng + Loại gói dữ liệu (NDA) + Số ngày lưu log */}
            <div
              className={cn(
                'grid grid-cols-1 gap-4',
                AI_IMAGE_UI_ENABLED ? 'md:grid-cols-3' : 'md:grid-cols-2',
              )}
            >
              {AI_IMAGE_UI_ENABLED && (
                <Field
                  labelSize='sm'
                  label={t('admin.aiConfig.providers.fieldImageFallbackModel')}
                  htmlFor='aip-image-fallback-model'
                  hint={t('admin.aiConfig.providers.fieldImageFallbackModelHint')}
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
                </Field>
              )}

              <Field
                labelSize='sm'
                label={t('admin.aiConfig.providers.fieldDataUse')}
                htmlFor='aip-data-use'
                hint={t('admin.aiConfig.providers.fieldDataUseHint')}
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
                  <option value='PaidNoTraining'>
                    {t('admin.aiConfig.providers.dataUsePaid')}
                  </option>
                </select>
              </Field>

              <Field
                labelSize='sm'
                label={t('admin.aiConfig.providers.fieldLogRetentionDays')}
                htmlFor='aip-log-retention-days'
                hint={t('admin.aiConfig.providers.fieldLogRetentionDaysHint')}
              >
                <input
                  id='aip-log-retention-days'
                  data-testid='aip-log-retention-days'
                  type='number'
                  min={0}
                  max={3650}
                  value={logRetentionDays}
                  onChange={(e) => setLogRetentionDays(e.target.value)}
                  placeholder={t('admin.aiConfig.providers.fieldLogRetentionDaysPlaceholder')}
                  className={adminFieldClass}
                />
              </Field>
            </div>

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
                      <span className='text-sm font-medium text-studio-ink-muted'>
                        {t('admin.aiConfig.providers.fieldEnabled')}
                      </span>
                    </label>
                    {lockDefaultEnabled && (
                      <p className='mt-1 text-xs text-studio-ink-subtle'>
                        {t('admin.aiConfig.providers.routeCannotDisableHint')}
                      </p>
                    )}
                  </div>
                );
              })()}
          </form>
        </Modal>
      )}

      {deleting && (
        <Modal
          isOpen={true}
          className='pf-admin bg-studio-paper-card border-studio-line text-studio-ink-muted'
          title={t('admin.aiConfig.providers.deleteModalTitle')}
          onClose={() => !deletingBusy && setDeleting(null)}
          footer={
            <>
              <Button
                radius='xl'
                density='comfortable'
                onClick={() => setDeleting(null)}
                disabled={deletingBusy}
              >
                {t('admin.aiConfig.providers.cancel')}
              </Button>
              <Button
                radius='xl'
                density='comfortable'
                variant='danger'
                loading={deletingBusy}
                onClick={handleConfirmDelete}
              >
                {t('admin.aiConfig.providers.deleteConfirmButton')}
              </Button>
            </>
          }
        >
          <p className='text-sm text-studio-ink-muted'>
            {t('admin.aiConfig.providers.deleteModalConfirm', { name: deleting.name })}
          </p>
        </Modal>
      )}
    </>
  );
};
