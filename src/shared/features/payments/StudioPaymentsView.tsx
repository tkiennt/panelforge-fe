import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Wallet } from 'lucide-react';
import { buildWorkspacePath } from '@/app/routePaths';
import { paymentService } from '@/services/payment.service';
import { useTranslation } from '@/lib/i18n';
import { PageHeader } from '@/shared/ui';
import { PaymentLedger } from './PaymentLedger';
import { StudioBankAccountCard } from './StudioBankAccountCard';
import { studioBankAccountKey } from './paymentKeys';

interface StudioPaymentsViewProps {
  onShowToast?: (title: string, desc: string, variant?: 'success' | 'error') => void;
}

/**
 * Q52: tiền mở khoá chương của một Studio. Producer/Owner cấu hình tài khoản nhận tiền và đối soát tiền vào tài khoản
 * Studio; Publisher của Studio xem cùng số liệu nhưng không sửa, không duyệt.
 */
export const StudioPaymentsView: React.FC<StudioPaymentsViewProps> = ({ onShowToast }) => {
  const { t } = useTranslation('payments');
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const seriesId = searchParams.get('seriesId') ?? undefined;
  const bank = useQuery({
    queryKey: studioBankAccountKey(workspaceId),
    queryFn: () => paymentService.getStudioBankAccount(workspaceId),
    enabled: !!workspaceId,
  });
  const canEdit = bank.data?.canEdit ?? false;

  return (
    <div className='p-6 max-w-6xl mx-auto space-y-5'>
      <PageHeader
        icon={<Wallet className='w-6 h-6' />}
        eyebrow={
          <Link
            to={buildWorkspacePath(workspaceId, 'revenue')}
            className='inline-flex items-center gap-1.5 text-xs text-studio-ink-subtle hover:text-studio-ink font-medium normal-case tracking-normal'
          >
            <ArrowLeft className='w-3.5 h-3.5' />
            {t('ledger.backToRevenue')}
          </Link>
        }
        title={t('ledger.studioTitle')}
        description={canEdit ? t('ledger.studioDescProducer') : t('ledger.studioDescPublisher')}
      />
      <StudioBankAccountCard workspaceId={workspaceId} onShowToast={onShowToast} />
      <PaymentLedger
        workspaceId={workspaceId}
        canReview={(tx) => canEdit && !!tx.paidToStudio}
        seriesId={seriesId}
        onClearSeries={() => {
          searchParams.delete('seriesId');
          setSearchParams(searchParams, { replace: true });
        }}
        onShowToast={onShowToast}
      />
    </div>
  );
};

export default StudioPaymentsView;
