import React from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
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
    <div className='px-7 pt-5 pb-10 max-md:p-4 min-w-0 space-y-4 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_a]:min-h-10'>
      <PageHeader
        className='max-sm:[&_h1]:text-xl!'
        actions={
          <Link
            to={buildWorkspacePath(workspaceId, 'revenue')}
            className='focus-ring inline-flex min-h-10 items-center gap-1.5 text-xs text-studio-ink-subtle hover:text-studio-ink font-medium normal-case tracking-normal'
          >
            <ArrowLeft className='w-3.5 h-3.5' />
            {t('ledger.backToRevenue')}
          </Link>
        }
        title={t('ledger.studioTitle')}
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
