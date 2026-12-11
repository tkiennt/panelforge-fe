import React from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Wallet } from 'lucide-react';
import { buildWorkspacePath } from '@/app/routePaths';
import { useTranslation } from '@/lib/i18n';
import { PageHeader } from '@/shared/ui';
import { PaymentLedger } from './PaymentLedger';

interface StudioPaymentsViewProps {
  onShowToast?: (title: string, desc: string, variant?: 'success' | 'error') => void;
}

/**
 * Sổ giao dịch mở khoá chương của một Studio, chỉ xem (Producer/Owner và Publisher). Mọi tiền vào tài khoản nền tảng
 * do Admin cấu hình (Q13); đơn VietQR tự xác nhận qua SePay nên Studio không duyệt tay.
 */
export const StudioPaymentsView: React.FC<StudioPaymentsViewProps> = ({ onShowToast }) => {
  const { t } = useTranslation('payments');
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const seriesId = searchParams.get('seriesId') ?? undefined;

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
        description={t('ledger.studioDesc')}
      />
      <PaymentLedger
        workspaceId={workspaceId}
        canReview={() => false}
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
