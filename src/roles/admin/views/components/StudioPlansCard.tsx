import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Star } from 'lucide-react';
import {
  adminService,
  type AdminStudioPlanDto,
  type AdminStudioPlansDto,
  type SaveStudioPlanRequest,
  type StudioPlanKind,
} from '@/services/admin.service';
import { formatBytes } from '@/services/quota.service';
import { useTranslation } from '@/lib/i18n';
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminField,
  AdminModal,
  AdminTableState,
} from './AdminUi';
import { adminFieldClass, adminTable } from './adminUiStyles';

const QUERY_KEY = ['adminStudioPlans'];
const GB = 1024 ** 3;
const MILLION = 1_000_000;
const KINDS: StudioPlanKind[] = ['OpenStudio', 'TopUp'];

interface Draft {
  kind: StudioPlanKind;
  name: string;
  description: string;
  priceVnd: string;
  storageGb: string;
  tokenMillions: string;
  maxStudios: string;
  sortOrder: string;
  isHighlighted: boolean;
  isActive: boolean;
}

const toDraft = (plan: AdminStudioPlanDto | null, kind: StudioPlanKind): Draft => ({
  kind: plan?.kind ?? kind,
  name: plan?.name ?? '',
  description: plan?.description ?? '',
  priceVnd: plan ? String(plan.priceVnd) : '',
  storageGb: plan ? String(Math.round((plan.storageBytes / GB) * 100) / 100) : '',
  tokenMillions: plan ? String(plan.aiTokens / MILLION) : '',
  maxStudios: plan?.maxStudios != null ? String(plan.maxStudios) : '1',
  sortOrder: plan ? String(plan.sortOrder) : '',
  isHighlighted: plan?.isHighlighted ?? false,
  isActive: plan?.isActive ?? true,
});

/**
 * Danh mục gói Studio (D13, OPS-43): Admin tạo, sửa, ẩn hai loại gói, mỗi lần lưu có audit.
 * Gói mở Studio có số Studio tối đa và được giá 0đ (gói Miễn phí, mỗi tài khoản nhận một lần);
 * gói mua thêm cộng token AI kịch bản và dung lượng vào kho. Admin chỉ đặt giá bán, không cấp tài nguyên cho ai (C7).
 */
export const StudioPlansCard: React.FC<{
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}> = ({ onSaved, onError }) => {
  const { t, lang } = useTranslation();
  const queryClient = useQueryClient();
  const money = useMemo(
    () =>
      new Intl.NumberFormat(lang, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }),
    [lang],
  );
  const count = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: adminService.getStudioPlans,
  });

  // null = đóng; { plan: null } = tạo mới
  const [editing, setEditing] = useState<{ plan: AdminStudioPlanDto | null } | null>(null);
  const [draft, setDraft] = useState<Draft>(toDraft(null, 'OpenStudio'));

  const save = useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: SaveStudioPlanRequest }) =>
      adminService.saveStudioPlan(id, body),
    onSuccess: (next: AdminStudioPlansDto, { body }) => {
      queryClient.setQueryData(QUERY_KEY, next);
      setEditing(null);
      onSaved(t('admin.studioPlans.saved', { name: body.name }));
    },
    onError: (err: Error) => onError(err.message),
  });

  const open = (plan: AdminStudioPlanDto | null, kind: StudioPlanKind) => {
    setDraft(toDraft(plan, kind));
    setEditing({ plan });
  };

  const minPrice = data?.minPriceVnd ?? 1000;
  const maxPrice = data?.maxPriceVnd ?? 50_000_000;
  const nameMax = data?.nameMaxLength ?? 80;
  const descMax = data?.descriptionMaxLength ?? 500;
  const studiosMax = data?.maxStudiosLimit ?? 100;

  const isOpenStudio = draft.kind === 'OpenStudio';
  const price = Number(draft.priceVnd);
  const storageGb = Number(draft.storageGb || 0);
  const tokenMillions = Number(draft.tokenMillions || 0);
  const maxStudios = Number(draft.maxStudios);
  const errors = {
    name: draft.name.trim() === '' || draft.name.trim().length > nameMax,
    price:
      draft.priceVnd === '' ||
      !Number.isInteger(price) ||
      !((isOpenStudio && price === 0) || (price >= minPrice && price <= maxPrice)),
    resources: !(storageGb >= 0 && tokenMillions >= 0) || storageGb + tokenMillions <= 0,
    studios:
      isOpenStudio &&
      !(Number.isInteger(maxStudios) && maxStudios >= 1 && maxStudios <= studiosMax),
    description: draft.description.trim().length > descMax,
  };
  const valid = !Object.values(errors).some(Boolean);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || !editing) return;
    save.mutate({
      id: editing.plan?.id ?? null,
      body: {
        kind: draft.kind,
        maxStudios: isOpenStudio ? maxStudios : null,
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        priceVnd: price,
        storageBytes: Math.round(storageGb * GB),
        aiTokens: Math.round(tokenMillions * MILLION),
        isHighlighted: draft.isHighlighted,
        sortOrder: Number.parseInt(draft.sortOrder || '0', 10) || 0,
        isActive: draft.isActive,
      },
    });
  };

  const plans = data?.plans ?? [];
  const kindKey = (kind: StudioPlanKind) => (kind === 'OpenStudio' ? 'openStudio' : 'topUp');

  const renderSection = (kind: StudioPlanKind) => {
    const rows = plans.filter((p) => p.kind === kind);
    const key = kindKey(kind);
    return (
      <section key={kind} aria-labelledby={`studio-plans-${key}`}>
        <div className='flex flex-wrap items-start justify-between gap-3 px-5 py-4'>
          <div className='min-w-0'>
            <h3 id={`studio-plans-${key}`} className='text-sm font-semibold text-admin-ink-strong'>
              {t(`admin.studioPlans.${key}.title`)}
            </h3>
            <p className='mt-0.5 max-w-2xl text-xs text-admin-muted'>
              {t(`admin.studioPlans.${key}.hint`)}
            </p>
          </div>
          <AdminButton
            size='sm'
            variant={kind === 'OpenStudio' ? 'primary' : 'secondary'}
            icon={<Plus className='w-3.5 h-3.5' />}
            onClick={() => open(null, kind)}
            disabled={isLoading}
          >
            {t(`admin.studioPlans.${key}.add`)}
          </AdminButton>
        </div>
        <div className={adminTable.wrap}>
          <table className={adminTable.table}>
            <thead className={adminTable.thead}>
              <tr>
                <th className={adminTable.th}>{t('admin.studioPlans.colName')}</th>
                <th className={adminTable.th}>{t('admin.studioPlans.colPrice')}</th>
                <th className={adminTable.th}>{t('admin.studioPlans.colResources')}</th>
                <th className={adminTable.th}>{t('admin.studioPlans.colStatus')}</th>
                <th className={adminTable.th}>{t('admin.studioPlans.colSold')}</th>
                <th className={adminTable.th}>
                  <span className='sr-only'>{t('admin.studioPlans.edit')}</span>
                </th>
              </tr>
            </thead>
            <tbody className={adminTable.tbody}>
              {isLoading ? (
                <AdminTableState
                  colSpan={6}
                  kind='loading'
                  message={t('admin.studioPlans.loading')}
                />
              ) : isError ? (
                <AdminTableState colSpan={6} kind='error' message={(error as Error).message} />
              ) : rows.length === 0 ? (
                <AdminTableState
                  colSpan={6}
                  kind='empty'
                  message={t(`admin.studioPlans.${key}.empty`)}
                  hint={t(`admin.studioPlans.${key}.emptyHint`)}
                />
              ) : (
                rows.map((plan) => (
                  <tr key={plan.id} className={adminTable.tr}>
                    <td className={adminTable.td}>
                      <div className='flex items-center gap-1.5 font-semibold text-admin-ink-strong'>
                        {plan.name}
                        {plan.isHighlighted && (
                          <Star
                            className='w-3.5 h-3.5 fill-amber-400 text-amber-500'
                            aria-label={t('admin.studioPlans.highlighted')}
                          />
                        )}
                      </div>
                      {plan.description && (
                        <p className='mt-0.5 max-w-sm text-xs text-admin-muted line-clamp-2'>
                          {plan.description}
                        </p>
                      )}
                    </td>
                    <td className={`${adminTable.td} font-mono tabular-nums`}>
                      {plan.priceVnd === 0
                        ? t('admin.studioPlans.free')
                        : money.format(plan.priceVnd)}
                    </td>
                    <td className={`${adminTable.td} text-xs`}>
                      {plan.maxStudios != null && (
                        <div className='font-semibold text-admin-ink'>
                          {t('admin.studioPlans.studios', { count: plan.maxStudios })}
                        </div>
                      )}
                      <div>{formatBytes(plan.storageBytes, lang)}</div>
                      <div className='text-admin-muted'>
                        {t('admin.studioPlans.tokens', { amount: count.format(plan.aiTokens) })}
                      </div>
                    </td>
                    <td className={adminTable.td}>
                      <AdminBadge tone={plan.isActive ? 'success' : 'neutral'}>
                        {t(plan.isActive ? 'admin.studioPlans.active' : 'admin.studioPlans.hidden')}
                      </AdminBadge>
                      <div className='mt-1 text-xs text-admin-muted'>
                        {t('admin.studioPlans.order', { order: plan.sortOrder })}
                      </div>
                    </td>
                    <td className={`${adminTable.td} font-mono tabular-nums`}>
                      {count.format(plan.purchaseCount)}
                    </td>
                    <td className={`${adminTable.td} text-right`}>
                      <AdminButton
                        size='sm'
                        variant='secondary'
                        icon={<Pencil className='w-3.5 h-3.5' />}
                        onClick={() => open(plan, plan.kind)}
                      >
                        {t('admin.studioPlans.edit')}
                      </AdminButton>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  };

  return (
    <AdminCard
      title={t('admin.studioPlans.title')}
      description={t('admin.studioPlans.description')}
      bodyClassName='p-0 divide-y divide-admin-line'
    >
      {KINDS.map(renderSection)}

      {editing && (
        <AdminModal
          title={t(editing.plan ? 'admin.studioPlans.editTitle' : 'admin.studioPlans.addTitle')}
          description={
            editing.plan && editing.plan.purchaseCount > 0
              ? t('admin.studioPlans.editSoldHint', { count: editing.plan.purchaseCount })
              : undefined
          }
          onClose={() => !save.isPending && setEditing(null)}
          footer={
            <>
              <AdminButton
                variant='secondary'
                onClick={() => setEditing(null)}
                disabled={save.isPending}
              >
                {t('admin.studioPlans.cancel')}
              </AdminButton>
              <AdminButton
                type='submit'
                form='studio-plan-form'
                variant='primary'
                isLoading={save.isPending}
                disabled={!valid}
              >
                {t('admin.studioPlans.save')}
              </AdminButton>
            </>
          }
        >
          <form id='studio-plan-form' onSubmit={submit} className='grid gap-4 sm:grid-cols-2'>
            <fieldset className='sm:col-span-2 space-y-1.5'>
              <legend className='text-sm font-semibold text-admin-ink'>
                {t('admin.studioPlans.kind')}
              </legend>
              <div className='flex flex-wrap gap-x-5 gap-y-2 text-sm text-admin-ink'>
                {KINDS.map((kind) => (
                  <label key={kind} className='flex min-h-9 items-center gap-2'>
                    <input
                      type='radio'
                      name='plan-kind'
                      value={kind}
                      checked={draft.kind === kind}
                      disabled={editing.plan !== null}
                      onChange={() => set('kind', kind)}
                      className='size-4 accent-[#EA580C]'
                    />
                    {t(`admin.studioPlans.${kindKey(kind)}.title`)}
                  </label>
                ))}
              </div>
              {editing.plan && (
                <p className='text-xs text-admin-muted'>{t('admin.studioPlans.kindLocked')}</p>
              )}
            </fieldset>
            <AdminField
              label={t('admin.studioPlans.name')}
              htmlFor='plan-name'
              required
              className='sm:col-span-2'
              error={
                draft.name !== '' && errors.name
                  ? t('admin.studioPlans.nameInvalid', { max: nameMax })
                  : null
              }
            >
              <input
                id='plan-name'
                value={draft.name}
                maxLength={nameMax}
                onChange={(e) => set('name', e.target.value)}
                className={adminFieldClass}
              />
            </AdminField>
            <AdminField
              label={t('admin.studioPlans.descriptionLabel')}
              htmlFor='plan-description'
              className='sm:col-span-2'
              hint={t('admin.studioPlans.descriptionHint', { max: descMax })}
            >
              <textarea
                id='plan-description'
                rows={2}
                value={draft.description}
                maxLength={descMax}
                onChange={(e) => set('description', e.target.value)}
                className={`${adminFieldClass} py-2`}
              />
            </AdminField>
            <AdminField
              label={t('admin.studioPlans.price')}
              htmlFor='plan-price'
              required
              hint={
                isOpenStudio
                  ? t('admin.studioPlans.priceRangeFree', {
                      min: money.format(minPrice),
                      max: money.format(maxPrice),
                    })
                  : t('admin.studioPlans.priceRange', {
                      min: money.format(minPrice),
                      max: money.format(maxPrice),
                    })
              }
              error={
                draft.priceVnd !== '' && errors.price ? t('admin.studioPlans.priceInvalid') : null
              }
            >
              <input
                id='plan-price'
                type='number'
                inputMode='numeric'
                min={isOpenStudio ? 0 : minPrice}
                max={maxPrice}
                step={1000}
                value={draft.priceVnd}
                onChange={(e) => set('priceVnd', e.target.value)}
                className={adminFieldClass}
              />
            </AdminField>
            {isOpenStudio ? (
              <AdminField
                label={t('admin.studioPlans.maxStudios')}
                htmlFor='plan-studios'
                required
                hint={t('admin.studioPlans.maxStudiosHint')}
                error={
                  draft.maxStudios !== '' && errors.studios
                    ? t('admin.studioPlans.maxStudiosInvalid', { max: studiosMax })
                    : null
                }
              >
                <input
                  id='plan-studios'
                  type='number'
                  inputMode='numeric'
                  min={1}
                  max={studiosMax}
                  step={1}
                  value={draft.maxStudios}
                  onChange={(e) => set('maxStudios', e.target.value)}
                  className={adminFieldClass}
                />
              </AdminField>
            ) : (
              <div aria-hidden='true' className='hidden sm:block' />
            )}
            <AdminField label={t('admin.studioPlans.storageGb')} htmlFor='plan-storage'>
              <input
                id='plan-storage'
                type='number'
                inputMode='decimal'
                min={0}
                step='any'
                value={draft.storageGb}
                onChange={(e) => set('storageGb', e.target.value)}
                className={adminFieldClass}
              />
            </AdminField>
            <AdminField
              label={t('admin.studioPlans.tokenMillions')}
              htmlFor='plan-tokens'
              error={
                (draft.storageGb !== '' || draft.tokenMillions !== '') && errors.resources
                  ? t('admin.studioPlans.resourcesInvalid')
                  : null
              }
            >
              <input
                id='plan-tokens'
                type='number'
                inputMode='decimal'
                min={0}
                step='any'
                value={draft.tokenMillions}
                onChange={(e) => set('tokenMillions', e.target.value)}
                className={adminFieldClass}
              />
            </AdminField>
            <AdminField
              label={t('admin.studioPlans.sortOrder')}
              htmlFor='plan-order'
              hint={t('admin.studioPlans.sortOrderHint')}
            >
              <input
                id='plan-order'
                type='number'
                inputMode='numeric'
                step={1}
                value={draft.sortOrder}
                onChange={(e) => set('sortOrder', e.target.value)}
                className={adminFieldClass}
              />
            </AdminField>
            <fieldset className='space-y-2 self-end text-sm text-admin-ink'>
              <label className='flex min-h-9 items-center gap-2'>
                <input
                  type='checkbox'
                  checked={draft.isHighlighted}
                  onChange={(e) => set('isHighlighted', e.target.checked)}
                  className='size-4 accent-[#EA580C]'
                />
                {t('admin.studioPlans.highlightLabel')}
              </label>
              <label className='flex min-h-9 items-center gap-2'>
                <input
                  type='checkbox'
                  checked={draft.isActive}
                  onChange={(e) => set('isActive', e.target.checked)}
                  className='size-4 accent-[#EA580C]'
                />
                {t('admin.studioPlans.activeLabel')}
              </label>
            </fieldset>
          </form>
        </AdminModal>
      )}
    </AdminCard>
  );
};
