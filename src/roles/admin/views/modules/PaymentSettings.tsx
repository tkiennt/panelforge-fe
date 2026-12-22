import React, { useCallback, useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { RefreshCw } from 'lucide-react';
import {
  paymentService,
  POPULAR_VIETNAM_BANKS,
  PlatformBankAccountResponseDto,
} from '@/services/payment.service';
import { getApiErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { Button, Card, PageHeader, ToastPortal } from '@/shared/ui';
import { adminFieldClass, useAdminToast } from '../components/adminUiStyles';

type Form = { bankBin: string; accountNo: string; accountName: string; twoFactorCode: string };
type Errors = Partial<Record<keyof Form, string>>;

const EMPTY: Form = { bankBin: '', accountNo: '', accountName: '', twoFactorCode: '' };

/** Admin chỉ đối soát giao dịch mua gói Studio và tài nguyên. */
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
      // 403 ở đây có lý do cụ thể (chưa bật 2FA); câu chung "không có quyền" của mã FORBIDDEN che mất lý do đó.
      const backendMsg = isAxiosError(err) ? err.response?.data?.message : undefined;
      showToast(
        (typeof backendMsg === 'string' && backendMsg) ||
          getApiErrorMessage(err) ||
          t('admin.payments.toast.saveFailed'),
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const current = data?.current;
  const currentSummary = current
    ? `${current.bankName} · ${current.accountNo} · ${current.accountName} · ${
        current.isConfigured
          ? (current.changedByName ?? 'Admin')
          : t('admin.payments.sourceDefault')
      }`
    : undefined;
  // Giữ được BIN cấu hình sẵn kể cả khi không nằm trong danh sách ngân hàng phổ biến.
  const bankOptions =
    current && !POPULAR_VIETNAM_BANKS.some((b) => b.bin === current.bankBin)
      ? [{ bin: current.bankBin, code: '', name: current.bankName }, ...POPULAR_VIETNAM_BANKS]
      : POPULAR_VIETNAM_BANKS;
  const fmtDate = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

  const fieldError = (key: keyof Form) =>
    errors[key] ? (
      <p id={`pay-${key}-error`} role='alert' className='text-xs text-studio-danger mt-1'>
        {errors[key]}
      </p>
    ) : null;

  return (
    <>
      <ToastPortal className='pf-admin' toast={toast} onClose={clearToast} />

      <PageHeader
        accentRule={false}
        title={t('admin.nav.items.bank')}
        actions={
          <Button
            radius='xl'
            density='comfortable'
            onClick={fetchAccount}
            loading={loading}
            leadingIcon={<RefreshCw className='w-4 h-4' />}
          >
            {t('admin.payments.refresh')}
          </Button>
        }
      />

      {loadError ? (
        <Card radius='2xl'>
          <div className='flex flex-wrap items-center justify-between gap-3 text-sm text-studio-danger'>
            {t('admin.payments.loadError')}
            <Button radius='xl' density='comfortable' size='sm' onClick={fetchAccount}>
              {t('admin.payments.retry')}
            </Button>
          </div>
        </Card>
      ) : (
        <div className='space-y-6'>
          {!current && (
            <Card radius='2xl' title={t('admin.payments.currentTitle')}>
              <p className='text-sm text-studio-ink-subtle py-4 text-center'>
                {t('admin.payments.loading')}
              </p>
            </Card>
          )}

          <form onSubmit={handleSave} noValidate>
            <Card radius='2xl' title={t('admin.payments.formTitle')} description={currentSummary}>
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
                    className={cn(adminFieldClass, errors.bankBin && 'border-studio-danger/40')}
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
                      errors.accountNo && 'border-studio-danger/40',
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
                      errors.accountName && 'border-studio-danger/40',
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
                      errors.twoFactorCode && 'border-studio-danger/40',
                    )}
                  />
                  {fieldError('twoFactorCode')}
                </div>
              </div>
              <div className='flex justify-end gap-2 mt-5'>
                <Button
                  radius='xl'
                  density='comfortable'
                  onClick={fetchAccount}
                  disabled={saving || loading}
                >
                  {t('admin.payments.reset')}
                </Button>
                <Button
                  radius='xl'
                  density='comfortable'
                  type='submit'
                  variant='primary'
                  loading={saving}
                  disabled={loading}
                >
                  {t('admin.payments.save')}
                </Button>
              </div>
            </Card>
          </form>

          {data && data.history.length > 0 && (
            <Card radius='2xl' title={t('admin.payments.historyTitle')}>
              <ul className='divide-y divide-studio-line text-sm'>
                {data.history.map((h, i) => (
                  <li
                    key={`${h.changedAt}-${i}`}
                    className='py-2 flex flex-wrap justify-between gap-2'
                  >
                    <span className='text-studio-ink'>
                      {h.bankName} · <span className='tabular-nums'>{h.accountNo}</span> ·{' '}
                      {h.accountName}
                    </span>
                    <span className='text-studio-ink-subtle'>
                      {h.changedByName ?? '—'} · {fmtDate(h.changedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
};
