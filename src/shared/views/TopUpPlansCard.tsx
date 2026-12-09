import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { HardDrive, Package, Sparkles, Wallet } from 'lucide-react';
import { Alert, Badge, Button, Card, CardBody, CardHeader } from '@/shared/ui';
import { walletService, type StudioPlanDto, type WalletApiError } from '@/services/wallet.service';
import { formatBytes } from '@/services/quota.service';
import { useTranslation } from '@/lib/i18n';

const TOP_UP_PLANS_QUERY_KEY = ['studioTopUpPlans'];

/**
 * OPS-43: gói mua thêm do Admin cấu hình (token AI kịch bản + dung lượng). Mua bằng Ví, tài nguyên cộng thật
 * vào kho của chủ rồi chia cho Studio ở màn này. Giá gửi kèm để server trả 409 PRICE_CHANGED nếu Admin vừa đổi.
 */
export const TopUpPlansCard: React.FC<{
  balanceVnd: number | null;
  money: Intl.NumberFormat;
  onBought: (balanceVnd: number) => void;
}> = ({ balanceVnd, money, onBought }) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const tokens = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const plans = useQuery({
    queryKey: TOP_UP_PLANS_QUERY_KEY,
    queryFn: async () => (await walletService.getStudioPlans()).filter((p) => p.kind === 'TopUp'),
  });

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
      if (err.code === 'PRICE_CHANGED' || err.status === 404) void plans.refetch();
    },
  });

  if (plans.isLoading || !plans.data || plans.data.length === 0) return null;

  return (
    <Card as='section'>
      <CardHeader
        icon={<Package className='w-4 h-4' aria-hidden='true' />}
        title={t('workspace.resources.topUpPlans.title')}
        subtitle={t('workspace.resources.topUpPlans.subtitle')}
        titleAs='h2'
      />
      <CardBody className='flex flex-col gap-4'>
        <ul className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
          {plans.data.map((plan) => {
            const shortfall = balanceVnd != null ? Math.max(0, plan.priceVnd - balanceVnd) : 0;
            return (
              <li
                key={plan.id}
                className='flex flex-col gap-3 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-4'
              >
                <div className='flex items-start justify-between gap-2'>
                  <h3 className='font-semibold text-studio-ink'>{plan.name}</h3>
                  {plan.isHighlighted && (
                    <Badge tone='brand'>{t('workspace.resources.topUpPlans.popular')}</Badge>
                  )}
                </div>
                <p className='font-mono text-lg font-bold tabular-nums text-studio-ink'>
                  {money.format(plan.priceVnd)}
                </p>
                <ul className='flex flex-col gap-1.5 text-sm text-studio-ink-muted'>
                  {plan.storageBytes > 0 && (
                    <li className='flex items-center gap-2'>
                      <HardDrive
                        className='w-3.5 h-3.5 text-studio-ink-subtle'
                        aria-hidden='true'
                      />
                      {t('workspace.resources.topUpPlans.storage', {
                        amount: formatBytes(plan.storageBytes, lang),
                      })}
                    </li>
                  )}
                  {plan.aiTokens > 0 && (
                    <li className='flex items-center gap-2'>
                      <Sparkles className='w-3.5 h-3.5 text-violet-600' aria-hidden='true' />
                      {t('workspace.resources.topUpPlans.tokens', {
                        amount: tokens.format(plan.aiTokens),
                      })}
                    </li>
                  )}
                </ul>
                <div className='mt-auto'>
                  {shortfall > 0 ? (
                    <Button
                      variant='secondary'
                      size='sm'
                      className='w-full'
                      leadingIcon={<Wallet className='w-4 h-4' />}
                      onClick={() => navigate(`/catalog/wallet?amount=${shortfall}`)}
                    >
                      {t('workspace.resources.buy.topup', { amount: money.format(shortfall) })}
                    </Button>
                  ) : (
                    <Button
                      variant={plan.isHighlighted ? 'primary' : 'secondary'}
                      size='sm'
                      className='w-full'
                      leadingIcon={<Wallet className='w-4 h-4' />}
                      disabled={
                        balanceVnd == null || (buy.isPending && buy.variables?.id !== plan.id)
                      }
                      loading={buy.isPending && buy.variables?.id === plan.id}
                      onClick={() => {
                        setMessage(null);
                        buy.mutate(plan);
                      }}
                    >
                      {t('workspace.resources.topUpPlans.buy')}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {message && (
          <Alert tone={message.tone} announce className='text-xs'>
            {message.text}
          </Alert>
        )}
      </CardBody>
    </Card>
  );
};
