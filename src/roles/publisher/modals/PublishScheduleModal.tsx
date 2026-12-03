import React, { useEffect, useState } from 'react';
import { Send, Calendar, Clock, Sparkles, CheckCircle2 } from 'lucide-react';
import { chapterService } from '@/services/chapter.service';
import {
  monetizationService,
  type ChapterLanguageStatusDto,
  type ChapterManageDto,
  type ContentLanguage,
} from '@/services/payment.service';
import { seriesService } from '@/services/series.service';
import { Modal, Spinner } from '@/shared/ui';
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
            date: new Date(scheduleDate).toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN'),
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
          <div className='p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl'>
            {error}
          </div>
        )}

        <div className='space-y-2'>
          <label className='block text-xs font-bold text-studio-ink'>
            {t('scheduleModal.releaseModeLabel')}
          </label>
          <div className='grid grid-cols-2 gap-2.5'>
            <button
              type='button'
              onClick={() => setPublishMode('now')}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                publishMode === 'now'
                  ? 'border-studio-accent bg-studio-accent-soft ring-1 ring-studio-accent'
                  : 'border-studio-line hover:border-studio-accent/60 bg-studio-paper-card'
              }`}
            >
              <div className='flex items-center gap-1.5 font-bold text-xs text-studio-ink'>
                <Sparkles className='w-3.5 h-3.5 text-studio-accent-text' />
                <span>{t('scheduleModal.publishNow')}</span>
              </div>
              <span className='text-xs text-studio-ink-muted leading-relaxed'>
                {t('scheduleModal.publishNowDesc')}
              </span>
            </button>

            <button
              type='button'
              onClick={() => setPublishMode('schedule')}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                publishMode === 'schedule'
                  ? 'border-studio-accent bg-studio-accent-soft ring-1 ring-studio-accent'
                  : 'border-studio-line hover:border-studio-accent/60 bg-studio-paper-card'
              }`}
            >
              <div className='flex items-center gap-1.5 font-bold text-xs text-studio-ink'>
                <Calendar className='w-3.5 h-3.5 text-studio-accent-text' />
                <span>{t('scheduleModal.scheduleRelease')}</span>
              </div>
              <span className='text-xs text-studio-ink-muted leading-relaxed'>
                {t('scheduleModal.scheduleReleaseDesc')}
              </span>
            </button>
          </div>
        </div>

        {publishMode === 'schedule' && (
          <div className='space-y-1.5 p-3.5 bg-studio-paper-warm border border-studio-line rounded-xl animate-in fade-in duration-150'>
            <label className='block text-xs font-semibold text-studio-ink flex items-center gap-1.5'>
              <Clock className='w-3.5 h-3.5 text-studio-accent' />
              <span>{t('scheduleModal.selectDateTime')}</span>
            </label>
            <input
              type='datetime-local'
              required
              value={scheduleDate}
              onChange={(e) => setScheduleDate(e.target.value)}
              className='w-full px-3 py-2 bg-studio-paper-card border border-studio-line rounded-lg text-xs font-mono text-studio-ink focus:outline-none focus:border-studio-accent'
            />
            <p className='text-xs text-studio-ink-muted mt-1'>{t('scheduleModal.utcNotice')}</p>
          </div>
        )}

        {manage && (
          <div className='space-y-2' data-testid='publish-editions-section'>
            <span className='block text-xs font-bold text-studio-ink'>
              {t('scheduleModal.editionsLabel')}
            </span>
            <ul className='space-y-1.5'>
              <li className='flex items-center gap-2 p-2.5 rounded-xl border border-studio-accent bg-studio-accent-soft text-xs'>
                <CheckCircle2 className='w-3.5 h-3.5 text-studio-accent-text shrink-0' />
                <span className='font-bold text-studio-ink'>{langName(originalLanguage)}</span>
                <span className='text-studio-ink-muted'>{t('scheduleModal.editionOriginal')}</span>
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
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs ${
                        selectable
                          ? 'border-studio-line bg-studio-paper-card cursor-pointer hover:border-studio-accent/60'
                          : 'border-[#E7E2D7] bg-studio-paper-warm opacity-70 cursor-not-allowed'
                      }`}
                    >
                      <input
                        type='checkbox'
                        data-testid={`publish-edition-${edition.language}`}
                        checked={checked}
                        disabled={!selectable}
                        onChange={() => toggleTranslation(edition.language)}
                        className='accent-[#F97316]'
                      />
                      <span className='font-bold text-studio-ink'>
                        {langName(edition.language)}
                      </span>
                      {edition.isMonetizationConfigured && (
                        <span className='text-studio-ink-muted whitespace-nowrap shrink-0'>
                          {edition.isPaid
                            ? `${edition.priceVnd.toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN')} VNĐ`
                            : t('scheduleModal.pricingFree')}
                        </span>
                      )}
                      {hint && (
                        <span className='ml-auto text-xs text-studio-ink-subtle'>{hint}</span>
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
            <label className='block text-xs font-bold text-studio-ink'>
              {t('scheduleModal.pricingLabel', { lang: originalLanguage.toUpperCase() })}
            </label>
            {!needsPricing && originalEdition ? (
              <p className='text-xs text-studio-ink-muted' data-testid='publish-pricing-summary'>
                {originalEdition.isPaid
                  ? t('scheduleModal.pricingPaidSummary', {
                      price: originalEdition.priceVnd.toLocaleString(
                        lang === 'en' ? 'en-US' : 'vi-VN',
                      ),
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
                      className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        priceType === type
                          ? 'border-studio-accent bg-studio-accent-soft ring-1 ring-studio-accent'
                          : 'border-studio-line hover:border-studio-accent/60 bg-studio-paper-card'
                      }`}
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
                        className='px-2.5 py-1.5 rounded-lg border border-studio-line bg-studio-paper-card text-xs font-mono'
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
                        className='px-2.5 py-1.5 rounded-lg border border-studio-line bg-studio-paper-card text-xs font-mono'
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
          className='p-3 rounded-xl bg-studio-paper-warm border border-studio-line text-xs text-studio-ink space-y-1'
        >
          <div className='font-bold'>
            {publishMode === 'now'
              ? lang === 'en'
                ? `Publishing Chapter ${chapterNumber} — ${langName(originalLanguage)} (${originalLanguage.toUpperCase()})`
                : `Xuất bản Chương ${chapterNumber} — ${langName(originalLanguage)} (${originalLanguage.toUpperCase()})`
              : lang === 'en'
                ? `Scheduling Chapter ${chapterNumber} — ${langName(originalLanguage)} (${originalLanguage.toUpperCase()})`
                : `Lên lịch Chương ${chapterNumber} — ${langName(originalLanguage)} (${originalLanguage.toUpperCase()})`}
            {' — '}
            <span className='font-mono text-studio-accent-text'>
              {needsPricing
                ? priceType === 'paid' && price
                  ? `${Number(price).toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN')} VND`
                  : priceType === 'free'
                    ? lang === 'en'
                      ? 'Free'
                      : 'Miễn phí'
                    : lang === 'en'
                      ? 'Price not selected'
                      : 'Chưa chọn giá'
                : originalEdition?.isPaid
                  ? `${originalEdition.priceVnd.toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN')} VND`
                  : lang === 'en'
                    ? 'Free'
                    : 'Miễn phí'}
            </span>
          </div>
          {translationsToPublish.length > 0 && (
            <div className='text-xs text-studio-ink-muted'>
              {lang === 'en' ? 'Also publishing translations:' : 'Phát hành kèm bản dịch:'}{' '}
              <strong>
                {translationsToPublish.map((c) => `${langName(c)} (${c.toUpperCase()})`).join(', ')}
              </strong>
            </div>
          )}
        </div>

        <div className='p-3 bg-amber-50/60 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed'>
          <strong>{t('scheduleModal.importantNoteLabel')}</strong>{' '}
          {t('scheduleModal.importantNoteBefore')} <code>Published</code>{' '}
          {t('scheduleModal.importantNoteAfter')}
        </div>

        {/* Action buttons */}
        <div className='flex items-center justify-end gap-2 pt-2 border-t border-studio-line'>
          <button
            type='button'
            onClick={onClose}
            disabled={loading}
            className='px-3.5 py-1.5 text-xs text-studio-ink-muted hover:bg-studio-paper hover:text-studio-ink rounded-xl border border-studio-line transition-colors cursor-pointer'
          >
            {t('common.actions.cancel')}
          </button>
          <button
            type='submit'
            data-testid='publish-submit'
            disabled={loading || (needsPricing && priceType === null)}
            className='px-4 py-1.5 text-xs font-semibold bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink rounded-xl shadow-xs flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer active:scale-95'
          >
            {loading ? <Spinner size='sm' tone='current' /> : <Send className='w-3.5 h-3.5' />}
            <span>
              {publishMode === 'now'
                ? t('scheduleModal.confirmPublish')
                : t('scheduleModal.confirmSchedule')}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
