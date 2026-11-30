import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Star } from 'lucide-react';
import {
  adminService,
  type AdminStudioPlanDto,
  type AdminStudioPlansDto,
  type SaveStudioPlanRequest,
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

interface Draft {
  name: string;
  description: string;
  priceVnd: string;
  storageGb: string;
  tokenMillions: string;
  sortOrder: string;
  isHighlighted: boolean;
  isActive: boolean;
}

const toDraft = (plan: AdminStudioPlanDto | null): Draft => ({
  name: plan?.name ?? '',
  description: plan?.description ?? '',
  priceVnd: plan ? String(plan.priceVnd) : '',
  storageGb: plan ? String(Math.round((plan.storageBytes / GB) * 100) / 100) : '',
  tokenMillions: plan ? String(plan.aiTokens / MILLION) : '',
  sortOrder: plan ? String(plan.sortOrder) : '',
  isHighlighted: plan?.isHighlighted ?? false,
  isActive: plan?.isActive ?? true,
});

/**
 * Danh mục gói Studio (D13): Admin tạo, sửa, ẩn gói; mỗi lần lưu có audit. Admin chỉ đặt giá bán,
 * không cấp tài nguyên cho ai (C7). Gói đã có người mua vẫn sửa được, giao dịch cũ giữ giá lúc mua.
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
  const [draft, setDraft] = useState<Draft>(toDraft(null));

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

  const open = (plan: AdminStudioPlanDto | null) => {
    setDraft(toDraft(plan));
    setEditing({ plan });
  };

  const minPrice = data?.minPriceVnd ?? 1000;
  const maxPrice = data?.maxPriceVnd ?? 50_000_000;
  const nameMax = data?.nameMaxLength ?? 80;
  const descMax = data?.descriptionMaxLength ?? 500;

  const price = Number(draft.priceVnd);
  const storageGb = Number(draft.storageGb || 0);
  const tokenMillions = Number(draft.tokenMillions || 0);
  const errors = {
    name: draft.name.trim() === '' || draft.name.trim().length > nameMax,
    price: !Number.isInteger(price) || price < minPrice || price > maxPrice,
    resources: !(storageGb >= 0 && tokenMillions >= 0) || storageGb + tokenMillions <= 0,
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

  return (
    <AdminCard
      title={t('admin.studioPlans.title')}
      description={t('admin.studioPlans.description')}
      actions={
        <AdminButton
          variant='primary'
          icon={<Plus className='w-4 h-4' />}
          onClick={() => open(null)}
          disabled={isLoading}
        >
          {t('admin.studioPlans.add')}
        </AdminButton>
      }
      bodyClassName='p-0'
    >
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
            ) : plans.length === 0 ? (
              <AdminTableState
                colSpan={6}
                kind='empty'
                message={t('admin.studioPlans.empty')}
                hint={t('admin.studioPlans.emptyHint')}
              />
            ) : (
              plans.map((plan) => (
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
                    {money.format(plan.priceVnd)}
                  </td>
                  <td className={`${adminTable.td} text-xs`}>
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
                      onClick={() => open(plan)}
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
              className='sm:col-span-2'
              hint={t('admin.studioPlans.priceRange', {
                min: money.format(minPrice),
                max: money.format(maxPrice),
              })}
              error={
                draft.priceVnd !== '' && errors.price ? t('admin.studioPlans.priceInvalid') : null
              }
            >
              <input
                id='plan-price'
                type='number'
                inputMode='numeric'
                min={minPrice}
                max={maxPrice}
                step={1000}
                value={draft.priceVnd}
                onChange={(e) => set('priceVnd', e.target.value)}
                className={adminFieldClass}
              />
            </AdminField>
            <AdminField label={t('admin.studioPlans.storageGb')} htmlFor='plan-storage'>
              <input
                id='plan-storage'
                type='number'
                inputMode='decimal'
                min={0}
                step={0.5}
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
                step={0.5}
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
