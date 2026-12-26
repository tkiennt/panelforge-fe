import { Panel } from '@/shared/ui/dashboard/Panel';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import {
  adminService,
  type AdminStudioPlanDto,
  type AdminStudioPlansDto,
  type SaveStudioPlanRequest,
  type StudioPlanKind,
} from '@/services/admin.service';
import { formatBytes } from '@/services/quota.service';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button, Field, Modal } from '@/shared/ui';
import { adminFieldClass } from './adminUiStyles';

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
  isActive: plan ? plan.isActive && plan.priceVnd > 0 : true,
});

/**
 * Danh mục gói Studio (D13, OPS-43): Admin tạo, sửa, ẩn hai loại gói, mỗi lần lưu có audit.
 * Gói mở Studio có số Studio tối đa. Gói 0đ có từ trước đã ngừng cấp (Q67): còn hiện để xem lượt nhận, chỉ lưu được khi ẩn;
 * gói mua thêm cộng token AI kịch bản và dung lượng vào kho. Admin chỉ đặt giá bán, không cấp tài nguyên cho ai (C7).
 */
export const StudioPlansCard: React.FC<{
  children?: React.ReactNode;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}> = ({ children, onSaved, onError }) => {
  const { t, lang } = useTranslation();
  const queryClient = useQueryClient();
  const money = useMemo(
    () =>
      new Intl.NumberFormat(lang, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }),
    [lang],
  );
  const count = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const { data, isLoading, isError, error, refetch } = useQuery({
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
  const isLegacyFree = editing?.plan?.priceVnd === 0;
  const price = Number(draft.priceVnd);
  const storageGb = Number(draft.storageGb || 0);
  const tokenMillions = Number(draft.tokenMillions || 0);
  const maxStudios = Number(draft.maxStudios);
  const errors = {
    name: draft.name.trim() === '' || draft.name.trim().length > nameMax,
    price:
      draft.priceVnd === '' ||
      !Number.isInteger(price) ||
      !(
        (isLegacyFree && price === 0 && !draft.isActive) ||
        (price >= minPrice && price <= maxPrice)
      ),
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

  if (isError) {
    return (
      <div role='alert' className='flex flex-wrap items-center gap-3'>
        <p className='text-studio-danger text-sm'>{(error as Error).message}</p>
        <Button onClick={() => void refetch()}>{t('admin.overview.retry')}</Button>
      </div>
    );
  }

  const renderSection = (kind: StudioPlanKind) => {
    const rows = plans.filter((p) => p.kind === kind);
    const key = kindKey(kind);
    return (
      <Panel
        emphasis='frame'
        headingLevel='h2'
        as='section'
        key={kind}
        title={t(`admin.studioPlans.${key}.title`)}
        actions={
          <Button
            size='sm'
            variant={kind === 'OpenStudio' && !editing ? 'primary' : 'secondary'}
            leadingIcon={<Plus className='w-3.5 h-3.5' />}
            onClick={() => open(null, kind)}
            disabled={isLoading}
          >
            {t(`admin.studioPlans.${key}.add`)}
          </Button>
        }
      >
        {isLoading ? (
          <div className='py-8 text-center text-sm text-studio-ink-subtle'>
            {t('admin.studioPlans.loading')}
          </div>
        ) : rows.length === 0 ? (
          <div className='py-6 text-center'>
            <p className='text-sm font-medium text-studio-ink'>
              {t(`admin.studioPlans.${key}.empty`)}
            </p>
          </div>
        ) : (
          <ul className='divide-y divide-studio-line-soft'>
            {rows.map((plan) => (
              <li
                key={plan.id}
                className='grid min-w-0 items-center gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(9rem,auto)_auto]'
              >
                <div className='min-w-0 [overflow-wrap:anywhere]'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <h3 className='font-bold text-sm'>{plan.name}</h3>
                    {plan.isHighlighted && (
                      <StatusText tone='done'>{t('admin.studioPlans.highlighted')}</StatusText>
                    )}
                    {(!plan.isActive || plan.priceVnd === 0) && (
                      <StatusText tone='waiting'>{t('admin.studioPlans.hidden')}</StatusText>
                    )}
                  </div>
                  {plan.description && (
                    <p className='mt-1 text-xs leading-relaxed text-studio-ink-subtle'>
                      {plan.description}
                    </p>
                  )}
                </div>
                <ul className='space-y-1 text-xs text-studio-ink-muted'>
                  {' '}
                  {plan.maxStudios != null && (
                    <li className='flex items-center gap-3'>
                      <span className='font-medium text-studio-ink'>
                        {t('admin.studioPlans.studios', { count: plan.maxStudios })}
                      </span>
                    </li>
                  )}
                  {plan.storageBytes > 0 && (
                    <li className='flex items-center gap-3'>
                      <span>{formatBytes(plan.storageBytes, lang)}</span>
                    </li>
                  )}
                  {plan.aiTokens > 0 && (
                    <li className='flex items-center gap-3'>
                      <span>
                        {t('admin.studioPlans.tokens', { amount: count.format(plan.aiTokens) })}
                      </span>
                    </li>
                  )}
                </ul>

                <div className='xl:text-right'>
                  <p className='text-base font-bold tabular-nums'>
                    {' '}
                    {plan.priceVnd === 0
                      ? t('admin.studioPlans.free')
                      : money.format(plan.priceVnd)}
                  </p>
                  {plan.purchaseCount > 0 && (
                    <p className='mt-1 text-xs text-studio-ink-subtle tabular-nums'>
                      <span>{count.format(plan.purchaseCount)}</span>{' '}
                      {t('admin.studioPlans.colSold').toLowerCase()}
                    </p>
                  )}
                </div>
                <div>
                  <Button
                    size='sm'
                    variant='secondary'
                    className='max-sm:w-full'
                    leadingIcon={<Pencil className='w-3.5 h-3.5' />}
                    onClick={() => open(plan, plan.kind)}
                  >
                    {t('admin.studioPlans.edit')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    );
  };

  return (
    <div className='space-y-4'>
      {KINDS.map(renderSection)}
      {children}

      {editing && (
        <Modal
          isOpen={true}
          className='pf-admin bg-studio-paper-pure border border-studio-ink text-studio-ink-muted'
          size='lg'
          title={t(editing.plan ? 'admin.studioPlans.editTitle' : 'admin.studioPlans.addTitle')}
          description={
            editing.plan && editing.plan.purchaseCount > 0
              ? t('admin.studioPlans.editSoldHint', { count: editing.plan.purchaseCount })
              : undefined
          }
          onClose={() => !save.isPending && setEditing(null)}
          footer={
            <>
              <Button
                variant='secondary'
                onClick={() => setEditing(null)}
                disabled={save.isPending}
              >
                {t('admin.studioPlans.cancel')}
              </Button>
              <Button
                type='submit'
                form='studio-plan-form'
                variant='primary'
                loading={save.isPending}
                disabled={!valid}
              >
                {t('admin.studioPlans.save')}
              </Button>
            </>
          }
        >
          <form id='studio-plan-form' onSubmit={submit} className='grid gap-4 sm:grid-cols-2'>
            <fieldset className='sm:col-span-2 space-y-1.5'>
              <legend className='text-sm font-semibold text-studio-ink-muted'>
                {t('admin.studioPlans.kind')}
              </legend>
              <div className='grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-studio-ink-muted'>
                {KINDS.map((kind) => {
                  const selected = draft.kind === kind;
                  return (
                    <label
                      key={kind}
                      className={cn(
                        'flex min-h-10 items-center gap-2.5 rounded-none border px-3.5 py-2 transition-colors',
                        selected
                          ? 'border-studio-accent bg-studio-accent-soft text-studio-ink font-medium'
                          : 'border-studio-line bg-studio-paper-pure text-studio-ink-muted',
                        editing.plan
                          ? 'opacity-75 cursor-not-allowed'
                          : 'cursor-pointer hover:bg-studio-hover',
                      )}
                    >
                      <input
                        type='radio'
                        name='plan-kind'
                        value={kind}
                        checked={selected}
                        disabled={editing.plan !== null}
                        onChange={() => set('kind', kind)}
                        className='size-4 accent-studio-accent'
                      />
                      {t(`admin.studioPlans.${kindKey(kind)}.title`)}
                    </label>
                  );
                })}
              </div>
              {editing.plan && (
                <p className='text-xs text-studio-ink-subtle'>
                  {t('admin.studioPlans.kindLocked')}
                </p>
              )}
            </fieldset>
            <Field
              labelSize='sm'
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
            </Field>
            <Field
              labelSize='sm'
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
                className={cn(adminFieldClass, 'py-2')}
              />
            </Field>
            <Field
              labelSize='sm'
              label={t('admin.studioPlans.price')}
              htmlFor='plan-price'
              required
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
                min={isLegacyFree ? 0 : minPrice}
                max={maxPrice}
                step={1000}
                value={draft.priceVnd}
                onChange={(e) => set('priceVnd', e.target.value)}
                className={adminFieldClass}
              />
            </Field>
            {isOpenStudio ? (
              <Field
                labelSize='sm'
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
              </Field>
            ) : (
              <div aria-hidden='true' className='hidden sm:block' />
            )}
            <Field labelSize='sm' label={t('admin.studioPlans.storageGb')} htmlFor='plan-storage'>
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
            </Field>
            <Field
              labelSize='sm'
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
            </Field>
            <Field
              labelSize='sm'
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
            </Field>
            <fieldset className='space-y-2 self-end text-sm text-studio-ink-muted'>
              <label className='flex min-h-9 items-center gap-2'>
                <input
                  type='checkbox'
                  checked={draft.isHighlighted}
                  onChange={(e) => set('isHighlighted', e.target.checked)}
                  className='size-4 accent-studio-accent'
                />
                {t('admin.studioPlans.highlightLabel')}
              </label>
              <label className='flex min-h-9 items-center gap-2'>
                <input
                  type='checkbox'
                  checked={draft.isActive}
                  onChange={(e) => set('isActive', e.target.checked)}
                  className='size-4 accent-studio-accent'
                />
                {t('admin.studioPlans.activeLabel')}
              </label>
            </fieldset>
          </form>
        </Modal>
      )}
    </div>
  );
};
