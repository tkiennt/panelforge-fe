import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import { ArrowLeft, Eye, Lock, ImageOff, Send, Undo2 } from 'lucide-react';
import { seriesService } from '@/services/series.service';
import { useTranslation } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';
import { useToast } from '@/shared/context/ToastContext';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import {
  CONTENT_LANGUAGES,
  isContentLanguage,
  monetizationService,
  type ChapterInsightDto,
  type ChapterLanguageStatusDto,
  type ChapterManageDto,
  type ContentLanguage,
} from '@/services/payment.service';
import { LanguageFilter, StatCards } from '../components/MonetizationWidgets';
import { useMoney } from '../components/useMoney';
import {
  formatContentLanguageName,
  formatEditionPricingLabel,
  getEditionStatusDisplay,
} from '@/shared/lib/multilingual';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { Button, Tabs, Spinner } from '@/shared/ui';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { chapterEditionService } from '@/services/chapter-edition.service';

type Section = 'general' | 'editions';

/**
 * Publisher → bộ truyện → chương: sidebar General (số liệu chương, lọc theo ngôn ngữ) và Manage → Ấn bản & giá.
 * BR-33 / D4: mỗi ấn bản ngôn ngữ có loại Free/Trả phí, giá VNĐ và N trang đầu xem trước riêng; Publisher phải chốt
 * Free hoặc Trả phí trước khi phát hành. Mua ấn bản mở mọi trang của đúng ngôn ngữ đó.
 */
export const PublisherChapterManageView: React.FC = () => {
  const { t, lang: uiLang } = useTranslation('payments');
  const { workspaceId = '', seriesId = '', chapterId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const urlSection = searchParams.get('section');
  const urlLangParam = searchParams.get('lang');
  const initialLang: ContentLanguage = isContentLanguage(urlLangParam) ? urlLangParam : 'vi';
  const [section, setSectionState] = useState<Section>(
    urlSection === 'editions' ? 'editions' : 'general',
  );
  const [selectedLang, setSelectedLangState] = useState<ContentLanguage>(initialLang);
  const [manage, setManage] = useState<ChapterManageDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setSection = (next: Section) => {
    setSectionState(next);
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('section', next);
        return p;
      },
      { replace: true },
    );
  };

  const setSelectedLang = (next: ContentLanguage) => {
    setSelectedLangState(next);
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('lang', next);
        return p;
      },
      { replace: true },
    );
  };

  const reload = useCallback(async () => {
    try {
      setManage(await monetizationService.getChapterManage(chapterId));
      setError(null);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [chapterId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onSaved = (next: ChapterManageDto) => {
    setManage(next);
    toast.success(t('manage.saved'), '');
  };
  const onError = (err: unknown) => toast.error(t('manage.saveError'), getApiErrorMessage(err));

  return (
    <div className='min-w-0 space-y-4 px-4 py-4 md:px-7 md:pt-5 md:pb-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_a]:min-h-10 max-sm:[&_input:not([type=checkbox]):not([type=radio])]:min-h-10 max-sm:[&_select]:min-h-10'>
      <div className='flex flex-wrap items-center gap-3 normal-case tracking-normal font-normal'>
        <Link
          to={publisherPaths.seriesPricing(workspaceId, seriesId)}
          className='focus-ring inline-flex items-center gap-1 text-sm text-studio-ink-muted hover:underline'
        >
          <ArrowLeft className='w-3.5 h-3.5' />
          {t('insights.publishingMatrix')}
        </Link>
        <span className='text-xs text-studio-ink-subtle'>|</span>
        <Link
          to={publisherPaths.seriesRevenue(workspaceId, seriesId)}
          className='focus-ring inline-flex items-center gap-1 text-sm text-studio-ink-muted hover:underline'
        >
          {t('manage.backToSeries')}
        </Link>
      </div>
      <header className='flex flex-wrap items-center gap-3'>
        <h1 className='text-xl font-bold [overflow-wrap:anywhere]'>
          {manage ? t('insights.chapterLabel', { number: manage.chapterNumber }) : '…'}
          {manage?.title && (
            <span className='font-normal text-studio-ink-muted'> · {manage.title}</span>
          )}
        </h1>
        {manage && (
          <>
            <span className='text-xs text-studio-ink-muted'>
              {t('manage.pagesCount', { count: manage.pages.length })}
            </span>
            <StatusText tone={manage.isPublished ? 'done' : 'waiting'}>
              {manage.isPublished ? t('manage.available') : t('insights.unpublished')}
            </StatusText>
          </>
        )}
      </header>
      <Tabs
        idPrefix='chapter'
        aria-label={t('manage.sidebarManage')}
        value={section}
        onChange={(id) => setSection(id as Section)}
        items={[
          { id: 'general', label: t('manage.general') },
          { id: 'editions', label: t('edition.navLabel') },
        ]}
      />

      <div
        role='tabpanel'
        id={`chapter-panel-${section}`}
        aria-labelledby={`chapter-tab-${section}`}
        className='min-w-0'
      >
        {error && (
          <div role='alert' className='py-3 text-studio-danger text-sm'>
            {error}
          </div>
        )}
        {loading ? (
          <div className='flex justify-center py-16 text-studio-ink-subtle'>
            <Spinner size='md' tone='muted' label={t('common.loading')} />
          </div>
        ) : (
          manage && (
            <>
              {section === 'general' && (
                <GeneralSection
                  seriesId={seriesId}
                  chapterId={chapterId}
                  initialLanguage={isContentLanguage(urlLangParam) ? urlLangParam : ''}
                />
              )}
              {section === 'editions' && (
                <EditionsSection
                  manage={manage}
                  language={selectedLang}
                  onLanguageChange={setSelectedLang}
                  onSaved={onSaved}
                  onError={onError}
                  onReload={reload}
                />
              )}
            </>
          )
        )}
      </div>
    </div>
  );
};

// ─── General ──────────────────────────────────────────────────────────────────

const GeneralSection: React.FC<{
  seriesId: string;
  chapterId: string;
  initialLanguage?: ContentLanguage | '';
}> = ({ seriesId, chapterId, initialLanguage = '' }) => {
  const { t } = useTranslation('payments');
  const [language, setLanguage] = useState<ContentLanguage | ''>(initialLanguage);
  const [chapter, setChapter] = useState<ChapterInsightDto | null>(null);
  const [rating, setRating] = useState<{ avg: number; count: number }>({ avg: 0, count: 0 });
  const [insightState, setInsightState] = useState<'loading' | 'error' | 'ready'>('loading');
  useEffect(() => {
    let mounted = true;
    setInsightState('loading');
    monetizationService
      .getSeriesInsights(seriesId, language || undefined)
      .then((res) => {
        if (!mounted) return;
        setInsightState('ready');
        setChapter(res.chapters.find((c) => c.chapterId === chapterId) ?? null);
        setRating({ avg: res.totals.ratingAverage, count: res.totals.ratingCount });
      })
      .catch(() => {
        if (mounted) {
          setChapter(null);
          setInsightState('error');
        }
      });
    return () => {
      mounted = false;
    };
  }, [seriesId, chapterId, language]);

  return (
    <div className='space-y-4'>
      <LanguageFilter value={language} onChange={setLanguage} />
      <div
        className='space-y-3'
        role='tabpanel'
        id={`language-panel-${language || 'all'}`}
        aria-labelledby={`language-tab-${language || 'all'}`}
      >
        {insightState === 'error' ? (
          <p role='alert' className='text-sm text-studio-danger'>
            {t('publisher.insightsError')}
          </p>
        ) : insightState === 'loading' ? (
          <div className='flex justify-center py-10 text-studio-ink-subtle'>
            <Spinner size='md' tone='muted' label={t('common.loading')} />
          </div>
        ) : chapter ? (
          <StatCards stats={chapter.stats} showRating={false} />
        ) : (
          <p className='text-sm text-studio-ink-muted'>{t('publisher.noActivity')}</p>
        )}
        {insightState === 'ready' && rating.count > 0 && (
          <p className='text-xs text-studio-ink-muted'>
            {t('manage.ratingSeriesOnly', { avg: rating.avg.toFixed(1), count: rating.count })}
          </p>
        )}
      </div>
    </div>
  );
};

// ─── Ấn bản & giá (BR-33 / D4) ───────────────────────────────────────────────

type PricingType = 'free' | 'paid' | null;

interface Draft {
  type: PricingType;
  price: string;
  preview: number;
  reason: string;
}

const draftOf = (ed: ChapterLanguageStatusDto | undefined): Draft => ({
  type: !ed?.isMonetizationConfigured ? null : ed.isPaid ? 'paid' : 'free',
  price: ed?.isMonetizationConfigured && ed.isPaid ? String(ed.priceVnd) : '',
  preview: ed?.isMonetizationConfigured && ed.isPaid ? ed.freePreviewPages : 0,
  reason: '',
});

const PRICE_PRESETS = [5000, 10000, 15000, 20000];

const EditionsSection: React.FC<{
  manage: ChapterManageDto;
  language: ContentLanguage;
  onLanguageChange: (lang: ContentLanguage) => void;
  onSaved: (d: ChapterManageDto) => void;
  onError: (e: unknown) => void;
  onReload: () => Promise<void>;
}> = ({ manage, language, onLanguageChange, onSaved, onError, onReload }) => {
  const { t, lang: uiLang } = useTranslation('payments');
  const toast = useToast();
  const { vnd } = useMoney();
  const edition = manage.languages.find((l) => l.language === language);
  const [draft, setDraft] = useState<Draft>(() => draftOf(edition));
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [originalLanguage, setOriginalLanguage] = useState<string | null>(null);
  const [sendBackOpen, setSendBackOpen] = useState(false);
  const [sendingBack, setSendingBack] = useState(false);

  useEffect(() => {
    setDraft(draftOf(edition));
    setConfirmPublishOpen(false);
    setSendBackOpen(false);
  }, [edition]);

  useEffect(() => {
    let alive = true;
    seriesService
      .getSeriesById(manage.seriesId)
      .then((s) => alive && setOriginalLanguage(s?.originalLanguage ?? 'vi'))
      .catch(() => alive && setOriginalLanguage('vi'));
    return () => {
      alive = false;
    };
  }, [manage.seriesId]);

  const pageCount = manage.pages.length;
  const maxPreview = Math.max(0, pageCount - 1);
  const isPaid = draft.type === 'paid';
  const priceNumber = Number(draft.price);
  const priceValid =
    !isPaid ||
    (Number.isInteger(priceNumber) &&
      priceNumber >= manage.minPriceVnd &&
      priceNumber <= manage.maxPriceVnd);
  const previewValid =
    !isPaid || (pageCount > 0 && draft.preview >= 0 && draft.preview < pageCount);

  const saved = draftOf(edition);
  const commercialChanged =
    !!edition?.isMonetizationConfigured &&
    (draft.type !== saved.type || (isPaid && priceNumber !== edition.priceVnd));
  const changed =
    draft.type !== saved.type ||
    (isPaid && (priceNumber !== Number(saved.price) || draft.preview !== saved.preview));
  // D4: đổi loại hoặc giá của ấn bản đã phát hành cần lý do (ghi Audit).
  // BR-33: máy chủ đòi lý do khi ấn bản đã Published, kể cả đang hẹn giờ (chưa mở cho Reader).
  const needsReason =
    (!!edition?.isAvailable || edition?.editionStatus === 'Published') && commercialChanged;
  const canSave =
    draft.type !== null &&
    changed &&
    priceValid &&
    previewValid &&
    (!needsReason || draft.reason.trim().length > 0);

  const save = async () => {
    if (!draft.type) return;
    setSaving(true);
    try {
      onSaved(
        await monetizationService.setEditionMonetization(manage.chapterId, language, {
          isPaid,
          priceVnd: isPaid ? priceNumber : 0,
          freePreviewPages: isPaid ? draft.preview : 0,
          reason: draft.reason.trim() || undefined,
        }),
      );
    } catch (err) {
      onError(err);
    } finally {
      setSaving(false);
    }
  };

  // Bản gốc phát hành cùng chương ("Phát hành chương" ở bàn Publisher) để chương lên Catalog (BR-24, BR-34)
  const isOriginalBeforeRelease = !manage.isPublished && language === originalLanguage;
  const canPublish =
    !edition?.isAvailable && edition?.editionStatus === 'Approved' && !isOriginalBeforeRelease;
  const pricingConfigured =
    edition?.isPricingConfigured ?? edition?.isMonetizationConfigured ?? false;
  const publishBlockers = edition?.publishBlockers ?? [];
  const readyToPublish = canPublish && pricingConfigured && publishBlockers.length === 0;
  const publish = async () => {
    if (!readyToPublish) return;
    setPublishing(true);
    try {
      await monetizationService.publishLanguageEdition(manage.chapterId, language);
      await onReload();
    } catch (err) {
      onError(err);
    } finally {
      setPublishing(false);
    }
  };

  // IMP-6.2: trả lại ấn bản đã bàn giao nhưng chưa phát hành / hẹn giờ.
  const canSendBack =
    !!edition?.isHandedOver && edition.editionStatus === 'Approved' && !edition.isAvailable;
  const sendBack = async (reason: string) => {
    setSendingBack(true);
    try {
      await chapterEditionService.sendBackEdition(manage.chapterId, language, reason);
      toast.success(t('edition.sendBack.toast'), formatContentLanguageName(language, uiLang));
      setSendBackOpen(false);
      await onReload();
    } catch (err) {
      onError(err);
    } finally {
      setSendingBack(false);
    }
  };

  /** Bấm trang k: xem trước đến hết trang k (bấm lại trang cuối của phần xem trước để thu về k-1). */
  const pickPreviewUntil = (index: number) =>
    setDraft((d) => {
      const next = d.preview === index + 1 ? index : index + 1;
      return { ...d, preview: Math.min(next, maxPreview) };
    });

  const returnedReason = !edition?.isHandedOver && edition?.sendBackReason;
  const statusInfo = getEditionStatusDisplay(edition, uiLang);
  const priceInfo = formatEditionPricingLabel(edition, uiLang);

  return (
    <div className='space-y-4'>
      <Tabs
        idPrefix='edition'
        aria-label={t('edition.languageTabs')}
        value={language}
        onChange={(id) => onLanguageChange(id as ContentLanguage)}
        items={CONTENT_LANGUAGES.map((l) => {
          const ed = manage.languages.find((x) => x.language === l);
          return {
            id: l,
            label: (
              <span className='inline-flex items-center gap-1.5'>
                <span>{formatContentLanguageName(l, uiLang)}</span>
                {l === originalLanguage && (
                  <span className='text-xs opacity-75'>{t('edition.sourceTag')}</span>
                )}
                {!ed?.isMonetizationConfigured && (
                  <>
                    <span className='sr-only'>{t('edition.notConfigured')}</span>
                    <span className='size-2 bg-studio-accent' aria-hidden='true' />
                  </>
                )}
              </span>
            ),
          };
        })}
      />

      <div
        role='tabpanel'
        id={`edition-panel-${language}`}
        aria-labelledby={`edition-tab-${language}`}
        className='grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]'
      >
        <div className='min-w-0 space-y-4 border border-studio-ink bg-studio-paper-pure p-4'>
          <div className='flex flex-wrap items-center justify-between gap-2 border-b border-studio-line-soft pb-3'>
            <h2 className='text-base font-semibold text-studio-ink'>
              {t('edition.pricingTitle', {
                language: formatContentLanguageName(language, uiLang),
              })}
            </h2>
            <span className='text-xs text-studio-ink-muted'>{t('edition.currencyVnd')}</span>
          </div>

          <fieldset className='space-y-2'>
            <legend className='text-sm font-semibold text-studio-ink'>
              {t('edition.typeLabel')}
            </legend>
            <div className='flex flex-wrap gap-2'>
              {(['free', 'paid'] as const).map((type) => (
                <label
                  key={type}
                  className='flex min-h-10 items-center gap-2 px-3 border border-studio-line-control text-sm cursor-pointer has-checked:border-studio-ink has-checked:font-semibold'
                >
                  <input
                    type='radio'
                    name={`pricing-type-${language}`}
                    value={type}
                    checked={draft.type === type}
                    onChange={() =>
                      setDraft((d) => ({
                        ...d,
                        type,
                        price: type === 'paid' && !d.price ? '10000' : d.price,
                        preview: type === 'paid' ? Math.min(d.preview, maxPreview) : 0,
                      }))
                    }
                    className='accent-studio-accent'
                  />
                  {type === 'free' ? t('publisher.scheduleModal.pricingFree') : t('edition.paid')}
                </label>
              ))}
            </div>
            {draft.type === null && <Notice>{t('publisher.edition.mustChoose')}</Notice>}
          </fieldset>

          {isPaid && (
            <div className='space-y-3 pt-3 border-t border-studio-line-soft'>
              <div className='flex flex-wrap items-center gap-3'>
                <label className='flex flex-wrap items-center gap-2 text-xs text-studio-ink-muted font-medium'>
                  {t('edition.priceLabel')}
                  <input
                    type='number'
                    inputMode='numeric'
                    min={manage.minPriceVnd}
                    max={manage.maxPriceVnd}
                    step={500}
                    value={draft.price}
                    onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value }))}
                    aria-invalid={!priceValid}
                    className='w-32 px-2.5 py-1.5 rounded-none border border-studio-line-control bg-studio-paper-pure font-mono text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent focus:border-studio-accent'
                  />
                </label>
                <div className='flex flex-wrap items-center gap-1.5 text-xs text-studio-ink-muted'>
                  <span>{t('chapterPricing.quickPick')}</span>
                  {PRICE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type='button'
                      onClick={() => setDraft((d) => ({ ...d, price: String(preset) }))}
                      aria-pressed={priceNumber === preset}
                      className={`focus-ring px-2 py-1 rounded-none border text-xs font-mono cursor-pointer ${
                        priceNumber === preset
                          ? 'border-studio-ink text-studio-ink font-bold'
                          : 'border-studio-line-soft bg-studio-hover text-studio-ink-muted hover:bg-studio-paper-pure'
                      }`}
                    >
                      {vnd(preset)}
                    </button>
                  ))}
                </div>
              </div>
              {!priceValid && (
                <p className='text-xs text-studio-danger'>
                  {t('edition.priceRange', {
                    min: vnd(manage.minPriceVnd),
                    max: vnd(manage.maxPriceVnd),
                  })}
                </p>
              )}

              <label className='flex flex-wrap items-center gap-2 text-xs text-studio-ink-muted font-medium'>
                {t('edition.previewLabel')}
                <input
                  type='number'
                  inputMode='numeric'
                  min={0}
                  max={maxPreview}
                  value={draft.preview}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      preview: Math.min(
                        maxPreview,
                        Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                      ),
                    }))
                  }
                  className='w-20 px-2.5 py-1.5 rounded-none border border-studio-line-control bg-studio-paper-pure font-mono text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent focus:border-studio-accent'
                />
                <span className='text-studio-ink-subtle'>
                  {t('edition.previewSummary', {
                    preview: draft.preview,
                    locked: pageCount - draft.preview,
                  })}
                </span>
              </label>
              {pageCount === 0 && <Notice>{t('edition.noPages')}</Notice>}
            </div>
          )}

          {needsReason && (
            <label className='flex flex-col gap-1 text-xs text-studio-ink-muted font-medium'>
              {t('edition.reasonLabel')}
              <textarea
                value={draft.reason}
                onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))}
                rows={2}
                required
                className='px-2.5 py-1.5 rounded-none border border-studio-line-soft text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent focus:border-studio-accent'
              />
              <span className='text-studio-ink-subtle font-normal'>{t('edition.reasonHint')}</span>
            </label>
          )}

          <div className='border-t border-studio-line-soft pt-4'>
            <Button
              variant={confirmPublishOpen || (readyToPublish && !changed) ? 'secondary' : 'primary'}
              loading={saving}
              disabled={!canSave}
              onClick={save}
            >
              {t('edition.save')}
            </Button>
          </div>
        </div>
        <aside
          aria-labelledby='edition-release-title'
          className='max-xl:order-first space-y-4 border border-studio-ink bg-studio-paper-pure p-4'
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h2 id='edition-release-title' className='text-base font-semibold text-studio-ink'>
              {t('edition.releaseTitle')}
            </h2>
            <StatusText
              tone={
                returnedReason
                  ? 'rework'
                  : statusInfo.key === 'published'
                    ? 'done'
                    : statusInfo.key === 'approved'
                      ? 'todo'
                      : 'waiting'
              }
            >
              {returnedReason ? t('publisher.edition.sentBack') : statusInfo.label}
            </StatusText>
          </div>
          <dl className='divide-y divide-studio-line-soft border-y border-studio-line-soft text-sm'>
            {[
              [t('edition.releasePrice'), priceInfo.label],
              ...(language !== originalLanguage
                ? [[t('edition.releasePages'), `${edition?.translatedPages ?? 0}/${pageCount}`]]
                : []),
            ].map(([label, value]) => (
              <div key={String(label)} className='flex items-baseline justify-between gap-3 py-2.5'>
                <dt className='text-studio-ink-muted'>{label}</dt>
                <dd className='text-right font-semibold tabular-nums text-studio-ink'>{value}</dd>
              </div>
            ))}
          </dl>
          {returnedReason && (
            <p
              className='text-sm text-studio-danger [overflow-wrap:anywhere]'
              data-testid='edition-sent-back-note'
            >
              {returnedReason}
            </p>
          )}
          {canSendBack && (
            <div className='border-l border-studio-line py-1 pl-3 text-xs'>
              {sendBackOpen ? (
                <ReasonForm
                  label={t('edition.sendBack.reasonLabel')}
                  confirmLabel={t('edition.sendBack.confirm')}
                  busy={sendingBack}
                  onConfirm={(reason) => void sendBack(reason)}
                  onCancel={() => setSendBackOpen(false)}
                />
              ) : (
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <span className='text-studio-ink-muted'>{t('edition.sendBack.hint')}</span>
                  <Button
                    size='sm'
                    variant='secondary'
                    data-testid='edition-send-back-btn'
                    onClick={() => setSendBackOpen(true)}
                    leadingIcon={<Undo2 aria-hidden='true' />}
                  >
                    {t('edition.sendBack.button')}
                  </Button>
                </div>
              )}
            </div>
          )}

          {isOriginalBeforeRelease && edition?.editionStatus === 'Approved' && (
            <span
              className='block text-xs text-studio-ink-muted'
              data-testid='edition-publish-with-chapter-hint'
            >
              {t('edition.publishWithChapterHint')}
            </span>
          )}
          {publishBlockers.length > 0 && (
            <ul
              className='list-[square] space-y-1 pl-4 text-xs text-studio-danger'
              aria-label={t('edition.publishBlockers.title')}
            >
              {publishBlockers.map((reason) => (
                <li key={reason}>{t(`edition.publishBlockers.${reason}`)}</li>
              ))}
            </ul>
          )}
          {canPublish && (
            <div className='flex flex-wrap items-center gap-2'>
              {!pricingConfigured && publishBlockers.length === 0 && (
                <span className='text-xs text-studio-ink-muted'>{t('edition.publishBlocked')}</span>
              )}
              {confirmPublishOpen ? (
                <div className='flex flex-wrap items-center gap-2 text-sm text-studio-ink'>
                  <span className='font-semibold'>
                    {t('edition.confirmPublishQuestion', {
                      chapterNumber: manage.chapterNumber,
                      language: formatContentLanguageName(language, uiLang),
                      price: formatEditionPricingLabel(edition, uiLang).label,
                    })}
                  </span>
                  <Button
                    size='sm'
                    variant='primary'
                    disabled={!readyToPublish}
                    loading={publishing}
                    onClick={async () => {
                      await publish();
                      setConfirmPublishOpen(false);
                    }}
                  >
                    {t('common.actions.confirm')}
                  </Button>
                  <Button size='sm' onClick={() => setConfirmPublishOpen(false)}>
                    {t('common.actions.cancel')}
                  </Button>
                </div>
              ) : (
                <Button
                  variant={readyToPublish && !changed ? 'primary' : 'secondary'}
                  className='w-full'
                  leadingIcon={<Send aria-hidden='true' />}
                  disabled={!readyToPublish}
                  loading={publishing}
                  onClick={() => setConfirmPublishOpen(true)}
                >
                  {t('edition.publish', { lang: language.toUpperCase() })}
                </Button>
              )}
            </div>
          )}
        </aside>
        <div className='xl:col-span-2'>
          {' '}
          <PreviewGrid
            manage={manage}
            language={language}
            isPaid={isPaid}
            preview={draft.preview}
            onPick={isPaid ? pickPreviewUntil : undefined}
          />
        </div>
      </div>
    </div>
  );
};

const PreviewGrid: React.FC<{
  manage: ChapterManageDto;
  language: ContentLanguage;
  isPaid: boolean;
  preview: number;
  onPick?: (index: number) => void;
}> = ({ manage, language, isPaid, preview, onPick }) => {
  const { t } = useTranslation('payments');
  const pages = useMemo(() => manage.pages, [manage.pages]);

  return (
    <div className='space-y-2'>
      {isPaid && <p className='text-xs text-studio-ink-subtle'>{t('edition.gridHint')}</p>}
      <div className='border-t border-studio-line pt-4'>
        <ul className='grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 gap-x-4 gap-y-5'>
          {pages.map((p, i) => {
            const isPreview = isPaid && i < preview;
            const locked = isPaid && !isPreview;
            const url = p.imageUrls[language] ?? null;
            const label = t('manage.page', { number: p.pageNumber });
            return (
              <li key={p.pageId} className='flex flex-col items-center gap-1.5'>
                <button
                  type='button'
                  disabled={!onPick}
                  aria-label={label}
                  title={
                    isPaid
                      ? isPreview
                        ? t('manage.previewBadge')
                        : t('manage.lockedBadge')
                      : label
                  }
                  onClick={() => onPick?.(i)}
                  className={`focus-ring relative w-full aspect-[1/1.414] bg-studio-paper-pure overflow-hidden cursor-pointer disabled:cursor-default ${isPreview ? 'ring-2 ring-studio-ink' : 'ring-1 ring-studio-line-control'}`}
                >
                  {url ? (
                    <AuthenticatedImage
                      src={url}
                      alt={label}
                      className={`w-full h-full object-cover ${locked ? 'blur-[2px] opacity-60' : ''}`}
                    />
                  ) : (
                    <span className='w-full h-full flex flex-col items-center justify-center gap-1 text-studio-ink-subtle text-xs'>
                      <ImageOff className='w-4 h-4' />
                      {t('manage.noImage')}
                    </span>
                  )}
                  {isPaid && (
                    <span className='absolute top-1 right-1 bg-studio-paper-pure p-1 text-studio-ink'>
                      {isPreview ? (
                        <Eye className='size-4' aria-hidden='true' />
                      ) : (
                        <Lock className='size-4' aria-hidden='true' />
                      )}
                    </span>
                  )}
                </button>
                <span className='text-xs font-medium text-studio-ink-muted'>{p.pageNumber}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};

// ─── Phụ ──────────────────────────────────────────────────────────────────────

const Notice: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className='text-studio-ink-muted text-xs'>
    <span>{children}</span>
  </div>
);

export default PublisherChapterManageView;
