import React from 'react';
import { CheckCircle2, AlertTriangle, Copy, Check } from 'lucide-react';
import { Modal } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';

export interface InviteResultItem {
  email: string;
  role: string;
  success: boolean;
  message?: string;
}

export interface InviteResultModalProps {
  isOpen: boolean;
  onClose: () => void;
  results: InviteResultItem[];
  workspaceName?: string;
}

export const InviteResultModal: React.FC<InviteResultModalProps> = ({
  isOpen,
  onClose,
  results,
  workspaceName,
}) => {
  const { t } = useTranslation('production');
  const [copied, setCopied] = React.useState(false);

  if (!isOpen || results.length === 0) return null;

  const successCount = results.filter((r) => r.success).length;
  const failureCount = results.filter((r) => !r.success).length;

  const handleCopyList = () => {
    const text = results
      .map(
        (r) =>
          `${r.email} - ${r.role}: ${
            r.success
              ? t('members.inviteResult.successText')
              : t('members.inviteResult.failureText', {
                  error: r.message || t('members.inviteResult.statusError'),
                })
          }`,
      )
      .join('\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='md'
      title={t('members.inviteResult.title')}
      description={workspaceName}
      closeLabel={t('members.inviteResult.close')}
    >
      <div className='bg-studio-paper-pure border border-studio-line-soft rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden flex flex-col max-h-[85vh]'>
        {/* Summary Badges */}
        <div className='p-4 border-b border-studio-line-soft bg-studio-paper-pure grid grid-cols-2 gap-3'>
          <div className='p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center gap-3'>
            <div className='w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm shrink-0'>
              {successCount}
            </div>
            <div className='text-xs'>
              <div className='font-bold text-emerald-800'>
                {t('members.inviteResult.successTitle')}
              </div>
              <div className='text-emerald-600 text-xs'>
                {t('members.inviteResult.pendingConfirm')}
              </div>
            </div>
          </div>

          <div
            className={`p-3 rounded-xl border flex items-center gap-3 ${
              failureCount > 0
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-studio-paper-warm border-studio-line-soft text-studio-ink-subtle'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${
                failureCount > 0
                  ? 'bg-red-100 text-red-700'
                  : 'bg-studio-track text-studio-ink-subtle'
              }`}
            >
              {failureCount}
            </div>
            <div className='text-xs'>
              <div className='font-bold'>{t('members.inviteResult.failureTitle')}</div>
              <div className='text-xs'>
                {failureCount > 0
                  ? t('members.inviteResult.checkEmail')
                  : t('members.inviteResult.noErrors')}
              </div>
            </div>
          </div>
        </div>

        {/* Detailed Results List */}
        <div className='p-4 overflow-y-auto space-y-2 flex-1 custom-scrollbar text-xs'>
          <div className='text-xs text-studio-ink-subtle font-semibold mb-1'>
            {t('members.inviteResult.details', { count: results.length })}
          </div>

          {results.map((item, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl border flex items-start justify-between gap-3 ${
                item.success
                  ? 'bg-studio-paper-warm border-studio-line-soft'
                  : 'bg-red-50/70 border-red-200'
              }`}
            >
              <div className='flex items-start gap-2.5 min-w-0'>
                {item.success ? (
                  <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0 mt-0.5' />
                ) : (
                  <AlertTriangle className='w-4 h-4 text-red-600 shrink-0 mt-0.5' />
                )}
                <div className='min-w-0'>
                  <div className='flex items-center gap-2 flex-wrap'>
                    <span className='font-mono font-medium text-studio-ink truncate'>
                      {item.email}
                    </span>
                    <span className='px-1.5 py-0.5 rounded text-xs font-mono bg-studio-paper-pure border border-studio-line-soft text-studio-ink-muted font-semibold'>
                      {item.role}
                    </span>
                  </div>
                  <p
                    className={`text-xs mt-0.5 ${
                      item.success ? 'text-studio-ink-subtle' : 'text-red-700 font-medium'
                    }`}
                  >
                    {item.success
                      ? t('members.inviteResult.sentPending')
                      : item.message || t('members.inviteResult.sendError')}
                  </p>
                </div>
              </div>

              <span
                className={`px-2 py-0.5 rounded text-xs font-semibold shrink-0 ${
                  item.success ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                }`}
              >
                {item.success
                  ? t('members.inviteResult.statusPending')
                  : t('members.inviteResult.statusError')}
              </span>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className='p-3.5 bg-studio-paper-warm border-t border-studio-line-soft flex items-center justify-between'>
          <button
            type='button'
            onClick={handleCopyList}
            className='px-3 py-1.5 bg-studio-paper-pure hover:bg-studio-paper-warm border border-studio-line-soft text-studio-ink-muted text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer'
          >
            {copied ? (
              <Check className='w-3.5 h-3.5 text-emerald-600' />
            ) : (
              <Copy className='w-3.5 h-3.5 text-studio-ink-subtle' />
            )}
            <span>
              {copied ? t('members.inviteResult.copied') : t('members.inviteResult.copy')}
            </span>
          </button>

          <button
            type='button'
            onClick={onClose}
            className='px-4 py-1.5 bg-[#171717] hover:bg-black text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer'
          >
            {t('members.inviteResult.close')}
          </button>
        </div>
      </div>
    </Modal>
  );
};
