import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HardDrive, ShoppingCart, Sparkles } from 'lucide-react';
import { Alert, Button, Input, ProgressBar, SectionHeader, Skeleton } from '@/shared/ui';
import { PageContainer } from '@/shared/components/PageContainer';
import {
  BYTES_PER_GB,
  STUDIO_RESOURCES_QUERY_KEY,
  TOKENS_PER_UNIT,
  studioResourcesService,
  type ResourceBudgetDto,
  type StudioAllocationDto,
  type StudioResourcesDto,
} from '@/services/studioResources.service';
import { formatBytes } from '@/services/quota.service';
import { walletService } from '@/services/wallet.service';
import { TopUpPlansCard } from './TopUpPlansCard';
import { useTranslation } from '@/lib/i18n';

const WALLET_QUERY_KEY = ['studioResourcesWallet'];
const TOP_UP_PLANS_QUERY_KEY = ['studioTopUpPlans'];

/** Cột của bảng chia dung lượng; dưới `lg` mỗi ô tự xuống dòng kèm nhãn. */
const ROW_GRID =
  'grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.2fr)]';

/**
 * D12: kho tài nguyên của Producer (dung lượng + token AI mua một lần). Chia cho từng Studio mình sở hữu,
 * xem phần còn lại, dùng hết thì mua thêm bằng Ví theo gói Admin cấu hình (OPS-43).
 */
export const StudioResourcesView: React.FC = () => {
  const { t, lang } = useTranslation();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const buyRef = useRef<HTMLDivElement>(null);

  const number = useMemo(() => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }), [lang]);
  const money = useMemo(
    () =>
      new Intl.NumberFormat(lang, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }),
    [lang],
  );
  const gb = (bytes: number) =>
    t('workspace.resources.gb', { value: number.format(bytes / BYTES_PER_GB) });
  const mt = (tokens: number) =>
    t('workspace.resources.millionTokens', { value: number.format(tokens / TOKENS_PER_UNIT) });

  const resources = useQuery({
    queryKey: STUDIO_RESOURCES_QUERY_KEY,
    queryFn: studioResourcesService.getMine,
  });
  const wallet = useQuery({ queryKey: WALLET_QUERY_KEY, queryFn: walletService.getMyWallet });
  const topUpPlans = useQuery({
    queryKey: TOP_UP_PLANS_QUERY_KEY,
    queryFn: async () => (await walletService.getStudioPlans()).filter((p) => p.kind === 'TopUp'),
  });

  const data = resources.data;
  const canBuy = !!data && !!topUpPlans.data?.length;
  const wantsBuy = searchParams.get('buy') === '1';
  useEffect(() => {
    if (wantsBuy && canBuy) buyRef.current?.scrollIntoView({ block: 'start' });
  }, [wantsBuy, canBuy]);

  const setData = (next: StudioResourcesDto) =>
    queryClient.setQueryData(STUDIO_RESOURCES_QUERY_KEY, next);

  return (
    <div className='flex-1 bg-studio-canvas font-sans text-studio-ink'>
      <PageContainer className='mx-auto flex max-w-6xl flex-col gap-8 py-6 md:py-8'>
        <h1 className='text-2xl font-bold lg:sr-only'>{t('workspace.resources.title')}</h1>

        {resources.isError && <Alert tone='danger'>{(resources.error as Error).message}</Alert>}

        {resources.isLoading && (
          <div aria-busy='true' className='grid gap-4 md:grid-cols-2'>
            <span className='sr-only'>{t('workspace.loading')}</span>
            <Skeleton className='h-40 rounded-none' />
            <Skeleton className='h-40 rounded-none' />
          </div>
        )}

        {data && (
          <>
            {data.storage && data.tokens && (
              <div className='grid gap-4 md:grid-cols-2' data-testid='resource-budgets'>
                <BudgetPanel
                  icon={HardDrive}
                  title={t('workspace.resources.storageTitle')}
                  budget={data.storage}
                  format={gb}
                  remainingLabel={t('workspace.resources.remaining')}
                  allocatedLabel={t('workspace.resources.allocated')}
                />
                <BudgetPanel
                  icon={Sparkles}
                  title={t('workspace.resources.tokensTitle')}
                  budget={{ ...data.tokens, allocated: data.tokens.used }}
                  format={mt}
                  remainingLabel={t('workspace.resources.tokensRemaining')}
                  allocatedLabel={t('workspace.resources.tokensUsed')}
                />
              </div>
            )}

            {!data.hasPool && (
              <div className='border-2 border-studio-ink bg-studio-accent-soft px-5 py-4'>
                <h2 className='font-bold'>{t('workspace.resources.legacyTitle')}</h2>
                <p className='text-sm text-studio-ink-muted'>
                  {t('workspace.resources.legacyDesc')}
                </p>
              </div>
            )}

            <section aria-labelledby='resources-studios' className='flex flex-col gap-3'>
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <SectionHeader
                  id='resources-studios'
                  title={t('workspace.resources.studiosTitle')}
                  count={data.studios.length}
                  note={
                    data.maxStudios != null
                      ? t('workspace.resources.studioLimit', {
                          used: data.studios.length,
                          max: data.maxStudios,
                        })
                      : undefined
                  }
                />
                {canBuy && (
                  <Button
                    variant='primary'
                    size='sm'
                    leadingIcon={<ShoppingCart className='w-4 h-4' />}
                    onClick={() => buyRef.current?.scrollIntoView({ block: 'start' })}
                  >
                    {t('workspace.resources.buyMore')}
                  </Button>
                )}
              </div>
              {data.studios.length === 0 ? (
                <p className='border-2 border-studio-ink p-6 text-center text-sm text-studio-ink-muted'>
                  {t('workspace.resources.noStudios')}
                </p>
              ) : (
                <div className='border-2 border-studio-ink bg-studio-paper-pure'>
                  <div
                    aria-hidden='true'
                    className={`${ROW_GRID} border-b-2 border-studio-ink bg-studio-accent-soft px-5 py-2.5 text-xs font-bold max-lg:hidden`}
                  >
                    <span>{t('workspace.resources.colStudio')}</span>
                    <span>{t('workspace.resources.colUsed')}</span>
                    <span>{t('workspace.resources.colTokens')}</span>
                    <span>{t('workspace.resources.colQuota')}</span>
                  </div>
                  <ul className='divide-y divide-studio-line'>
                    {data.studios.map((studio) => (
                      <AllocationRow
                        key={studio.workspaceId}
                        studio={studio}
                        resources={data}
                        gb={gb}
                        onSaved={setData}
                      />
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {canBuy && (
              <div ref={buyRef} className='scroll-mt-6'>
                <TopUpPlansCard
                  plans={topUpPlans.data ?? []}
                  onPlansChanged={() => void topUpPlans.refetch()}
                  balanceVnd={wallet.data?.balanceVnd ?? null}
                  money={money}
                  onBought={(balance) => {
                    void resources.refetch();
                    queryClient.setQueryData(WALLET_QUERY_KEY, (prev: unknown) =>
                      prev && typeof prev === 'object' ? { ...prev, balanceVnd: balance } : prev,
                    );
                  }}
                />
              </div>
            )}
          </>
        )}
      </PageContainer>
    </div>
  );
};

const BudgetPanel: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  budget: ResourceBudgetDto;
  format: (n: number) => string;
  remainingLabel: string;
  allocatedLabel: string;
}> = ({ icon: Icon, title, budget, format, remainingLabel, allocatedLabel }) => {
  const { t } = useTranslation();
  return (
    <section className='flex flex-col gap-4 border-2 border-studio-ink bg-studio-paper-pure p-5'>
      <h2 className='flex items-center gap-2 font-bold'>
        <Icon className='h-4 w-4 text-studio-accent-text' aria-hidden='true' />
        {title}
      </h2>
      <p>
        <span className='block text-3xl font-bold tabular-nums'>{format(budget.remaining)}</span>
        <span className='text-sm text-studio-ink-muted'>{remainingLabel}</span>
      </p>
      <ProgressBar
        value={budget.allocated}
        max={budget.total}
        tone={budget.remaining <= 0 ? 'warning' : 'brand'}
        label={title}
      />
      <dl className='flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm'>
        <div className='flex gap-1.5'>
          <dt className='text-studio-ink-muted'>{allocatedLabel}</dt>
          <dd className='font-bold tabular-nums'>{format(budget.allocated)}</dd>
        </div>
        <div className='flex gap-1.5'>
          <dt className='text-studio-ink-muted'>{t('workspace.resources.total')}</dt>
          <dd className='font-bold tabular-nums'>{format(budget.total)}</dd>
        </div>
      </dl>
    </section>
  );
};

const CellLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className='mb-1 block text-xs text-studio-ink-muted lg:sr-only'>{children}</span>
);

const AllocationRow: React.FC<{
  studio: StudioAllocationDto;
  resources: StudioResourcesDto;
  gb: (n: number) => string;
  onSaved: (next: StudioResourcesDto) => void;
}> = ({ studio, resources, gb, onSaved }) => {
  const { t, lang } = useTranslation();
  const [storageGb, setStorageGb] = useState(String(studio.storageQuotaBytes / BYTES_PER_GB));
  const [error, setError] = useState<string | null>(null);

  const maxStorage = studio.storageQuotaBytes + (resources.storage?.remaining ?? 0);
  const storageBytes = Math.round(Number(storageGb) * BYTES_PER_GB);
  const unchanged = storageBytes === studio.storageQuotaBytes;
  const invalid =
    !(storageBytes > 0) || storageBytes > maxStorage || storageBytes < studio.usedStorageBytes;

  const save = useMutation({
    mutationFn: () => studioResourcesService.allocate(studio.workspaceId, storageBytes),
    onSuccess: (next) => {
      setError(null);
      onSaved(next);
    },
    onError: (err: Error) => setError(err.message),
  });

  const unlimited = studio.storageQuotaBytes <= 0;
  const used = formatBytes(studio.usedStorageBytes, lang);
  const quotaText = unlimited ? t('workspace.resources.noLimit') : gb(studio.storageQuotaBytes);
  const hintId = `quota-hint-${studio.workspaceId}`;

  return (
    <li className='px-5 py-4'>
      <div className={`${ROW_GRID} items-center`}>
        <h3 className='truncate font-bold max-lg:text-lg sm:max-lg:col-span-2' title={studio.name}>
          {studio.name}
        </h3>
        <div>
          <CellLabel>{t('workspace.resources.colUsed')}</CellLabel>
          <p className='text-sm tabular-nums'>
            {unlimited
              ? used
              : t('workspace.resources.usedOf', { used, total: gb(studio.storageQuotaBytes) })}
          </p>
          {!unlimited && (
            <ProgressBar
              className='mt-2'
              value={studio.usedStorageBytes}
              max={studio.storageQuotaBytes}
              tone={studio.usedStorageBytes >= studio.storageQuotaBytes ? 'warning' : 'brand'}
              label={`${t('workspace.resources.colUsed')} · ${studio.name}`}
            />
          )}
        </div>
        <div>
          <CellLabel>{t('workspace.resources.colTokens')}</CellLabel>
          <p className='text-sm tabular-nums'>
            {new Intl.NumberFormat(lang).format(studio.usedTokens)}
          </p>
        </div>
        <div className='sm:max-lg:col-span-2'>
          <CellLabel>{t('workspace.resources.colQuota')}</CellLabel>
          {resources.hasPool ? (
            <>
              <div className='flex items-center gap-2'>
                <Input
                  type='number'
                  aria-label={`${t('workspace.resources.create.storageGb')} · ${studio.name}`}
                  aria-describedby={hintId}
                  aria-invalid={!unchanged && invalid}
                  inputMode='decimal'
                  min={0.1}
                  step={0.1}
                  value={storageGb}
                  onChange={(e) => setStorageGb(e.target.value)}
                  className='min-w-0 flex-1 tabular-nums'
                  disabled={save.isPending}
                />
                <span className='text-sm font-bold'>GB</span>
                {!unchanged && (
                  <Button
                    variant='primary'
                    size='sm'
                    className='shrink-0'
                    disabled={invalid}
                    loading={save.isPending}
                    onClick={() => save.mutate()}
                  >
                    {t('workspace.resources.save')}
                  </Button>
                )}
              </div>
              <p
                id={hintId}
                className={`mt-1 text-xs ${!unchanged && invalid ? 'text-studio-danger' : 'text-studio-ink-muted'}`}
              >
                {t('workspace.resources.maxHint', { value: gb(maxStorage) })}
              </p>
            </>
          ) : (
            <p className='text-sm font-bold tabular-nums'>{quotaText}</p>
          )}
        </div>
      </div>
      {error && (
        <Alert tone='danger' className='mt-3 text-xs'>
          {error}
        </Alert>
      )}
    </li>
  );
};
