import React, { useState } from 'react';
import { isAxiosError } from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, Clock, QrCode, ShieldCheck } from 'lucide-react';
import {
  paymentService,
  buildVietQrImageUrl,
  toBankAccountName,
  POPULAR_VIETNAM_BANKS,
} from '@/services/payment.service';
import { useTranslation } from '@/lib/i18n';
import { studioBankAccountKey } from './paymentKeys';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  Select,
  Spinner,
} from '@/shared/ui';

const SAMPLE_ORDER_CODE = 'PF123456';
const SAMPLE_AMOUNT_VND = 10000;

interface BankForm {
  bankBin: string;
  bankName: string;
  accountNo: string;
  accountName: string;
}

interface StudioBankAccountCardProps {
  workspaceId: string;
  onShowToast?: (title: string, desc: string, variant?: 'success' | 'error') => void;
}

/**
 * Q52: tài khoản ngân hàng Studio nhận tiền độc giả mở khoá chương bằng VietQR. Producer/Owner đổi (bắt buộc 2FA),
 * Publisher của Studio chỉ xem. Chưa khai thì độc giả chuyển vào tài khoản nền tảng và chờ xác nhận tự động.
 */
export const StudioBankAccountCard: React.FC<StudioBankAccountCardProps> = ({
  workspaceId,
  onShowToast,
}) => {
  const { t, lang } = useTranslation('payments');
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: studioBankAccountKey(workspaceId),
    queryFn: () => paymentService.getStudioBankAccount(workspaceId),
  });
  const current = query.data?.current ?? null;
  const canEdit = query.data?.canEdit ?? false;

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<BankForm | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');

  const startEdit = () => {
    const bank = POPULAR_VIETNAM_BANKS[0];
    setForm(
      current
        ? {
            bankBin: current.bankBin,
            bankName: current.bankName,
            accountNo: current.accountNo,
            accountName: current.accountName,
          }
        : { bankBin: bank.bin, bankName: bank.name, accountNo: '', accountName: '' },
    );
    setTwoFactorCode('');
    setEditing(true);
  };

  const save = useMutation({
    mutationFn: (f: BankForm) =>
      paymentService.updateStudioBankAccount(workspaceId, {
        bankBin: f.bankBin,
        bankName: f.bankName,
        accountNo: f.accountNo.trim(),
        accountName: f.accountName.trim(),
        twoFactorCode: twoFactorCode.trim(),
      }),
    onSuccess: (saved) => {
      setEditing(false);
      void queryClient.invalidateQueries({ queryKey: studioBankAccountKey(workspaceId) });
      onShowToast?.(
        t('studioBank.savedTitle'),
        t('studioBank.savedDesc', { accountNo: saved.accountNo, bankName: saved.bankName }),
        'success',
      );
    },
    onSettled: () => setTwoFactorCode(''),
  });

  // 403 mang lý do cụ thể (chưa bật 2FA, không phải Producer); câu chung của mã FORBIDDEN che mất lý do.
  const saveError = save.error
    ? (isAxiosError(save.error) && typeof save.error.response?.data?.message === 'string'
        ? save.error.response.data.message
        : getApiErrorMessage(save.error)) || t('toast.bankErrorDesc')
    : null;

  const formValid =
    !!form &&
    /^\d{6,19}$/.test(form.accountNo.trim()) &&
    form.accountName.trim().length >= 3 &&
    twoFactorCode.trim().length >= 6;

  const previewUrl =
    form && /^\d{6,19}$/.test(form.accountNo)
      ? buildVietQrImageUrl({
          bankBin: form.bankBin,
          bankAccountNo: form.accountNo,
          amount: SAMPLE_AMOUNT_VND,
          addInfo: SAMPLE_ORDER_CODE,
          accountName: form.accountName.trim() || 'STUDIO',
        })
      : '';

  const formatDate = (iso?: string | null) =>
    iso
      ? new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'short' }).format(
          new Date(iso),
        )
      : '—';

  return (
    <Card as='section' padding='none'>
      <CardHeader
        icon={<Building2 className='w-4 h-4' />}
        title={t('studioBank.title')}
        subtitle={t('studioBank.subtitle')}
        actions={
          canEdit && !editing ? (
            <Button size='sm' onClick={startEdit}>
              {current ? t('studioBank.change') : t('studioBank.setup')}
            </Button>
          ) : null
        }
      />
      <CardBody className='space-y-4'>
        {query.isLoading ? (
          <Spinner size='md' tone='muted' label={t('common.loading')} className='mx-auto my-6' />
        ) : query.isError ? (
          <Alert tone='danger'>{getApiErrorMessage(query.error) || t('toast.loadErrorDesc')}</Alert>
        ) : editing && form ? (
          <form
            className='grid grid-cols-1 md:grid-cols-[1fr_auto] gap-6'
            onSubmit={(e) => {
              e.preventDefault();
              if (formValid && !save.isPending) save.mutate(form);
            }}
          >
            <div className='space-y-3'>
              {saveError && <Alert tone='danger'>{saveError}</Alert>}
              <Field label={t('bank.bankLabel')} required>
                <Select
                  value={form.bankBin}
                  onChange={(e) => {
                    const found = POPULAR_VIETNAM_BANKS.find((b) => b.bin === e.target.value);
                    setForm({
                      ...form,
                      bankBin: e.target.value,
                      bankName: found?.name ?? form.bankName,
                    });
                  }}
                >
                  {!POPULAR_VIETNAM_BANKS.some((b) => b.bin === form.bankBin) && (
                    <option value={form.bankBin}>
                      {form.bankName || form.bankBin} ({form.bankBin})
                    </option>
                  )}
                  {POPULAR_VIETNAM_BANKS.map((b) => (
                    <option key={b.bin} value={b.bin}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label={t('bank.accountNoLabel')}
                required
                error={
                  form.accountNo && !/^\d{6,19}$/.test(form.accountNo)
                    ? t('bank.accountNoInvalid')
                    : undefined
                }
              >
                <Input
                  inputMode='numeric'
                  placeholder='0123456789'
                  className='font-mono tracking-wider'
                  value={form.accountNo}
                  onChange={(e) =>
                    setForm({ ...form, accountNo: e.target.value.replace(/\D/g, '') })
                  }
                />
              </Field>
              <Field label={t('bank.accountNameLabel')} hint={t('bank.accountNameHint')} required>
                <Input
                  placeholder='NGUYEN VAN A'
                  className='font-mono uppercase tracking-wider'
                  value={form.accountName}
                  onChange={(e) =>
                    setForm({ ...form, accountName: toBankAccountName(e.target.value) })
                  }
                />
              </Field>
              <Field label={t('bank.twoFactorLabel')} hint={t('studioBank.twoFactorHint')} required>
                <Input
                  autoComplete='one-time-code'
                  placeholder='123456'
                  className='font-mono tracking-wider'
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value.slice(0, 11))}
                />
              </Field>
              <div className='flex justify-end gap-2 pt-1'>
                <Button variant='secondary' size='sm' onClick={() => setEditing(false)}>
                  {t('actions.cancel')}
                </Button>
                <Button
                  type='submit'
                  variant='primary'
                  size='sm'
                  disabled={!formValid}
                  loading={save.isPending}
                  leadingIcon={<Check />}
                >
                  {t('studioBank.save')}
                </Button>
              </div>
            </div>
            <div className='flex flex-col items-center gap-2 text-center'>
              <p className='text-xs font-semibold text-studio-ink-muted inline-flex items-center gap-1.5'>
                <QrCode className='w-3.5 h-3.5' />
                {t('bank.previewTitle')}
              </p>
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={t('bank.previewTitle')}
                  width={192}
                  height={192}
                  className='w-48 h-48 object-contain rounded-xl border border-studio-line-soft p-2'
                />
              ) : (
                <div className='w-48 h-48 rounded-xl border-2 border-dashed border-studio-line-soft flex items-center justify-center text-xs text-studio-ink-subtle p-4'>
                  {t('bank.previewEmpty')}
                </div>
              )}
              <p className='text-xs text-studio-ink-subtle'>
                {t('bank.previewSample', {
                  amount: new Intl.NumberFormat(lang).format(SAMPLE_AMOUNT_VND) + ' ₫',
                  code: SAMPLE_ORDER_CODE,
                })}
              </p>
            </div>
          </form>
        ) : current ? (
          <dl className='grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm'>
            <div>
              <dt className='text-xs text-studio-ink-subtle'>{t('bank.bankLabel')}</dt>
              <dd className='font-semibold text-studio-ink'>{current.bankName}</dd>
            </div>
            <div>
              <dt className='text-xs text-studio-ink-subtle'>{t('bank.accountNoLabel')}</dt>
              <dd className='font-mono font-semibold text-studio-ink tracking-wider'>
                {current.accountNo}
              </dd>
            </div>
            <div>
              <dt className='text-xs text-studio-ink-subtle'>{t('studioBank.holder')}</dt>
              <dd className='font-mono font-semibold text-studio-ink'>{current.accountName}</dd>
            </div>
          </dl>
        ) : (
          <Alert tone='warning'>{t('studioBank.notConfigured')}</Alert>
        )}

        {!editing && !canEdit && !query.isLoading && (
          <p className='text-xs text-studio-ink-subtle inline-flex items-center gap-1.5'>
            <ShieldCheck className='w-3.5 h-3.5' />
            {t('studioBank.readOnly')}
          </p>
        )}

        {!editing && (query.data?.history.length ?? 0) > 0 && (
          <details className='text-xs'>
            <summary className='cursor-pointer text-studio-ink-muted inline-flex items-center gap-1.5'>
              <Clock className='w-3.5 h-3.5' />
              {t('bank.historyTitle')} ({query.data!.history.length})
            </summary>
            <ul className='mt-2 divide-y divide-studio-line-soft'>
              {query.data!.history.map((h, i) => (
                <li
                  key={`${h.changedAt}-${h.accountNo}`}
                  className='py-2 flex flex-wrap items-center justify-between gap-2'
                >
                  <span className='font-mono text-studio-ink'>
                    {h.bankName} • {h.accountNo} • {h.accountName}
                    {i === 0 && (
                      <span className='ml-2 font-sans font-semibold text-emerald-700'>
                        {t('bank.historyCurrent')}
                      </span>
                    )}
                  </span>
                  <span className='text-studio-ink-subtle'>
                    {t('bank.historyChangedBy', {
                      name: h.changedByName || '—',
                      date: formatDate(h.changedAt),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardBody>
    </Card>
  );
};
