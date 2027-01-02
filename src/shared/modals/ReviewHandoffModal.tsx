import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Smartphone } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button, Modal } from '@/shared/ui';

interface ReviewHandoffModalProps {
  token: string;
  onClose: () => void;
}

/**
 * Cầu nối Web → Mobile: QR chứa URL `/review/invite/{token}` — trình quét và ô nhập của app PanelForge Mobile
 * tự bóc tách token ở cuối URL, nên cùng một chuỗi dùng được cho cả trình duyệt lẫn app.
 */
export const ReviewHandoffModal: React.FC<ReviewHandoffModalProps> = ({ token, onClose }) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<'token' | 'link' | null>(null);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const inviteUrl = `${origin}/review/invite/${encodeURIComponent(token)}`;

  const copy = async (value: string, kind: 'token' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // Clipboard bị chặn (HTTP / quyền trình duyệt) — người dùng vẫn có thể chọn và sao chép thủ công.
    }
  };

  return (
    <Modal
      isOpen
      title={t('common.modals.reviewHandoff.title')}
      closeLabel={t('common.actions.close')}
      size='sm'
      onClose={onClose}
      data-testid='review-handoff-modal'
    >
      <div onClick={(e) => e.stopPropagation()}>
        <div className='mx-auto w-fit rounded-xl border border-studio-line-soft bg-studio-paper-pure p-3'>
          <QRCodeSVG value={inviteUrl} size={200} level='M' data-testid='review-handoff-qr' />
        </div>

        <label className='mt-4 mb-1 block text-xs font-semibold text-studio-ink-muted'>
          {t('common.modals.reviewHandoff.tokenLabel')}
        </label>
        <div className='flex items-center gap-2'>
          <code className='min-w-0 flex-1 truncate rounded-lg border border-studio-line-soft bg-studio-paper-warm px-2.5 py-2 font-mono text-xs text-studio-ink'>
            {token}
          </code>
          <Button
            size='sm'
            variant='secondary'
            onClick={() => copy(token, 'token')}
            data-testid='copy-review-token-btn'
            leadingIcon={
              copied === 'token' ? (
                <Check className='h-3.5 w-3.5 text-studio-success' />
              ) : (
                <Copy className='h-3.5 w-3.5' />
              )
            }
          >
            {copied === 'token'
              ? t('common.modals.reviewHandoff.copied')
              : t('common.modals.reviewHandoff.copy')}
          </Button>
        </div>
        <button
          type='button'
          onClick={() => copy(inviteUrl, 'link')}
          className='mt-2 cursor-pointer text-xs text-studio-ink-muted underline underline-offset-2 hover:text-studio-ink'
        >
          {copied === 'link'
            ? t('common.modals.reviewHandoff.copiedLink')
            : t('common.modals.reviewHandoff.copyFullLink')}
        </button>

        <Alert tone='info' icon={<Smartphone className='size-4' />} className='mt-4'>
          {t('common.modals.reviewHandoff.mobileHintBefore')}
          <strong>{t('common.modals.reviewHandoff.mobileHintSection')}</strong>
          {t('common.modals.reviewHandoff.mobileHintAfter')}
        </Alert>
      </div>
    </Modal>
  );
};

export default ReviewHandoffModal;
