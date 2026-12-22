import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChapterDto } from '@/services/chapter.service';
import {
  chapterEditionService,
  type ChapterEditionDto,
  type TranslationWorkspacePageDto,
} from '@/services/chapter-edition.service';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { DataTable, ProgressBar } from '@/shared/ui';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { getLangToken, getLanguageName } from '@/shared/ui/dashboard/statusTokens';
import { useToast } from '@/shared/context/ToastContext';
import { editionPagesKey } from '@/shared/features/language-edition/editionFlow';
import {
  EDITOR_DASHBOARD_QUERY_KEY,
  getSeriesReviewStatsQueryKey,
} from '@/roles/editor/hooks/useEditorQueue';
import {
  TranslationBalloonFixForm,
  pickableBalloons,
  sourceBalloonKey,
  translationBalloonKey,
  type BalloonPicks,
} from './TranslationBalloonFixForm';
import type { EditionBalloonRequestItem } from '@/services/chapter-edition.service';
import type { ElementSnapshotDto } from '@/services/element.service';
import { drawTextLayer } from '@/shared/utils/compositePageRenderer';
import { textStyleOf } from '@/shared/lib/lettering/textStyle';
import { applySfxView, type TextBox, type SfxViewMode } from './translationSfxView';

export interface TranslationsTabProps {
  chapter: ChapterDto;
  workspaceId: string;
  originalLanguage: string;
  releaseLanguages: string[];
  isEditor: boolean;
  currentUserId?: string;
}

const errorText = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

const boxStyle = (b: TextBox, w: number, h: number): React.CSSProperties => ({
  left: `${(b.x / w) * 100}%`,
  top: `${(b.y / h) * 100}%`,
  width: `${(b.width / w) * 100}%`,
  height: `${(b.height / h) * 100}%`,
});

/** Bóng dạng element để vẽ lớp chữ đúng như bàn Letterer (hình bóng, font, cỡ chữ, ngắt dòng). */
const toSnapshot = (b: TextBox): ElementSnapshotDto => ({
  elementId: b.id,
  elementType: b.elementType,
  zIndex: b.zIndex,
  x: b.x,
  y: b.y,
  width: b.width,
  height: b.height,
  rotation: b.rotation,
  content: b.text,
  style: b.style ?? null,
  isRemoved: false,
});

/** Lớp chữ vẽ trên canvas cùng khổ trang, đặt chồng lên ảnh tranh. */
const BalloonLayer: React.FC<{
  boxes: TextBox[];
  w: number;
  h: number;
  lang: string;
  opacity?: number;
  testId?: string;
}> = ({ boxes, w, h, lang, opacity, testId }) => {
  const ref = React.useRef<HTMLCanvasElement>(null);
  // Danh sách bóng dựng lại mỗi lần render: chỉ vẽ lại khi nội dung đổi.
  const signature = JSON.stringify(boxes);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    let cancelled = false;
    ctx.clearRect(0, 0, w, h);
    void (async () => {
      // Vẽ ra canvas tạm rồi chép sang, để lần vẽ cũ (đang chờ font) không chồng lên lần vẽ mới.
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const offCtx = off.getContext('2d');
      if (!offCtx) return;
      const drawn = JSON.parse(signature) as TextBox[];
      await drawTextLayer(offCtx, drawn.map(toSnapshot), w, h, lang);
      if (cancelled) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(off, 0, 0);
    })();
    return () => {
      cancelled = true;
    };
  }, [signature, w, h, lang]);
  return (
    <canvas
      ref={ref}
      width={w}
      height={h}
      aria-hidden='true'
      data-testid={testId}
      className='pointer-events-none absolute inset-0 h-full w-full'
      style={opacity != null ? { opacity } : undefined}
    />
  );
};

/** Ảnh tranh đã duyệt của trang (không chữ) với lớp chữ vẽ theo toạ độ trang. */
const PageWithText: React.FC<{
  chapterId: string;
  page: TranslationWorkspacePageDto;
  boxes: TextBox[];
  /** SFX gốc vẽ mờ dưới lớp chữ (chế độ Song song). */
  underlay?: TextBox[];
  underlayLang?: string;
  caption: string;
  lang: string;
  picked?: BalloonPicks;
  onTogglePick?: (key: string) => void;
}> = ({ chapterId, page, boxes, underlay, underlayLang, caption, lang, picked, onTogglePick }) => {
  const { t } = useTranslation();
  const artQuery = useQuery({
    queryKey: ['chapters', chapterId, 'pages', page.pageId, 'edition-art-blob'],
    queryFn: () => chapterEditionService.fetchPageArtBlob(chapterId, page.pageId),
    staleTime: 60 * 1000,
  });
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!artQuery.data) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(artQuery.data);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [artQuery.data]);

  const w = page.widthPx || 1;
  const h = page.heightPx || 1;

  return (
    <figure className='min-w-0 space-y-1'>
      <figcaption className='text-center text-xs font-semibold text-studio-ink-muted dark:text-stone-400'>
        {caption}
      </figcaption>
      <div
        className='relative w-full overflow-hidden rounded-lg border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-studio-paper-pure'
        style={{ aspectRatio: `${w} / ${h}` }}
      >
        {artQuery.isLoading ? (
          <Skeleton className='h-full w-full' />
        ) : artQuery.isError ? (
          <div className='flex h-full w-full flex-col items-center justify-center p-3 text-center'>
            <Alert
              tone='danger'
              title={t('production.translationsTab.artError', 'Không tải được ảnh tranh')}
              action={
                <Button size='sm' variant='secondary' onClick={() => void artQuery.refetch()}>
                  {t('production.retry', 'Thử lại')}
                </Button>
              }
            >
              {errorText(artQuery.error, '')}
            </Alert>
          </div>
        ) : url ? (
          <img
            src={url}
            alt={caption}
            width={w}
            height={h}
            className='h-full w-full object-contain'
          />
        ) : (
          <div className='flex h-full w-full items-center justify-center bg-studio-paper-warm dark:bg-stone-800/50 text-xs text-studio-ink-faint dark:text-stone-500'>
            {t('production.translationsTab.noArt', 'Chưa có ảnh tranh')}
          </div>
        )}
        {url && underlay && underlay.length > 0 && (
          <BalloonLayer
            boxes={underlay}
            w={w}
            h={h}
            lang={underlayLang ?? lang}
            opacity={0.35}
            testId='sfx-underlay'
          />
        )}
        {url && <BalloonLayer boxes={boxes} w={w} h={h} lang={lang} />}
        {onTogglePick &&
          boxes.map(
            (b) =>
              b.pickKey && (
                <button
                  key={b.id}
                  type='button'
                  title={b.text}
                  aria-label={b.label}
                  aria-pressed={Boolean(picked && b.pickKey in picked)}
                  onClick={() => onTogglePick(b.pickKey!)}
                  className={cn(
                    'absolute cursor-pointer rounded-md outline-none focus-visible:ring-2 focus-visible:ring-orange-500',
                    picked && b.pickKey in picked
                      ? 'bg-rose-500/15 ring-2 ring-rose-500'
                      : 'hover:ring-2 hover:ring-rose-300',
                  )}
                  style={boxStyle(b, w, h)}
                />
              ),
          )}
      </div>
    </figure>
  );
};

/** E12 · Tab Bản dịch: đối chiếu gốc/bản dịch, bảng chữ, duyệt hoặc yêu cầu sửa chữ. */
export const TranslationsTab: React.FC<TranslationsTabProps> = ({
  chapter,
  workspaceId,
  originalLanguage,
  releaseLanguages,
  isEditor,
  currentUserId,
}) => {
  const { t, lang: uiLang } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [mode, setMode] = useState<'compare' | 'table'>('compare');
  const [sfxView, setSfxView] = useState<SfxViewMode>('translated');
  const [pageIdx, setPageIdx] = useState(0);
  const [picks, setPicks] = useState<BalloonPicks>({});
  const [overallComment, setOverallComment] = useState('');
  const [fixOpen, setFixOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const otherLanguages = useMemo(
    () => releaseLanguages.filter((l) => l !== originalLanguage),
    [releaseLanguages, originalLanguage],
  );
  const isMultiLanguage = otherLanguages.length > 0;

  const editionsQuery = useQuery({
    queryKey: ['chapter-editions', chapter.id],
    queryFn: () => chapterEditionService.getChapterEditions(chapter.id),
    enabled: isMultiLanguage,
    staleTime: 30 * 1000,
  });

  const translations = useMemo(
    () => (editionsQuery.data ?? []).filter((e) => e.languageCode !== originalLanguage),
    [editionsQuery.data, originalLanguage],
  );

  const langParam = searchParams.get('lang');
  const selected: ChapterEditionDto | undefined = useMemo(() => {
    return (
      translations.find((e) => e.languageCode === langParam) ??
      translations.find((e) => e.status === 'InReview') ??
      translations[0]
    );
  }, [translations, langParam]);

  useEffect(() => {
    if (selected && searchParams.get('lang') !== selected.languageCode) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('lang', selected.languageCode);
          return next;
        },
        { replace: true },
      );
    }
  }, [selected, searchParams, setSearchParams]);

  useEffect(() => {
    setPageIdx(0);
  }, [selected?.languageCode]);

  const workspaceQuery = useQuery({
    queryKey: ['translation-workspace', chapter.id, selected?.languageCode],
    queryFn: () =>
      chapterEditionService.getTranslationWorkspace(chapter.id, selected!.languageCode),
    enabled: Boolean(selected),
    staleTime: 30 * 1000,
  });
  const pageReviews = useQuery({
    queryKey: editionPagesKey(chapter.id, selected?.languageCode ?? ''),
    queryFn: () => chapterEditionService.getEditionPages(chapter.id, selected!.languageCode),
    enabled: Boolean(selected) && selected?.isOpened !== false,
    refetchInterval: 15_000,
  });

  const pages = useMemo(
    () => [...(workspaceQuery.data?.pages ?? [])].sort((a, b) => a.pageNumber - b.pageNumber),
    [workspaceQuery.data],
  );

  // Đọc ?page= từ URL lúc mở
  const pageParam = searchParams.get('page');
  const targetPageNumber = pageParam ? parseInt(pageParam, 10) : null;

  // Đồng bộ URL ?page= khi pages nạp xong hoặc khi URL đổi
  useEffect(() => {
    if (pages.length === 0) return;
    if (targetPageNumber != null && !Number.isNaN(targetPageNumber)) {
      const idx = pages.findIndex((p) => p.pageNumber === targetPageNumber);
      if (idx >= 0) {
        if (idx !== pageIdx) setPageIdx(idx);
        return;
      }
    }
    const activePage = pages[pageIdx] ?? pages[0];
    if (activePage && searchParams.get('page') !== String(activePage.pageNumber)) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('page', String(activePage.pageNumber));
          return next;
        },
        { replace: true },
      );
    }
  }, [pages, targetPageNumber, pageIdx, searchParams, setSearchParams]);

  const handleSelectPage = (idx: number) => {
    setPageIdx(idx);
    const target = pages[idx];
    if (target) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('page', String(target.pageNumber));
          return next;
        },
        { replace: true },
      );
    }
  };

  const page = pages[Math.min(pageIdx, Math.max(0, pages.length - 1))];
  const pageReview = pageReviews.data?.find((item) => item.pageId === page?.pageId);
  const selfReview = Boolean(
    currentUserId &&
    (pageReview?.submittedByUserId === currentUserId ||
      pageReview?.assigneeUserId === currentUserId),
  );
  const canDecide =
    isEditor && !!currentUserId && pageReview?.status === 'Submitted' && !selfReview;
  const waitingForReview = pageReviews.data?.filter((item) => item.status === 'Submitted') ?? [];
  useEffect(() => {
    setPicks({});
    setOverallComment('');
    setActionError(null);
  }, [page?.pageId, selected?.languageCode]);

  const hasTableData = useMemo(() => {
    return Boolean(
      workspaceQuery.data?.pages &&
      workspaceQuery.data.pages.some(
        (p) =>
          p.sourceElements.some((el) => Boolean(el.text)) ||
          p.elements.some((el) => Boolean(el.text)),
      ),
    );
  }, [workspaceQuery.data]);

  useEffect(() => {
    if (!hasTableData && mode === 'table') {
      setMode('compare');
    }
  }, [hasTableData, mode]);

  const modeItems = useMemo(() => {
    const items = [
      { id: 'compare', label: t('production.translationsTab.compare', 'Đọc đối chiếu') },
    ];
    if (hasTableData) {
      items.push({ id: 'table', label: t('production.translationsTab.table', 'Bảng chữ') });
    }
    return items;
  }, [hasTableData, t]);

  const bubbleStats = useMemo(() => {
    let total = 0;
    let untranslated = 0;
    for (const p of pages) {
      total += p.sourceElements.length;
      untranslated += p.untranslatedSourceElementIds.length;
    }
    return { total, done: total - untranslated };
  }, [pages]);

  if (!isMultiLanguage) {
    return (
      <EmptyState
        title={t(
          'production.translationsTab.singleLanguage',
          { lang: getLanguageName(originalLanguage, uiLang) },
          `Series chỉ phát hành ${getLanguageName(originalLanguage, uiLang)}.`,
        )}
      />
    );
  }

  if (editionsQuery.isLoading) return <Skeleton className='h-48 w-full rounded-xl' />;

  if (editionsQuery.isError) {
    return (
      <Alert
        tone='danger'
        title={t('production.translationsTab.loadError', 'Không tải được bản dịch')}
        action={
          <Button size='sm' variant='secondary' onClick={() => void editionsQuery.refetch()}>
            {t('production.retry', 'Thử lại')}
          </Button>
        }
      >
        {errorText(editionsQuery.error, '')}
      </Alert>
    );
  }

  if (!selected) {
    return (
      <EmptyState
        title={t('production.translationsTab.none', { n: chapter.chapterNumber })}
        description={t(
          'production.translationsTab.noneDesc',
          'Producer tạo bản dịch sau khi chốt chương.',
        )}
      />
    );
  }

  const statusToken = (e: ChapterEditionDto) => {
    switch (e.status) {
      case 'InReview':
        return {
          label: t('production.translationsTab.status.inReview', 'Chờ bạn duyệt'),
          className:
            'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300',
        };
      case 'EditorApproved':
      case 'Approved':
        return {
          label: t('production.translationsTab.status.approved', 'Đã duyệt · chờ phát hành'),
          className:
            'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300',
        };
      case 'Published':
        return {
          label: t('production.translationsTab.status.published', 'Đã phát hành'),
          className:
            'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300',
        };
      case 'Draft':
      default:
        return {
          label:
            e.translatorUserId || e.assigneeUserId
              ? t('production.translationsTab.status.editing', 'Letterer đang sửa chữ')
              : t('production.translationsTab.status.notStarted', 'Chưa bắt đầu'),
          className:
            'border-studio-line-soft dark:border-stone-700 bg-studio-hover dark:bg-stone-800 text-studio-ink-muted dark:text-stone-300',
        };
    }
  };

  const decide = async (
    action: 'Approve' | 'RequestChange',
    balloons: EditionBalloonRequestItem[] = [],
  ) => {
    if (busy || !page || !canDecide) return;
    if (action === 'RequestChange' && balloons.length === 0) return;
    setBusy(true);
    setActionError(null);
    try {
      await chapterEditionService.reviewEditionPage(
        chapter.id,
        selected.languageCode,
        page.pageId,
        action === 'RequestChange'
          ? { action: 'ReworkRequired', note: overallComment.trim() || undefined, balloons }
          : { action, note: undefined },
      );
      setPicks({});
      setOverallComment('');
      toast.success(
        action === 'Approve'
          ? t('production.translationsTab.pageApproved')
          : t('production.translationsTab.rejected', 'Đã yêu cầu sửa chữ'),
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: editionPagesKey(chapter.id, selected.languageCode),
        }),
        queryClient.invalidateQueries({
          queryKey: ['translation-workspace', chapter.id, selected.languageCode],
        }),
        queryClient.invalidateQueries({ queryKey: ['chapter-editions', chapter.id] }),
        queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] }),
        queryClient.invalidateQueries({
          queryKey: getSeriesReviewStatsQueryKey(chapter.seriesId),
        }),
      ]);
    } catch (err) {
      const msg = errorText(
        err,
        t('production.translationsTab.decisionFailed', 'Không thực hiện được thao tác'),
      );
      setActionError(msg);
      toast.danger(t('common.error', 'Lỗi'), msg);
    } finally {
      setBusy(false);
    }
  };

  // Số bóng theo danh sách chọn, để nhãn trên tranh khớp nhãn trong form yêu cầu sửa.
  const balloonNumbers = new Map(page ? pickableBalloons(page).map((b) => [b.key, b.number]) : []);
  const pickLabel = (key: string) =>
    t('production.translationsTab.balloonFix.balloonLabel', { n: balloonNumbers.get(key) ?? 0 });

  // Bóng gốc chỉ chọn được khi chưa có bản dịch (người dịch bỏ sót câu).
  const sourceBoxes = (p: TranslationWorkspacePageDto): TextBox[] =>
    p.sourceElements
      .filter((el) => Boolean(el.text))
      .map((el) => {
        const pickKey = p.untranslatedSourceElementIds.includes(el.elementId)
          ? sourceBalloonKey(el.elementId)
          : undefined;
        return {
          id: el.elementId,
          x: el.x,
          y: el.y,
          width: el.width,
          height: el.height,
          text: el.text ?? '',
          elementType: el.elementType,
          rotation: el.rotation,
          zIndex: el.zIndex,
          style: textStyleOf(el.style),
          pickKey,
          label: pickKey ? pickLabel(pickKey) : undefined,
        };
      });

  const targetBoxes = (p: TranslationWorkspacePageDto): TextBox[] =>
    p.elements
      .filter((el) => Boolean(el.text))
      .map((el) => ({
        id: el.elementId,
        x: el.x,
        y: el.y,
        width: el.width,
        height: el.height,
        text: el.text ?? '',
        elementType: el.elementType,
        rotation: el.rotation,
        zIndex: el.zIndex,
        style: textStyleOf(el.style),
        pickKey: translationBalloonKey(el.elementId),
        label: pickLabel(translationBalloonKey(el.elementId)),
      }));

  const togglePick = canDecide
    ? (key: string) =>
        setPicks((prev) => {
          const next = { ...prev };
          if (key in next) delete next[key];
          else next[key] = '';
          return next;
        })
    : undefined;

  const sourceName = getLanguageName(originalLanguage, uiLang);
  const targetName = getLanguageName(selected.languageCode, uiLang);

  return (
    <div className='space-y-3' data-testid='editor-translations-tab'>
      <SegTabs
        aria-label={t('production.translationsTab.languages', 'Ngôn ngữ')}
        value={selected.languageCode}
        onChange={(code) => {
          setPageIdx(0);
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set('lang', code);
              next.delete('page');
              return next;
            },
            { replace: true },
          );
        }}
        items={translations.map((e) => ({
          id: e.languageCode,
          label: (
            <span className='inline-flex items-center gap-1.5'>
              <span
                className={cn('h-2.5 w-2.5 rounded-sm', getLangToken(e.languageCode).colorClass)}
              />
              {getLanguageName(e.languageCode, uiLang)}
              {e.status === 'InReview' && (
                <span className='text-xs text-amber-700 dark:text-amber-400'>
                  {t('production.translationsTab.waitingYou', '· chờ bạn')}
                </span>
              )}
            </span>
          ),
        }))}
      />

      <div className='grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_320px]'>
        <section className='min-w-0 space-y-3 rounded-xl border border-studio-line-soft/80 dark:border-stone-800 bg-studio-paper-pure dark:bg-studio-paper-pure p-4'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h3 className='text-sm font-bold text-studio-ink dark:text-stone-100'>
              {page
                ? t(
                    'production.translationsTab.pageTitle',
                    { page: page.pageNumber, source: sourceName, target: targetName },
                    `Trang ${page.pageNumber} · gốc ${sourceName} → ${targetName}`,
                  )
                : targetName}
            </h3>
            {modeItems.length > 1 && (
              <SegTabs
                aria-label={t('production.translationsTab.mode', 'Cách xem')}
                value={mode}
                onChange={(m) => setMode(m as 'compare' | 'table')}
                items={modeItems}
              />
            )}
          </div>

          {workspaceQuery.isLoading ? (
            <Skeleton className='h-64 w-full' />
          ) : workspaceQuery.isError ? (
            <Alert
              tone='danger'
              title={t(
                'production.translationsTab.workspaceError',
                'Không tải được nội dung bản dịch',
              )}
              action={
                <Button size='sm' variant='secondary' onClick={() => void workspaceQuery.refetch()}>
                  {t('production.retry', 'Thử lại')}
                </Button>
              }
            >
              {errorText(workspaceQuery.error, '')}
            </Alert>
          ) : !page ? (
            <EmptyState
              title={t('production.translationsTab.noPages', 'Chưa có trang')}
              description={t(
                'production.translationsTab.noPagesDesc',
                'Bản dịch này chưa có trang nào để hiển thị.',
              )}
            />
          ) : (
            <>
              <div className='flex gap-1 overflow-x-auto pb-1'>
                {pages.map((p, idx) => (
                  <button
                    key={p.pageId}
                    type='button'
                    aria-pressed={idx === pageIdx}
                    onClick={() => handleSelectPage(idx)}
                    className={cn(
                      'min-w-8 rounded-md border px-2 py-1 text-xs font-medium transition-colors',
                      idx === pageIdx
                        ? 'border-orange-500 bg-studio-accent-soft/50 dark:bg-orange-950/30 font-bold text-studio-ink dark:text-stone-100'
                        : 'border-studio-line-soft dark:border-stone-800 text-studio-ink-muted dark:text-stone-400 hover:bg-studio-paper-warm dark:hover:bg-stone-800/50',
                      p.untranslatedSourceElementIds.length > 0 && 'border-b-2 border-b-rose-400',
                    )}
                  >
                    {p.pageNumber}
                  </button>
                ))}
              </div>

              {mode === 'compare' &&
                page.sourceElements.some((el) =>
                  el.elementType.toUpperCase().includes('SOUND'),
                ) && (
                  <div
                    role='radiogroup'
                    aria-label={t('production.lettererTranslate.sfxView.label')}
                    className='flex items-center gap-1'
                  >
                    {(['original', 'translated', 'overlay'] as const).map((m) => (
                      <Button
                        key={m}
                        size='sm'
                        role='radio'
                        aria-checked={sfxView === m}
                        variant={sfxView === m ? 'primary' : 'ghost'}
                        onClick={() => setSfxView(m)}
                      >
                        {t(`production.lettererTranslate.sfxView.${m}`)}
                      </Button>
                    ))}
                  </div>
                )}
              {mode === 'compare' ? (
                <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
                  <PageWithText
                    chapterId={chapter.id}
                    page={page}
                    boxes={sourceBoxes(page)}
                    caption={sourceName}
                    lang={originalLanguage}
                    picked={picks}
                    onTogglePick={togglePick}
                  />
                  {(() => {
                    const view = applySfxView(sourceBoxes(page), targetBoxes(page), sfxView);
                    return (
                      <PageWithText
                        chapterId={chapter.id}
                        page={page}
                        boxes={view.boxes}
                        underlay={view.underlay}
                        underlayLang={originalLanguage}
                        caption={targetName}
                        lang={selected.languageCode}
                        picked={picks}
                        onTogglePick={togglePick}
                      />
                    );
                  })()}
                </div>
              ) : (
                <DataTable minWidth={480} density='compact'>
                  <thead>
                    <tr>
                      <th className='font-medium'>
                        {t('production.translationsTab.bubble', 'Bóng')}
                      </th>
                      <th className='font-medium'>{sourceName}</th>
                      <th className='font-medium'>{targetName}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.sourceElements.map((src, idx) => {
                      const translated = page.elements.find(
                        (el) => el.sourceElementId === src.elementId,
                      );
                      return (
                        <tr
                          key={src.elementId}
                          className='border-b border-studio-line-soft dark:border-stone-800 align-top'
                        >
                          <td className='p-2 text-xs text-studio-ink-subtle dark:text-stone-400'>
                            {idx + 1}
                          </td>
                          <td className='p-2 text-studio-ink dark:text-stone-200'>
                            {src.text || (
                              <span className='text-studio-ink-subtle dark:text-stone-500'>—</span>
                            )}
                          </td>
                          <td className='p-2'>
                            {translated?.text ? (
                              <span className='text-studio-ink dark:text-stone-100'>
                                {translated.text}
                              </span>
                            ) : (
                              <span className='text-xs text-studio-ink-subtle dark:text-stone-500'>
                                {t('production.translationsTab.notEdited', '— chưa sửa')}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </DataTable>
              )}
              <p className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                {t(
                  'production.translationsTab.lockedNote',
                  'Tranh và bố cục đã khoá từ bản gốc — chỉ duyệt chữ trong bóng thoại.',
                )}
              </p>
            </>
          )}
        </section>

        <aside className='space-y-3 rounded-xl border border-studio-line-soft/80 dark:border-stone-800 bg-studio-paper-pure dark:bg-studio-paper-pure p-4 lg:sticky lg:top-3'>
          <div className='flex items-center justify-between gap-2'>
            <div className='flex items-center gap-1.5'>
              <span
                className={cn(
                  'h-2.5 w-2.5 rounded-sm',
                  getLangToken(selected.languageCode).colorClass,
                )}
              />
              <h3 className='text-sm font-bold text-studio-ink dark:text-stone-100'>
                {targetName}
              </h3>
            </div>
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 text-xs font-medium',
                statusToken(selected).className,
              )}
            >
              {statusToken(selected).label}
            </span>
          </div>

          {(selected.translatorName || selected.assigneeName) && (
            <div className='flex items-center justify-between text-xs text-studio-ink-muted dark:text-stone-400'>
              <span className='text-studio-ink-subtle dark:text-stone-400'>
                {t('production.translationsTab.lettererLabel', 'Sửa chữ')}
              </span>
              <span className='font-medium text-studio-ink dark:text-stone-200'>
                {selected.translatorName || selected.assigneeName}
              </span>
            </div>
          )}

          {bubbleStats.total > 0 && (
            <div className='space-y-1.5'>
              <div className='flex items-center justify-between text-xs text-studio-ink-muted dark:text-stone-400'>
                <span className='text-studio-ink-subtle dark:text-stone-400'>
                  {t('production.translationsTab.bubblesLabel', 'Bóng thoại')}
                </span>
                <span className='font-bold text-studio-ink dark:text-stone-200'>
                  {bubbleStats.done}/{bubbleStats.total}
                </span>
              </div>
              <ProgressBar
                value={bubbleStats.done}
                max={bubbleStats.total}
                tone='success'
                label={t('production.translationsTab.bubbles', {
                  done: bubbleStats.done,
                  total: bubbleStats.total,
                })}
                className='w-full'
              />
            </div>
          )}

          {selected.lastReviewComment && selected.status === 'Draft' && (
            <div className='rounded-md border-l-4 border-rose-400 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs text-rose-800 dark:text-rose-300'>
              <p className='font-semibold'>
                {t('production.translationsTab.previousComment', 'Ghi chú sửa lần trước:')}
              </p>
              <p className='mt-0.5'>{selected.lastReviewComment}</p>
            </div>
          )}

          {actionError && (
            <p className='text-xs text-rose-600 dark:text-rose-400' role='alert'>
              {actionError}
            </p>
          )}

          {pageReviews.isError && (
            <Alert tone='warning' title={t('production.translationsTab.pageStatusesFailed')}>
              <Button size='sm' variant='secondary' onClick={() => void pageReviews.refetch()}>
                {t('production.retry')}
              </Button>
            </Alert>
          )}
          {!!waitingForReview.length && (
            <p className='text-xs'>
              {t('production.translationsTab.waitingPages', { count: waitingForReview.length })}
            </p>
          )}
          {pageReview && page && (
            <div className='space-y-1 text-xs'>
              <p className='flex items-center justify-between gap-2'>
                <span className='text-studio-ink-subtle dark:text-stone-400'>
                  {t('production.translationsTab.pageStateLabel', { number: page.pageNumber })}
                </span>
                <span className='font-medium text-studio-ink dark:text-stone-200'>
                  {t(`production.producerTranslation.pageStates.${pageReview.status}`)}
                </span>
              </p>
              {pageReview.submittedByName && (
                <p>
                  {t('production.translationsTab.pageSubmittedBy', {
                    name: pageReview.submittedByName,
                  })}
                </p>
              )}
              {pageReview.reviewNote && (
                <p className='whitespace-pre-wrap'>{pageReview.reviewNote}</p>
              )}
            </div>
          )}
          {selfReview && pageReview?.status === 'Submitted' && isEditor && (
            <p className='text-xs'>{t('production.translationsTab.selfReview')}</p>
          )}
          {canDecide ? (
            <div className='space-y-2.5 pt-2 border-t border-studio-line-soft/80 dark:border-stone-800'>
              <Button
                variant='success'
                className='w-full'
                disabled={busy}
                onClick={() => void decide('Approve')}
              >
                {t('production.translationsTab.approvePage')}
              </Button>
              <details
                className='text-xs group'
                open={fixOpen || Object.keys(picks).length > 0}
                onToggle={(e) => setFixOpen(e.currentTarget.open)}
              >
                <summary className='cursor-pointer font-semibold text-rose-700 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300'>
                  {t('production.translationsTab.requestFix', 'Yêu cầu sửa chữ…')}
                </summary>
                <div className='mt-2'>
                  <TranslationBalloonFixForm
                    page={page}
                    picks={picks}
                    onPicksChange={setPicks}
                    overallComment={overallComment}
                    onOverallCommentChange={setOverallComment}
                    busy={busy}
                    onSend={(balloons) => void decide('RequestChange', balloons)}
                  />
                </div>
              </details>
            </div>
          ) : (
            !selfReview &&
            isEditor &&
            pageReview &&
            pageReview.status !== 'Submitted' && (
              <p
                className='pt-2 border-t border-studio-line-soft dark:border-stone-800 text-xs text-studio-ink-subtle dark:text-stone-400'
                data-testid='translation-decide-blocked'
              >
                {t(`production.translationsTab.decideBlocked.${pageReview.status}`)}
              </p>
            )
          )}
        </aside>
      </div>
    </div>
  );
};
