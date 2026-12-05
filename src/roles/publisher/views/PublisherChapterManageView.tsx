import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import {
  ArrowLeft,
  BarChart3,
  Languages,
  Eye,
  Lock,
  AlertTriangle,
  ImageOff,
  Undo2,
} from 'lucide-react';
import { seriesService } from '@/services/series.service';
import { useTranslation } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';
import { useToast } from '@/shared/context/ToastContext';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import {
  CONTENT_LANGUAGES,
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
import { Badge, Button, Spinner } from '@/shared/ui';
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
  const initialLang: ContentLanguage =
    urlLangParam === 'en' || urlLangParam === 'vi' ? urlLangParam : 'vi';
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

  const nav: { group: string; items: { id: Section; label: string; icon: React.ReactNode }[] }[] = [
    {
      group: t('manage.sidebarGeneral'),
      items: [
        { id: 'general', label: t('manage.general'), icon: <BarChart3 className='w-4 h-4' /> },
      ],
    },
    {
      group: t('manage.sidebarManage'),
      items: [
        { id: 'editions', label: t('edition.navLabel'), icon: <Languages className='w-4 h-4' /> },
      ],
    },
  ];

  return (
    <div className='p-6 max-w-7xl mx-auto space-y-5'>
      <div className='pb-4 border-b border-studio-line-soft'>
        <div className='flex flex-wrap items-center gap-3'>
          <Link
            to={publisherPaths.seriesPricing(workspaceId, seriesId)}
            className='inline-flex items-center gap-1 text-xs font-semibold text-studio-accent-text hover:underline'
          >
            <ArrowLeft className='w-3.5 h-3.5' />
            {uiLang === 'en' ? 'Publishing Matrix' : 'Ma trận xuất bản'}
          </Link>
          <span className='text-xs text-studio-ink-faint'>|</span>
          <Link
            to={publisherPaths.seriesRevenue(workspaceId, seriesId)}
            className='inline-flex items-center gap-1 text-xs text-studio-ink-subtle hover:text-studio-ink'
          >
            {t('manage.backToSeries')}
          </Link>
        </div>
        <h1 className='text-xl font-bold text-studio-ink tracking-tight mt-1'>
          {manage ? t('insights.chapterLabel', { number: manage.chapterNumber }) : '…'}
          {manage?.title && (
            <span className='font-normal text-studio-ink-muted'> · {manage.title}</span>
          )}
        </h1>
        {manage && (
          <p className='text-xs text-studio-ink-subtle'>
            {t('manage.pagesCount', { count: manage.pages.length })}
            {!manage.isPublished && ` · ${t('insights.unpublished')}`}
          </p>
        )}
      </div>

      <div className='flex flex-col md:flex-row gap-5'>
        <nav aria-label={t('manage.sidebarManage')} className='md:w-56 shrink-0 space-y-4'>
          {nav.map((g) => (
            <div key={g.group}>
              <div className='px-2 mb-1 text-xs font-bold uppercase tracking-wider text-studio-ink-faint'>
                {g.group}
              </div>
              <ul className='space-y-0.5'>
                {g.items.map((it) => (
                  <li key={it.id}>
                    <button
                      type='button'
                      onClick={() => setSection(it.id)}
                      aria-current={section === it.id ? 'page' : undefined}
                      className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-sm cursor-pointer ${
                        section === it.id
                          ? 'bg-studio-accent/10 text-studio-accent-text font-semibold'
                          : 'text-studio-ink-muted hover:bg-studio-paper-warm'
                      }`}
                    >
                      {it.icon}
                      {it.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className='flex-1 min-w-0'>
          {error && (
            <div className='flex items-center gap-2 p-3 mb-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm'>
              <AlertTriangle className='w-4 h-4' />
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
                    initialLanguage={
                      urlLangParam === 'vi' || urlLangParam === 'en' ? urlLangParam : ''
                    }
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

  useEffect(() => {
    let mounted = true;
    monetizationService
      .getSeriesInsights(seriesId, language || undefined)
      .then((res) => {
        if (!mounted) return;
        setChapter(res.chapters.find((c) => c.chapterId === chapterId) ?? null);
        setRating({ avg: res.totals.ratingAverage, count: res.totals.ratingCount });
      })
      .catch(() => mounted && setChapter(null));
    return () => {
      mounted = false;
    };
  }, [seriesId, chapterId, language]);

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='text-xs text-studio-ink-subtle'>{t('manage.generalHint')}</p>
        <LanguageFilter value={language} onChange={setLanguage} />
      </div>
      {chapter ? (
        <StatCards stats={chapter.stats} showRating={false} />
      ) : (
        <div className='flex justify-center py-10 text-studio-ink-subtle'>
          <Spinner size='md' tone='muted' label={t('common.loading')} />
        </div>
      )}
      <p className='text-xs text-studio-ink-subtle'>
        {t('manage.ratingSeriesOnly', { avg: rating.avg.toFixed(1), count: rating.count })}
      </p>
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
  const needsReason = !!edition?.isAvailable && commercialChanged;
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

  return (
    <div className='space-y-4'>
      <p className='text-xs text-studio-ink-subtle'>{t('edition.hint')}</p>

      <div
        role='tablist'
        aria-label={t('edition.languageTabs')}
        className='inline-flex rounded-xl border border-studio-line-soft bg-studio-paper-pure p-0.5'
      >
        {CONTENT_LANGUAGES.map((l) => {
          const ed = manage.languages.find((x) => x.language === l);
          return (
            <button
              key={l}
              type='button'
              role='tab'
              aria-selected={language === l}
              onClick={() => onLanguageChange(l)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 ${
                language === l
                  ? 'bg-[#171717] text-white'
                  : 'text-studio-ink-muted hover:bg-studio-paper-warm'
              }`}
            >
              {formatContentLanguageName(l, uiLang)}
              {l === originalLanguage && (
                <span className='text-xs opacity-75'>{uiLang === 'en' ? '(Source)' : '(Gốc)'}</span>
              )}
              {!ed?.isMonetizationConfigured && (
                <span
                  className='w-1.5 h-1.5 rounded-full bg-amber-500'
                  aria-label={t('edition.notConfigured')}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Active Edition Context Banner — prevents editing the wrong language/currency */}
      {(() => {
        const statusInfo = getEditionStatusDisplay(edition, uiLang);
        const priceInfo = formatEditionPricingLabel(edition, uiLang);
        return (
          <div className='px-4 py-2.5 rounded-xl bg-[#FFF8F2] border border-studio-accent-border/80 flex flex-wrap items-center justify-between gap-2 text-xs'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='font-bold text-[#9A3412] dark:text-studio-accent-text'>
                {uiLang === 'en' ? 'Active Edition:' : 'Đang cấu hình ấn bản:'}{' '}
                {t('insights.chapterLabel', { number: manage.chapterNumber })} —{' '}
                {formatContentLanguageName(language, uiLang)}
              </span>
              <Badge size='sm' className={`font-semibold ${statusInfo.badgeClass}`}>
                {statusInfo.label}
              </Badge>
            </div>
            <div className='flex items-center gap-2 text-[#7C2D12] dark:text-studio-accent-text font-mono text-xs'>
              <span>{uiLang === 'en' ? 'Currency: VND' : 'Tiền tệ: VND'}</span>
              <span>·</span>
              <span>{priceInfo.label}</span>
              {language !== originalLanguage && (
                <>
                  <span>·</span>
                  <span>
                    {edition?.translatedPages ?? 0}/{pageCount}{' '}
                    {uiLang === 'en' ? 'localized pages' : 'trang bản địa hóa'}
                  </span>
                </>
              )}
            </div>
          </div>
        );
      })()}

      <div className='p-4 rounded-2xl border border-studio-line-soft bg-studio-paper-pure space-y-4'>
        <div className='flex flex-wrap items-center gap-2 text-xs'>
          <span className='font-semibold text-studio-ink'>
            {formatContentLanguageName(language, uiLang)}
          </span>
          <Badge
            size='sm'
            className={`font-semibold ${getEditionStatusDisplay(edition, uiLang).badgeClass}`}
          >
            {getEditionStatusDisplay(edition, uiLang).label}
          </Badge>
          {edition?.isAvailable && (
            <span className='text-emerald-700'>{t('manage.available')}</span>
          )}
          {!edition?.isMonetizationConfigured && (
            <Badge tone='warning' size='sm'>
              {t('edition.notConfigured')}
            </Badge>
          )}
        </div>

        {!edition?.isHandedOver && edition?.sendBackReason && (
          <p
            className='rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900'
            data-testid='edition-sent-back-note'
          >
            {t('edition.sendBack.sentNote', { reason: edition.sendBackReason })}
          </p>
        )}
        {canSendBack && (
          <div className='rounded-xl border border-studio-line-soft bg-studio-paper-warm px-3 py-2 text-xs'>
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
                  variant='danger'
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

        <fieldset className='space-y-2'>
          <legend className='text-sm font-semibold text-studio-ink'>
            {t('edition.typeLabel')}
          </legend>
          <div className='flex flex-wrap gap-2'>
            {(['free', 'paid'] as const).map((type) => (
              <label
                key={type}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm cursor-pointer ${
                  draft.type === type
                    ? 'border-studio-accent bg-studio-accent/10 text-studio-accent-text font-semibold'
                    : 'border-studio-line-soft text-studio-ink-muted hover:bg-studio-paper-warm'
                }`}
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
                  className='accent-[#F97316]'
                />
                {type === 'free' ? t('edition.free') : t('edition.paid')}
              </label>
            ))}
          </div>
          {draft.type === null && <Notice>{t('edition.mustChoose')}</Notice>}
        </fieldset>

        {isPaid && (
          <div className='space-y-3 pt-3 border-t border-[#F0F0F0]'>
            <div className='flex flex-wrap items-center gap-3'>
              <label className='flex items-center gap-2 text-xs text-studio-ink-muted font-medium'>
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
                  className='w-32 px-2.5 py-1.5 rounded-lg border border-studio-line-soft font-mono text-xs focus:outline-none focus:border-studio-accent'
                />
              </label>
              <div className='flex items-center gap-1.5 text-xs text-studio-ink-subtle'>
                <span>{t('chapterPricing.quickPick')}</span>
                {PRICE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type='button'
                    onClick={() => setDraft((d) => ({ ...d, price: String(preset) }))}
                    className={`px-2 py-1 rounded-md border text-xs font-mono cursor-pointer ${
                      priceNumber === preset
                        ? 'border-studio-accent bg-studio-accent/10 text-studio-accent-text font-bold'
                        : 'border-studio-line-soft bg-studio-paper-warm text-studio-ink-muted hover:bg-studio-paper-pure'
                    }`}
                  >
                    {vnd(preset)}
                  </button>
                ))}
              </div>
            </div>
            {!priceValid && (
              <p className='text-xs text-rose-700'>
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
                className='w-20 px-2.5 py-1.5 rounded-lg border border-studio-line-soft font-mono text-xs focus:outline-none focus:border-studio-accent'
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
              className='px-2.5 py-1.5 rounded-lg border border-studio-line-soft text-xs focus:outline-none focus:border-studio-accent'
            />
            <span className='text-studio-ink-subtle font-normal'>{t('edition.reasonHint')}</span>
          </label>
        )}

        <div className='flex flex-wrap items-center justify-between gap-3 pt-1'>
          <SaveButton
            saving={saving}
            disabled={!canSave}
            onClick={save}
            label={t('edition.save')}
          />
          {isOriginalBeforeRelease && edition?.editionStatus === 'Approved' && (
            <span
              className='text-xs text-studio-ink-subtle'
              data-testid='edition-publish-with-chapter-hint'
            >
              {t('edition.publishWithChapterHint')}
            </span>
          )}
          {publishBlockers.length > 0 && (
            <ul
              className='space-y-1 text-xs text-amber-800'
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
                <span className='text-xs text-amber-800'>{t('edition.publishBlocked')}</span>
              )}
              {confirmPublishOpen ? (
                <div className='flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900'>
                  <span className='font-semibold'>
                    {uiLang === 'en'
                      ? `Publish Chapter ${manage.chapterNumber} — ${formatContentLanguageName(language, uiLang)} — ${formatEditionPricingLabel(edition, uiLang).label}?`
                      : `Xuất bản Chương ${manage.chapterNumber} — ${formatContentLanguageName(language, uiLang)} — ${formatEditionPricingLabel(edition, uiLang).label}?`}
                  </span>
                  <button
                    type='button'
                    disabled={publishing || !readyToPublish}
                    onClick={async () => {
                      await publish();
                      setConfirmPublishOpen(false);
                    }}
                    className='px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1'
                  >
                    {publishing && <Spinner size='sm' tone='current' />}
                    <span>{uiLang === 'en' ? 'Confirm' : 'Xác nhận'}</span>
                  </button>
                  <button
                    type='button'
                    onClick={() => setConfirmPublishOpen(false)}
                    className='px-2 py-1 rounded-lg border border-emerald-300 text-emerald-800 hover:bg-studio-paper-pure cursor-pointer'
                  >
                    {uiLang === 'en' ? 'Cancel' : 'Hủy'}
                  </button>
                </div>
              ) : (
                <button
                  type='button'
                  disabled={publishing || !readyToPublish}
                  onClick={() => setConfirmPublishOpen(true)}
                  className='px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5'
                >
                  {publishing && <Spinner size='sm' tone='current' />}
                  {t('edition.publish', { lang: language.toUpperCase() })}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <PreviewGrid
        manage={manage}
        language={language}
        isPaid={isPaid}
        preview={draft.preview}
        onPick={isPaid ? pickPreviewUntil : undefined}
      />
    </div>
  );
};

/** Lưới ảnh trang của ấn bản: N trang đầu xem trước (viền xanh), các trang sau khóa (làm mờ). */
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
      <div className='rounded-2xl bg-[#ECEAE6] border border-[#E0DDD7] p-4'>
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
                  className={`relative w-full aspect-[1/1.414] bg-studio-paper-pure shadow-sm overflow-hidden cursor-pointer disabled:cursor-default transition ${
                    isPreview
                      ? 'ring-2 ring-emerald-500'
                      : locked
                        ? 'ring-1 ring-studio-accent/60'
                        : 'ring-1 ring-black/5'
                  }`}
                >
                  {url ? (
                    <AuthenticatedImage
                      src={url}
                      alt={label}
                      className={`w-full h-full object-cover ${locked ? 'blur-[2px] opacity-60' : ''}`}
                    />
                  ) : (
                    <span className='w-full h-full flex flex-col items-center justify-center gap-1 text-studio-ink-faint text-xs'>
                      <ImageOff className='w-4 h-4' />
                      {t('manage.noImage')}
                    </span>
                  )}
                  {isPaid && (
                    <span
                      className={`absolute top-1 right-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-xs font-bold text-studio-accent-ink ${
                        isPreview ? 'bg-emerald-600' : 'bg-studio-accent'
                      }`}
                    >
                      {isPreview ? <Eye className='w-3 h-3' /> : <Lock className='w-3 h-3' />}
                      {isPreview ? t('manage.previewBadge') : t('manage.lockedBadge')}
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
  <div className='flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs'>
    <AlertTriangle className='w-4 h-4 shrink-0' />
    <span>{children}</span>
  </div>
);

const SaveButton: React.FC<{
  saving: boolean;
  disabled?: boolean;
  onClick: () => void;
  label: string;
}> = ({ saving, disabled, onClick, label }) => (
  <button
    type='button'
    onClick={onClick}
    disabled={saving || disabled}
    className='px-4 py-2 rounded-xl bg-studio-accent text-studio-accent-ink text-sm font-semibold hover:bg-studio-accent-hover disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer inline-flex items-center gap-1.5'
  >
    {saving && <Spinner size='sm' tone='current' />}
    {label}
  </button>
);

export default PublisherChapterManageView;
