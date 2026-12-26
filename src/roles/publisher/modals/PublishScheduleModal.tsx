import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { chapterService } from '@/services/chapter.service';
import {
  monetizationService,
  type ChapterLanguageStatusDto,
  type ChapterManageDto,
  type ContentLanguage,
} from '@/services/payment.service';
import { seriesService } from '@/services/series.service';
import { Button, Modal, Tabs } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';

interface PublishScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  chapterId: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  onSuccess: () => void;
  onShowToast?: (title: string, desc: string) => void;
}

type TranslationState = 'selectable' | 'published' | 'notApproved' | 'needsPricing';

/** D1/BR-34: trạng thái của một ấn bản dịch khi Publisher phát hành chương. */
const translationState = (edition: ChapterLanguageStatusDto): TranslationState => {
  if (edition.isAvailable || edition.editionStatus === 'Published') return 'published';
  if (edition.editionStatus !== 'Approved') return 'notApproved';
  if (!(edition.isPricingConfigured ?? edition.isMonetizationConfigured)) return 'needsPricing';
  if (edition.publishBlockers?.length) return 'notApproved';
  return 'selectable';
};

export const PublishScheduleModal: React.FC<PublishScheduleModalProps> = ({
  isOpen,
  onClose,
  chapterId,
  chapterNumber,
  chapterTitle,
  onSuccess,
  onShowToast,
}) => {
  const { t, lang } = useTranslation('publisher');
  const { t: tPay } = useTranslation('payments');
  const langName = (code: string) => tPay(`lang.${code}`, code.toUpperCase());
  const [publishMode, setPublishMode] = useState<'now' | 'schedule'>('now');
  const [scheduleDate, setScheduleDate] = useState(() => {
    // Default to tomorrow at 09:00 AM
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    const tzOffset = tomorrow.getTimezoneOffset() * 60000;
    return new Date(tomorrow.getTime() - tzOffset).toISOString().slice(0, 16);
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // D4: ấn bản ngôn ngữ gốc phải được chốt Free/Trả phí trước khi chương phát hành
  const [manage, setManage] = useState<ChapterManageDto | null>(null);
  const [originalLanguage, setOriginalLanguage] = useState<ContentLanguage>('vi');
  const [priceType, setPriceType] = useState<'free' | 'paid' | null>(null);
  const [price, setPrice] = useState('');
  const [previewPages, setPreviewPages] = useState(1);
  // D1: ấn bản dịch (Approved, đã đặt giá) Publisher chọn phát hành cùng lúc với chương
  const [selectedTranslations, setSelectedTranslations] = useState<ContentLanguage[]>([]);

  useEffect(() => {
    if (!isOpen || !chapterId) return;
    let alive = true;
    (async () => {
      try {
        const m = await monetizationService.getChapterManage(chapterId);
        if (!alive) return;
        setManage(m);
        const series = await seriesService.getSeriesById(m.seriesId).catch(() => null);
        if (!alive) return;
        const original = (series?.originalLanguage as ContentLanguage | undefined) ?? 'vi';
        setOriginalLanguage(original);
        setSelectedTranslations(
          m.languages
            .filter((l) => l.language !== original && translationState(l) === 'selectable')
            .map((l) => l.language),
        );
      } catch {
        // Không đọc được cấu hình giá: BE vẫn chặn phát hành nếu chưa đặt giá (D4)
      }
    })();
    return () => {
      alive = false;
    };
  }, [isOpen, chapterId]);

  const originalEdition: ChapterLanguageStatusDto | undefined = manage?.languages.find(
    (l) => l.language === originalLanguage,
  );
  const needsPricing =
    !!manage &&
    !(originalEdition?.isPricingConfigured ?? originalEdition?.isMonetizationConfigured);
  const translations = manage?.languages.filter((l) => l.language !== originalLanguage) ?? [];
  // BE chỉ hẹn giờ được ấn bản gốc (qua chương); ấn bản dịch phát hành ngay.
  const translationsToPublish = publishMode === 'now' ? selectedTranslations : [];
  const toggleTranslation = (code: ContentLanguage) =>
    setSelectedTranslations((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  const pageCount = manage?.pages.length ?? 0;
  const priceNumber = Number(price);
  const pricingError = !needsPricing
    ? null
    : priceType === null
      ? t('scheduleModal.pricingRequired')
      : priceType === 'paid' &&
          !(
            Number.isInteger(priceNumber) &&
            priceNumber >= (manage?.minPriceVnd ?? 1) &&
            priceNumber <= (manage?.maxPriceVnd ?? Number.MAX_SAFE_INTEGER)
          )
        ? t('scheduleModal.priceInvalid', {
            min: manage?.minPriceVnd ?? 0,
            max: manage?.maxPriceVnd ?? 0,
          })
        : priceType === 'paid' && !(previewPages >= 0 && previewPages < pageCount)
          ? t('scheduleModal.previewInvalid', { max: Math.max(0, pageCount - 1) })
          : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      let isoUtc: string | null = null;
      if (publishMode === 'schedule') {
        const selected = new Date(scheduleDate);
        if (isNaN(selected.getTime())) {
          setError(t('scheduleModal.invalidTime'));
          setLoading(false);
          return;
        }
        if (selected.getTime() <= Date.now() + 60000) {
          setError(t('scheduleModal.futureTimeRequired'));
          setLoading(false);
          return;
        }
        isoUtc = selected.toISOString();
      }

      if (needsPricing) {
        if (pricingError) {
          setError(pricingError);
          setLoading(false);
          return;
        }
        await monetizationService.setEditionMonetization(chapterId, originalLanguage, {
          isPaid: priceType === 'paid',
          priceVnd: priceType === 'paid' ? priceNumber : 0,
          freePreviewPages: priceType === 'paid' ? previewPages : 0,
        });
      }

      await chapterService.publishChapter(chapterId, isoUtc);

      // Chương đã phát hành (kèm ấn bản gốc); phát hành tiếp từng ấn bản dịch đã chọn.
      const published: string[] = [langName(originalLanguage)];
      const failures: string[] = [];
      for (const code of translationsToPublish) {
        try {
          await monetizationService.publishLanguageEdition(chapterId, code);
          published.push(langName(code));
        } catch (err) {
          failures.push(
            t('scheduleModal.editionPublishFailed', {
              language: langName(code),
              reason: getApiErrorMessage(err) || t('scheduleModal.publishError'),
            }),
          );
        }
      }

      if (failures.length > 0) {
        onShowToast?.(t('scheduleModal.publishPartialTitle'), failures.join(' '));
      } else if (publishMode === 'now') {
        onShowToast?.(
          t('scheduleModal.publishSuccessTitle'),
          t('scheduleModal.publishSuccessDesc', { chapterNumber, languages: published.join(', ') }),
        );
      } else {
        onShowToast?.(
          t('scheduleModal.scheduleSuccessTitle'),
          t('scheduleModal.scheduleSuccessDesc', {
            chapterNumber,
            date: new Intl.DateTimeFormat(lang, {
              dateStyle: 'short',
              timeStyle: 'short',
            }).format(new Date(scheduleDate)),
          }),
        );
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || t('scheduleModal.publishError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      className='rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input:not([type=checkbox])]:min-h-10'
      isOpen={isOpen}
      onClose={onClose}
      size='md'
      title={t('scheduleModal.title')}
      description={t('scheduleModal.description', {
        chapterNumber,
        title: chapterTitle || t('scheduleModal.untitled'),
      })}
      closeLabel={t('common.actions.close')}
    >
      <form onSubmit={handleSubmit} className='space-y-4'>
        {error && (
          <div role='alert' className='text-sm text-studio-danger'>
            {error}
          </div>
        )}

        <Tabs
          idPrefix='release'
          aria-label={t('scheduleModal.releaseModeLabel')}
          value={publishMode}
          onChange={(id) => setPublishMode(id as typeof publishMode)}
          items={[
            { id: 'now', label: t('scheduleModal.publishNow') },
            { id: 'schedule', label: t('scheduleModal.scheduleRelease') },
          ]}
        />
        <div
          role='tabpanel'
          id={`release-panel-${publishMode}`}
          aria-labelledby={`release-tab-${publishMode}`}
          className='space-y-4'
        >
          {publishMode === 'schedule' && (
            <div className='space-y-2'>
              <label htmlFor='publish-time' className='block text-sm font-semibold'>
                <span>{t('scheduleModal.selectDateTime')}</span>
              </label>
              <input
                id='publish-time'
                type='datetime-local'
                required
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className='w-full px-3 py-2 min-w-0 bg-studio-paper-pure border border-studio-line rounded-none text-xs font-mono text-studio-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent focus:border-studio-accent'
              />
              <p className='text-xs text-studio-ink-muted mt-1'>{t('scheduleModal.utcNotice')}</p>
            </div>
          )}

          {manage && (
            <div className='space-y-2' data-testid='publish-editions-section'>
              <span className='block text-xs font-bold text-studio-ink'>
                {t('scheduleModal.editionsLabel')}
              </span>
              <ul className='divide-y divide-studio-line-soft'>
                <li className='flex flex-wrap items-center gap-2 py-2 text-xs'>
                  <span className='font-bold text-studio-ink'>{langName(originalLanguage)}</span>
                  <span className='text-studio-ink-muted'>
                    {t('scheduleModal.editionOriginal')}
                  </span>
                </li>
                {translations.map((edition) => {
                  const state = translationState(edition);
                  const selectable = state === 'selectable' && publishMode === 'now';
                  const checked = selectable && selectedTranslations.includes(edition.language);
                  const hint =
                    state === 'published'
                      ? t('scheduleModal.editionPublished')
                      : state === 'notApproved'
                        ? t('scheduleModal.editionNotApproved')
                        : state === 'needsPricing'
                          ? t('scheduleModal.editionNeedsPricing')
                          : publishMode === 'schedule'
                            ? t('scheduleModal.editionScheduleNote')
                            : null;
                  return (
                    <li key={edition.language}>
                      <label
                        className={`flex min-h-10 flex-wrap items-center gap-2 py-2 text-xs ${selectable ? 'cursor-pointer hover:bg-studio-hover' : 'cursor-not-allowed'}`}
                      >
                        <input
                          type='checkbox'
                          data-testid={`publish-edition-${edition.language}`}
                          checked={checked}
                          disabled={!selectable}
                          onChange={() => toggleTranslation(edition.language)}
                          className='accent-studio-accent'
                        />
                        <span className='font-bold text-studio-ink'>
                          {langName(edition.language)}
                        </span>
                        {edition.isMonetizationConfigured && (
                          <span className='text-studio-ink-muted whitespace-nowrap shrink-0'>
                            {edition.isPaid
                              ? t('scheduleModal.summaryPrice', {
                                  price: new Intl.NumberFormat(lang).format(edition.priceVnd),
                                })
                              : t('scheduleModal.pricingFree')}
                          </span>
                        )}
                        {!edition.isHandedOver && edition.sendBackReason && (
                          <StatusText tone='rework'>
                            {tPay('edition.sendBack.sentNote', { reason: edition.sendBackReason })}
                          </StatusText>
                        )}
                        {edition.publishBlockers?.length
                          ? edition.publishBlockers.map((reason) => (
                              <StatusText tone='waiting' key={reason}>
                                {tPay(`edition.publishBlockers.${reason}`)}
                              </StatusText>
                            ))
                          : hint && (
                              <StatusText tone={state === 'published' ? 'done' : 'waiting'}>
                                {hint}
                              </StatusText>
                            )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {manage && (
            <div className='space-y-2' data-testid='publish-pricing-section'>
              <h3 className='block text-xs font-bold text-studio-ink'>
                {t('scheduleModal.pricingLabel', { lang: originalLanguage.toUpperCase() })}
              </h3>
              {!needsPricing && originalEdition ? (
                <p className='text-xs text-studio-ink-muted' data-testid='publish-pricing-summary'>
                  {originalEdition.isPaid
                    ? t('scheduleModal.pricingPaidSummary', {
                        price: new Intl.NumberFormat(lang).format(originalEdition.priceVnd),
                        preview: originalEdition.freePreviewPages,
                      })
                    : t('scheduleModal.pricingFreeSummary')}
                </p>
              ) : (
                <>
                  <div className='grid grid-cols-2 gap-2.5'>
                    {(['free', 'paid'] as const).map((type) => (
                      <button
                        key={type}
                        type='button'
                        data-testid={`publish-pricing-${type}`}
                        aria-pressed={priceType === type}
                        disabled={type === 'paid' && pageCount < 2}
                        onClick={() => setPriceType(type)}
                        className={`focus-ring min-h-10 border p-2 text-sm disabled:opacity-40 ${priceType === type ? 'border-studio-ink font-bold' : 'border-studio-line-control'}`}
                      >
                        {type === 'free'
                          ? t('scheduleModal.pricingFree')
                          : t('scheduleModal.pricingPaid')}
                      </button>
                    ))}
                  </div>
                  {priceType === 'paid' && (
                    <div className='grid grid-cols-2 gap-2.5'>
                      <label className='flex flex-col gap-1 text-xs text-studio-ink-muted'>
                        {t('scheduleModal.priceLabel')}
                        <input
                          type='number'
                          inputMode='numeric'
                          data-testid='publish-pricing-price'
                          min={manage.minPriceVnd}
                          max={manage.maxPriceVnd}
                          value={price}
                          onChange={(e) => setPrice(e.target.value)}
                          className='px-2.5 py-1.5 rounded-none border border-studio-line min-w-0 bg-studio-paper-pure text-xs font-mono'
                        />
                      </label>
                      <label className='flex flex-col gap-1 text-xs text-studio-ink-muted'>
                        {t('scheduleModal.previewLabel', { total: pageCount })}
                        <input
                          type='number'
                          inputMode='numeric'
                          data-testid='publish-pricing-preview'
                          min={0}
                          max={Math.max(0, pageCount - 1)}
                          value={previewPages}
                          onChange={(e) => setPreviewPages(Number(e.target.value))}
                          className='px-2.5 py-1.5 rounded-none border border-studio-line min-w-0 bg-studio-paper-pure text-xs font-mono'
                        />
                      </label>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Explicit Release Confirmation Summary */}
          <div
            data-testid='publish-confirmation-summary'
            className='border-t border-studio-line pt-3 text-sm text-studio-ink space-y-1'
          >
            <div className='font-bold'>
              {t(
                publishMode === 'now'
                  ? 'scheduleModal.summaryPublishNow'
                  : 'scheduleModal.summarySchedule',
                {
                  chapterNumber,
                  language: langName(originalLanguage),
                  code: originalLanguage.toUpperCase(),
                },
              )}
              {needsPricing && (
                <span className='font-mono'>
                  {' '}
                  —
                  {priceType === 'paid' && price
                    ? t('scheduleModal.summaryPrice', {
                        price: new Intl.NumberFormat(lang).format(Number(price)),
                      })
                    : priceType === 'free'
                      ? t('scheduleModal.summaryFree')
                      : t('scheduleModal.summaryNoPrice')}
                </span>
              )}
            </div>
            {translationsToPublish.length > 0 && (
              <div className='text-xs text-studio-ink-muted'>
                {t('scheduleModal.summaryAlsoTranslations')}{' '}
                <strong>
                  {translationsToPublish
                    .map((c) => `${langName(c)} (${c.toUpperCase()})`)
                    .join(', ')}
                </strong>
              </div>
            )}
          </div>
        </div>

        <div className='text-xs text-studio-ink-muted leading-relaxed'>
          <strong>{t('scheduleModal.importantNoteLabel')}</strong>{' '}
          {t('scheduleModal.importantNoteBefore')}{' '}
          <strong>{t('scheduleModal.publishedLabel')}</strong>{' '}
          {t('scheduleModal.importantNoteAfter')}
        </div>

        {/* Action buttons */}
        <div className='flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-studio-line'>
          <Button size='sm' onClick={onClose} disabled={loading}>
            {t('common.actions.cancel')}
          </Button>
          <Button
            type='submit'
            size='sm'
            variant='primary'
            data-testid='publish-submit'
            disabled={needsPricing && priceType === null}
            loading={loading}
            leadingIcon={<Send />}
          >
            {publishMode === 'now'
              ? t('scheduleModal.confirmPublish')
              : t('scheduleModal.confirmSchedule')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
