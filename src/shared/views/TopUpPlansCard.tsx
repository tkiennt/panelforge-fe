import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { HardDrive, Sparkles, Wallet } from 'lucide-react';
import { Alert, Button, SectionHeader } from '@/shared/ui';
import { walletService, type StudioPlanDto, type WalletApiError } from '@/services/wallet.service';
import { formatBytes } from '@/services/quota.service';
import { useTranslation } from '@/lib/i18n';

/**
 * OPS-43: gói mua thêm do Admin cấu hình (token AI kịch bản + dung lượng). Mua bằng Ví, tài nguyên cộng thật
 * vào kho của chủ rồi chia cho Studio ở màn này. Giá gửi kèm để server trả 409 PRICE_CHANGED nếu Admin vừa đổi.
 */
export const TopUpPlansCard: React.FC<{
  plans: StudioPlanDto[];
  /** Gói vừa đổi giá hoặc ngừng bán: tải lại danh sách. */
  onPlansChanged: () => void;
  balanceVnd: number | null;
  money: Intl.NumberFormat;
  onBought: (balanceVnd: number) => void;
}> = ({ plans, onPlansChanged, balanceVnd, money, onBought }) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const tokens = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const buy = useMutation({
    mutationFn: (plan: StudioPlanDto) => walletService.purchaseStudioPlan(plan.id, plan.priceVnd),
    onSuccess: (res) => {
      setMessage({
        tone: 'success',
        text: t('workspace.resources.topUpPlans.done', {
          name: res.planName,
          total: money.format(res.priceVnd),
        }),
      });
      onBought(res.remainingBalanceVnd);
    },
    onError: (err: WalletApiError) => {
      setMessage({ tone: 'danger', text: err.message });
      if (err.code === 'PRICE_CHANGED' || err.status === 404) onPlansChanged();
    },
  });

  return (
    <section aria-labelledby='resources-plans' className='flex flex-col gap-3'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <SectionHeader
          id='resources-plans'
          title={t('workspace.resources.topUpPlans.title')}
          note={t('workspace.resources.topUpPlans.subtitle')}
        />
        {balanceVnd != null && (
          <p className='text-sm text-studio-ink-muted'>
            {t('workspace.resources.buy.balance')}{' '}
            <strong className='tabular-nums text-studio-ink'>{money.format(balanceVnd)}</strong>
          </p>
        )}
      </div>
      <ul className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
        {plans.map((plan) => {
          const shortfall = balanceVnd != null ? Math.max(0, plan.priceVnd - balanceVnd) : 0;
          return (
            <li
              key={plan.id}
              className='flex flex-col gap-4 border-2 border-studio-ink bg-studio-paper-pure p-5'
            >
              <div className='flex items-start justify-between gap-2'>
                <h3 className='font-bold'>{plan.name}</h3>
                {plan.isHighlighted && (
                  <span className='shrink-0 bg-studio-action px-2 py-0.5 text-xs font-bold text-studio-accent-ink'>
                    {t('workspace.resources.topUpPlans.popular')}
                  </span>
                )}
              </div>
              <p className='text-2xl font-bold tabular-nums'>{money.format(plan.priceVnd)}</p>
              <ul className='flex flex-col gap-1.5 text-sm text-studio-ink-muted'>
                {plan.storageBytes > 0 && (
                  <li className='flex items-center gap-2'>
                    <HardDrive className='h-4 w-4 text-studio-accent-text' aria-hidden='true' />
                    {t('workspace.resources.topUpPlans.storage', {
                      amount: formatBytes(plan.storageBytes, lang),
                    })}
                  </li>
                )}
                {plan.aiTokens > 0 && (
                  <li className='flex items-center gap-2'>
                    <Sparkles className='h-4 w-4 text-studio-accent-text' aria-hidden='true' />
                    {t('workspace.resources.topUpPlans.tokens', {
                      amount: tokens.format(plan.aiTokens),
                    })}
                  </li>
                )}
              </ul>
              {shortfall > 0 ? (
                <Button
                  variant='secondary'
                  size='sm'
                  className='mt-auto w-full'
                  leadingIcon={<Wallet className='w-4 h-4' />}
                  onClick={() => navigate(`/catalog/wallet?amount=${shortfall}`)}
                >
                  {t('workspace.resources.buy.topup', { amount: money.format(shortfall) })}
                </Button>
              ) : (
                <Button
                  variant={plan.isHighlighted ? 'primary' : 'secondary'}
                  size='sm'
                  className='mt-auto w-full'
                  leadingIcon={<Wallet className='w-4 h-4' />}
                  disabled={balanceVnd == null || (buy.isPending && buy.variables?.id !== plan.id)}
                  loading={buy.isPending && buy.variables?.id === plan.id}
                  onClick={() => {
                    setMessage(null);
                    buy.mutate(plan);
                  }}
                >
                  {t('workspace.resources.topUpPlans.buy')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {message && (
        <Alert tone={message.tone} announce className='text-xs'>
          {message.text}
        </Alert>
      )}
    </section>
  );
};
