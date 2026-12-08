import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  paymentService,
  POPULAR_VIETNAM_BANKS,
  PlatformBankAccountResponseDto,
} from '@/services/payment.service';
import { getApiErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { AdminButton, AdminCard, AdminPageHeader, AdminToast } from '../components/AdminUi';
import { adminFieldClass, useAdminToast } from '../components/adminUiStyles';
import { PaymentLedger } from '@/shared/features/payments';

type Form = { bankBin: string; accountNo: string; accountName: string; twoFactorCode: string };
type Errors = Partial<Record<keyof Form, string>>;

const EMPTY: Form = { bankBin: '', accountNo: '', accountName: '', twoFactorCode: '' };

/**
 * BR-32, Q52: tài khoản ngân hàng nền tảng (đã liên kết SePay) nhận tiền nạp Ví và tiền mở khoá của Studio chưa khai
 * tài khoản riêng; Admin đối soát phần tiền này. Tiền vào tài khoản Studio do Producer của Studio đối soát.
 * Đổi tài khoản bắt buộc mã 2FA của Admin.
 */
export const PaymentSettings: React.FC = () => {
  const { t, lang } = useTranslation();
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  const [data, setData] = useState<PlatformBankAccountResponseDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const { toast, show: showToast, clear: clearToast } = useAdminToast();

  const fetchAccount = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await paymentService.getPlatformBankAccount();
      setData(res);
      setForm({
        bankBin: res.current.bankBin,
        accountNo: res.current.accountNo,
        accountName: res.current.accountName,
        twoFactorCode: '',
      });
      setErrors({});
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAccount();
  }, [fetchAccount]);

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const accountNo = form.accountNo.trim();
    const code = form.twoFactorCode.trim();
    const next: Errors = {};
    if (!form.bankBin) next.bankBin = t('admin.payments.errors.bank');
    if (!/^\d{6,19}$/.test(accountNo)) next.accountNo = t('admin.payments.errors.accountNo');
    if (!form.accountName.trim()) next.accountName = t('admin.payments.errors.accountName');
    if (!code) next.twoFactorCode = t('admin.payments.errors.twoFactor');
    setErrors(next);
    if (Object.keys(next).length) return;

    const bank = POPULAR_VIETNAM_BANKS.find((b) => b.bin === form.bankBin);
    setSaving(true);
    try {
      await paymentService.updatePlatformBankAccount({
        bankBin: form.bankBin,
        bankName: bank?.name ?? data?.current.bankName ?? form.bankBin,
        accountNo,
        accountName: form.accountName.trim(),
        twoFactorCode: code,
      });
      showToast(t('admin.payments.toast.saved'));
      await fetchAccount();
    } catch (err) {
      showToast(getApiErrorMessage(err) || t('admin.payments.toast.saveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const current = data?.current;
  // Giữ được BIN cấu hình sẵn kể cả khi không nằm trong danh sách ngân hàng phổ biến.
  const bankOptions =
    current && !POPULAR_VIETNAM_BANKS.some((b) => b.bin === current.bankBin)
      ? [{ bin: current.bankBin, code: '', name: current.bankName }, ...POPULAR_VIETNAM_BANKS]
      : POPULAR_VIETNAM_BANKS;
  const fmtDate = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

  const fieldError = (key: keyof Form) =>
    errors[key] ? (
      <p id={`pay-${key}-error`} role='alert' className='text-xs text-red-700 mt-1'>
        {errors[key]}
      </p>
    ) : null;

  return (
    <>
      <AdminToast toast={toast} onClose={clearToast} />

      <AdminPageHeader
        title={t('admin.payments.title')}
        description={t('admin.payments.description')}
        actions={
          <AdminButton
            onClick={fetchAccount}
            isLoading={loading}
            icon={<RefreshCw className='w-4 h-4' />}
          >
            {t('admin.payments.refresh')}
          </AdminButton>
        }
      />

      <section className='max-w-5xl mb-6' aria-label={t('admin.payments.ledgerTitle')}>
        <PaymentLedger
          workspaceId={null}
          canReview={(tx) => !tx.paidToStudio}
          onShowToast={(title, desc, variant) =>
            showToast(`${title}: ${desc}`, variant === 'error' ? 'error' : 'success')
          }
        />
      </section>

      {loadError ? (
        <AdminCard>
          <div className='flex flex-wrap items-center justify-between gap-3 text-sm text-red-700'>
            {t('admin.payments.loadError')}
            <AdminButton size='sm' onClick={fetchAccount}>
              {t('admin.payments.retry')}
            </AdminButton>
          </div>
        </AdminCard>
      ) : (
        <div className='max-w-5xl space-y-4'>
          <AdminCard title={t('admin.payments.currentTitle')}>
            {!current ? (
              <p className='text-sm text-admin-muted py-4 text-center'>
                {t('admin.payments.loading')}
              </p>
            ) : (
              <dl className='grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm'>
                <div>
                  <dt className='text-admin-muted'>{t('admin.payments.fields.bank')}</dt>
                  <dd className='font-semibold text-admin-ink-strong'>{current.bankName}</dd>
                </div>
                <div>
                  <dt className='text-admin-muted'>{t('admin.payments.fields.accountNo')}</dt>
                  <dd className='font-semibold text-admin-ink-strong tabular-nums'>
                    {current.accountNo}
                  </dd>
                </div>
                <div>
                  <dt className='text-admin-muted'>{t('admin.payments.fields.accountName')}</dt>
                  <dd className='font-semibold text-admin-ink-strong'>{current.accountName}</dd>
                </div>
                <div>
                  <dt className='text-admin-muted'>{t('admin.payments.source')}</dt>
                  <dd className='text-admin-ink-strong'>
                    {current.isConfigured
                      ? t('admin.payments.sourceConfigured', {
                          name: current.changedByName ?? '—',
                          time: fmtDate(current.changedAt),
                        })
                      : t('admin.payments.sourceDefault')}
                  </dd>
                </div>
              </dl>
            )}
          </AdminCard>

          <form onSubmit={handleSave} noValidate>
            <AdminCard
              title={t('admin.payments.formTitle')}
              description={t('admin.payments.formNote')}
            >
              <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                <div>
                  <label htmlFor='pay-bankBin' className='block text-sm font-semibold mb-1'>
                    {t('admin.payments.fields.bank')}
                  </label>
                  <select
                    id='pay-bankBin'
                    value={form.bankBin}
                    onChange={set('bankBin')}
                    disabled={saving || loading}
                    aria-invalid={!!errors.bankBin}
                    aria-describedby={errors.bankBin ? 'pay-bankBin-error' : undefined}
                    className={cn(adminFieldClass, errors.bankBin && 'border-red-400')}
                  >
                    <option value=''>{t('admin.payments.selectBank')}</option>
                    {bankOptions.map((b) => (
                      <option key={b.bin} value={b.bin}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  {fieldError('bankBin')}
                </div>
                <div>
                  <label htmlFor='pay-accountNo' className='block text-sm font-semibold mb-1'>
                    {t('admin.payments.fields.accountNo')}
                  </label>
                  <input
                    id='pay-accountNo'
                    inputMode='numeric'
                    autoComplete='off'
                    value={form.accountNo}
                    onChange={set('accountNo')}
                    disabled={saving || loading}
                    aria-invalid={!!errors.accountNo}
                    aria-describedby={errors.accountNo ? 'pay-accountNo-error' : undefined}
                    className={cn(
                      adminFieldClass,
                      'tabular-nums',
                      errors.accountNo && 'border-red-400',
                    )}
                  />
                  {fieldError('accountNo')}
                </div>
                <div>
                  <label htmlFor='pay-accountName' className='block text-sm font-semibold mb-1'>
                    {t('admin.payments.fields.accountName')}
                  </label>
                  <input
                    id='pay-accountName'
                    autoComplete='off'
                    value={form.accountName}
                    onChange={set('accountName')}
                    disabled={saving || loading}
                    aria-invalid={!!errors.accountName}
                    aria-describedby={errors.accountName ? 'pay-accountName-error' : undefined}
                    className={cn(
                      adminFieldClass,
                      'uppercase',
                      errors.accountName && 'border-red-400',
                    )}
                  />
                  {fieldError('accountName')}
                </div>
                <div>
                  <label htmlFor='pay-twoFactorCode' className='block text-sm font-semibold mb-1'>
                    {t('admin.payments.fields.twoFactor')}
                  </label>
                  <input
                    id='pay-twoFactorCode'
                    inputMode='numeric'
                    autoComplete='one-time-code'
                    value={form.twoFactorCode}
                    onChange={set('twoFactorCode')}
                    disabled={saving || loading}
                    aria-invalid={!!errors.twoFactorCode}
                    aria-describedby={errors.twoFactorCode ? 'pay-twoFactorCode-error' : undefined}
                    className={cn(
                      adminFieldClass,
                      'tabular-nums',
                      errors.twoFactorCode && 'border-red-400',
                    )}
                  />
                  {fieldError('twoFactorCode')}
                </div>
              </div>
              <div className='flex justify-end gap-2 mt-5'>
                <AdminButton onClick={fetchAccount} disabled={saving || loading}>
                  {t('admin.payments.reset')}
                </AdminButton>
                <AdminButton type='submit' variant='primary' isLoading={saving} disabled={loading}>
                  {t('admin.payments.save')}
                </AdminButton>
              </div>
            </AdminCard>
          </form>

          {data && data.history.length > 0 && (
            <AdminCard title={t('admin.payments.historyTitle')}>
              <ul className='divide-y divide-admin-line text-sm'>
                {data.history.map((h, i) => (
                  <li
                    key={`${h.changedAt}-${i}`}
                    className='py-2 flex flex-wrap justify-between gap-2'
                  >
                    <span className='text-admin-ink-strong'>
                      {h.bankName} · <span className='tabular-nums'>{h.accountNo}</span> ·{' '}
                      {h.accountName}
                    </span>
                    <span className='text-admin-muted'>
                      {h.changedByName ?? '—'} · {fmtDate(h.changedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </AdminCard>
          )}
        </div>
      )}
    </>
  );
};
