import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { Lock, FileText, ExternalLink, RotateCcw, Loader2 } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';
import {
  extractScriptCharacters,
  isCharacterCompliant,
  resolveScriptVersionId,
  type ScriptCharacter,
} from '../../lib/chapterScript';
import { chapterService, type ScriptVersionRow } from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { bibleService } from '@/services/bible.service';
import { buildScriptReviewUrl } from '@/app/routePaths';
import { ScriptBibleSubTab } from './ScriptBibleSubTab';

export interface ScriptTabProps {
  chapterInfo: ProducerChapterInfo;
  workspaceId?: string;
  seriesId?: string;
  onNavigateTab: (tab: string) => void;
}

type ScriptSubTab = 'script' | 'bible';

export const ScriptTab: React.FC<ScriptTabProps> = ({ chapterInfo, workspaceId, seriesId }) => {
  const { t } = useTranslation('production');
  const { chapter, phase } = chapterInfo;

  const [activeSubTab, setActiveSubTab] = useState<ScriptSubTab>('script');
  const [selectedCharName, setSelectedCharName] = useState<string | null>(null);

  useEffect(() => {
    setActiveSubTab('script');
    setSelectedCharName(null);
  }, [chapter.id]);

  const isLocked =
    phase !== 'preProduction' ||
    Boolean(chapter.isScriptFrozen) ||
    chapter.scriptStatus === 'Frozen';
  const isDraft = !isLocked && chapter.scriptStatus === 'Draft';
  const isInReview = !isLocked && chapter.scriptStatus === 'InReview';

  const versionsQuery = useQuery({
    queryKey: ['chapter-script-versions', chapter.id],
    queryFn: () => chapterService.getScriptVersions(chapter.id),
    enabled: isInReview && !chapter.lastSubmittedVersionId,
  });

  const targetVersionId = useMemo(() => {
    return resolveScriptVersionId(chapter, phase, versionsQuery.data);
  }, [chapter, phase, versionsQuery.data]);

  const scriptQuery = useQuery({
    queryKey: ['chapter-script-detail', chapter.id, targetVersionId],
    queryFn: () => chapterService.getScriptVersion(chapter.id, targetVersionId!),
    enabled: Boolean(targetVersionId),
  });

  const castQuery = useQuery({
    queryKey: ['chapter-cast', chapter.id],
    queryFn: () => chapterCastService.getChapterCast(chapter.id),
    enabled: Boolean(chapter.id),
  });

  const bibleQuery = useQuery({
    queryKey: ['series-bible', seriesId, chapter.id],
    queryFn: () => bibleService.getSeriesBible(seriesId!),
    enabled: Boolean(seriesId),
  });

  const scriptLoading =
    (isInReview && !chapter.lastSubmittedVersionId && versionsQuery.isPending) ||
    (Boolean(targetVersionId) && scriptQuery.isPending);

  const scriptError =
    versionsQuery.error instanceof Error
      ? versionsQuery.error.message
      : scriptQuery.error instanceof Error
        ? scriptQuery.error.message
        : null;

  const isBibleLoading = castQuery.isPending || bibleQuery.isPending;
  const isBibleError = Boolean(castQuery.error || bibleQuery.error);
  const isBibleLoadingOrError = isBibleLoading || isBibleError;

  const scriptDetail = scriptQuery.data || null;

  const characters: ScriptCharacter[] = useMemo(() => {
    const rows = scriptDetail?.rows || [];
    return extractScriptCharacters(rows, castQuery.data?.entities, bibleQuery.data?.entries);
  }, [scriptDetail?.rows, castQuery.data?.entities, bibleQuery.data?.entries]);

  const nonCompliantCount = useMemo(() => {
    if (isBibleLoadingOrError) {
      return 0;
    }
    return characters.filter((c) => !isCharacterCompliant(c)).length;
  }, [characters, isBibleLoadingOrError]);

  const pagesMap = useMemo(() => {
    const rows = scriptDetail?.rows || [];
    const map = new Map<number, ScriptVersionRow[]>();
    rows.forEach((row) => {
      const p = row.page || 1;
      const list = map.get(p) || [];
      list.push(row);
      map.set(p, list);
    });
    return Array.from(map.entries()).sort(([a], [b]) => a - b);
  }, [scriptDetail?.rows]);

  const topTabItems = [
    {
      id: 'script',
      label: t('production.scriptTab.subTabScript', 'Kịch bản'),
    },
    {
      id: 'bible',
      label: t('production.scriptTab.subTabBible', 'Series Bible'),
      count: !isBibleLoadingOrError && nonCompliantCount > 0 ? nonCompliantCount : undefined,
    },
  ];

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap items-center gap-3'>
          <SegTabs
            items={topTabItems}
            value={activeSubTab}
            onChange={(val) => setActiveSubTab(val as ScriptSubTab)}
            aria-label={t('production.scriptTab.previewTabsAria', 'Xem trước kịch bản')}
          />

          {isLocked ? (
            <span className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-studio-hover text-studio-ink-muted dark:bg-stone-800 dark:text-stone-300 border border-studio-line-soft dark:border-stone-700'>
              <Lock className='w-3 h-3' />
              {t('production.scriptTab.statusFrozen', 'Đã khoá')}
            </span>
          ) : isInReview ? (
            <span className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800'>
              {t('production.scriptTab.statusInReview', 'Chờ Editor duyệt')}
            </span>
          ) : isDraft ? (
            <span className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-studio-hover text-studio-ink-muted dark:bg-stone-800 dark:text-stone-400 border border-studio-line-soft dark:border-stone-700'>
              {t('production.scriptTab.statusDraft', 'Writer đang viết')}
            </span>
          ) : null}

          <span className='text-xs text-studio-ink-subtle dark:text-stone-400'>
            {t('production.scriptTab.readOnlyNotice', 'chỉ xem')}
          </span>
        </div>

        {workspaceId && seriesId && (
          <Link
            to={buildScriptReviewUrl(workspaceId, seriesId, chapter.id)}
            target='_blank'
            rel='noopener noreferrer'
            className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-studio-ink-muted dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
          >
            <span>{t('production.scriptTab.openReviewDetail', 'Đánh giá kịch bản')}</span>
            <ExternalLink className='w-3.5 h-3.5 text-studio-ink-faint' />
          </Link>
        )}
      </div>

      {activeSubTab === 'script' && (
        <div>
          {scriptLoading && (
            <div className='p-12 text-center text-xs text-studio-ink-subtle'>
              <Loader2 className='w-8 h-8 mx-auto mb-2 animate-spin text-orange-500' />
              <p>{t('production.scriptTab.loadingScript', 'Đang tải kịch bản…')}</p>
            </div>
          )}

          {!scriptLoading && scriptError && (
            <div className='p-8 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20 text-center space-y-3'>
              <p className='text-xs text-rose-800 dark:text-rose-200'>{scriptError}</p>
              <button
                type='button'
                onClick={() => {
                  if (versionsQuery.error) void versionsQuery.refetch();
                  if (scriptQuery.error) void scriptQuery.refetch();
                }}
                className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-studio-paper-pure dark:bg-stone-800 border border-studio-line-soft dark:border-stone-700 text-xs font-medium text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-700 cursor-pointer'
              >
                <RotateCcw className='w-3.5 h-3.5' />
                <span>{t('production.scriptTab.retryBtn', 'Thử lại')}</span>
              </button>
            </div>
          )}

          {!scriptLoading && !scriptError && isDraft && (
            <div className='p-12 rounded-xl border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 text-center'>
              <FileText className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
              <p className='text-xs text-studio-ink-muted dark:text-stone-400 max-w-md mx-auto'>
                {t(
                  'production.scriptTab.draftWithoutWriter',
                  { number: chapter.chapterNumber },
                  'Writer đang viết kịch bản Ch.{number} — chưa có bản nộp để xem.',
                )}
              </p>
            </div>
          )}

          {!scriptLoading &&
            !scriptError &&
            !isDraft &&
            (!scriptDetail || pagesMap.length === 0) && (
              <div className='p-12 rounded-xl border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 text-center'>
                <FileText className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
                <p className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                  {t(
                    'production.scriptTab.noScriptAvailable',
                    'Chưa có bản nộp kịch bản nào cho chương này.',
                  )}
                </p>
              </div>
            )}

          {!scriptLoading && !scriptError && !isDraft && scriptDetail && pagesMap.length > 0 && (
            <div className='grid grid-cols-1 md:grid-cols-[1fr_280px] gap-4 items-start'>
              <Panel className='p-3 sm:p-4 space-y-4'>
                {pagesMap.map(([pageNum, rows]) => (
                  <div key={pageNum} className='space-y-1.5'>
                    <div className='pt-2 pb-1 border-b border-studio-line-soft dark:border-stone-800'>
                      <span className='text-xs font-bold text-orange-600 dark:text-orange-500'>
                        {t('production.scriptTab.pageHeading', { page: pageNum }, 'Trang {page}')}
                      </span>
                    </div>

                    <div className='space-y-0.5'>
                      {rows.map((row, idx) => {
                        const rawType = (row.type || '').trim().toLowerCase();
                        const isActionOrNarration =
                          rawType === 'action' || rawType === 'narration' || rawType === 'sfx';
                        const charName = (row.label || '').trim();
                        const matchingChar = charName
                          ? characters.find((c) => c.name.toLowerCase() === charName.toLowerCase())
                          : null;
                        const compliant = matchingChar ? isCharacterCompliant(matchingChar) : false;
                        const showWarning = !isBibleLoadingOrError && !compliant && matchingChar;

                        return (
                          <div
                            key={row.key || `row-${pageNum}-${idx}`}
                            className='grid grid-cols-[34px_96px_1fr] items-start gap-2 py-1.5 px-2 rounded-lg hover:bg-studio-paper-warm dark:hover:bg-stone-800/50 text-xs transition-colors'
                          >
                            <div className='text-studio-ink-faint dark:text-stone-500 font-mono select-none'>
                              {row.panel && row.panel > 0 ? `K${row.panel}` : ''}
                            </div>

                            <div className='truncate'>
                              {isActionOrNarration ? (
                                <span className='text-studio-ink-faint dark:text-stone-500 italic font-medium'>
                                  {t('production.scriptTab.descriptionLabel', 'Mô tả')}
                                </span>
                              ) : (
                                <button
                                  type='button'
                                  onClick={() => {
                                    if (charName) {
                                      setActiveSubTab('bible');
                                      setSelectedCharName(charName);
                                    }
                                  }}
                                  className={`text-left font-semibold truncate cursor-pointer transition-colors ${
                                    showWarning
                                      ? 'text-amber-700 dark:text-amber-400 hover:underline'
                                      : 'text-studio-ink dark:text-stone-200 hover:text-orange-600 dark:hover:text-orange-400'
                                  }`}
                                  title={t(
                                    'production.scriptTab.viewInBibleTitle',
                                    { name: charName },
                                    'Xem {name} trong Series Bible',
                                  )}
                                >
                                  {charName}
                                  {showWarning && ' !'}
                                </button>
                              )}
                            </div>

                            <div
                              className={
                                isActionOrNarration
                                  ? 'italic text-studio-ink-subtle dark:text-stone-400 break-words'
                                  : 'text-studio-ink dark:text-stone-200 break-words'
                              }
                            >
                              {row.text}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </Panel>

              <div className='md:sticky md:top-4'>
                <Panel
                  title={t('production.scriptTab.charactersPanelTitle', 'Nhân vật trong chương')}
                  note={t(
                    'production.scriptTab.charactersPanelCount',
                    { count: characters.length },
                    '{count} nhân vật',
                  )}
                  className='p-3'
                >
                  {isBibleLoading ? (
                    <div className='p-6 text-center text-xs text-studio-ink-subtle'>
                      <Loader2 className='w-6 h-6 mx-auto mb-2 animate-spin text-orange-500' />
                      <p>
                        {t('production.scriptTab.loadingBible', 'Đang tải dữ liệu Series Bible…')}
                      </p>
                    </div>
                  ) : isBibleError ? (
                    <div className='p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20 text-center space-y-2'>
                      <p className='text-xs text-rose-800 dark:text-rose-200'>
                        {castQuery.error instanceof Error
                          ? castQuery.error.message
                          : bibleQuery.error instanceof Error
                            ? bibleQuery.error.message
                            : t(
                                'production.scriptTab.loadBibleError',
                                'Không thể tải dữ liệu Series Bible',
                              )}
                      </p>
                      <button
                        type='button'
                        onClick={() => {
                          if (castQuery.error) void castQuery.refetch();
                          if (bibleQuery.error) void bibleQuery.refetch();
                        }}
                        className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-studio-paper-pure dark:bg-stone-800 border border-studio-line-soft dark:border-stone-700 text-xs font-medium text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-700 cursor-pointer'
                      >
                        <RotateCcw className='w-3.5 h-3.5' />
                        <span>{t('production.scriptTab.retryBtn', 'Thử lại')}</span>
                      </button>
                    </div>
                  ) : characters.length === 0 ? (
                    <p className='text-xs text-studio-ink-subtle p-2'>
                      {t('production.scriptTab.noCharactersFound', 'Không tìm thấy nhân vật nào.')}
                    </p>
                  ) : (
                    <div className='space-y-1.5'>
                      {characters.map((char) => {
                        return (
                          <button
                            key={char.name}
                            type='button'
                            onClick={() => {
                              setActiveSubTab('bible');
                              setSelectedCharName(char.name);
                            }}
                            className='w-full flex items-center justify-between p-2 rounded-lg text-left text-xs border border-transparent hover:border-studio-line-soft dark:hover:border-stone-700 hover:bg-studio-paper-warm dark:hover:bg-stone-800 transition-colors cursor-pointer'
                          >
                            <div className='min-w-0 pr-2'>
                              <div className='font-bold text-studio-ink dark:text-stone-100 truncate'>
                                {char.name}
                              </div>
                              <div className='text-xs text-studio-ink-faint dark:text-stone-500'>
                                {t(
                                  'production.scriptTab.linesCount',
                                  { count: char.lineCount },
                                  '{count} lời',
                                )}
                              </div>
                            </div>

                            <div className='shrink-0'>
                              {char.status === 'crowd' && (
                                <span className='px-2 py-0.5 rounded text-xs font-medium bg-studio-hover text-studio-ink-muted dark:bg-stone-800 dark:text-stone-300'>
                                  {t('production.scriptTab.chipCrowd', 'Quần chúng')}
                                </span>
                              )}
                              {char.status === 'missing_bible' && (
                                <span className='px-2 py-0.5 rounded text-xs font-medium bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'>
                                  {t('production.scriptTab.chipMissingBible', 'Thiếu Bible')}
                                </span>
                              )}
                              {char.status === 'no_era' && (
                                <span className='px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'>
                                  {t('production.scriptTab.chipNoEra', 'Chưa chọn biến thể')}
                                </span>
                              )}
                              {char.status === 'pending_approval' && (
                                <span className='px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'>
                                  {t('production.scriptTab.chipPending', 'Chờ duyệt')}
                                </span>
                              )}
                              {char.status === 'canon_locked' && (
                                <span className='px-2 py-0.5 rounded text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'>
                                  {char.variantLabel ||
                                    t('production.scriptTab.chipCanon', 'Canon')}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <p className='text-xs text-studio-ink-faint dark:text-stone-500 mt-3 pt-2 border-t border-studio-line-soft dark:border-stone-800'>
                    {t(
                      'production.scriptTab.producerNoticeFooter',
                      'Bấm tên nhân vật để xem thiết kế theo đúng era của chương. Producer chỉ xem — Writer sửa, Editor duyệt.',
                    )}
                  </p>
                </Panel>
              </div>
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'bible' && (
        <ScriptBibleSubTab
          chapterNumber={chapter.chapterNumber}
          characters={characters}
          selectedCharacterName={selectedCharName}
          onSelectCharacterName={(name) => setSelectedCharName(name)}
          castData={castQuery.data}
          bibleEntries={bibleQuery.data?.entries}
          scriptRows={scriptDetail?.rows}
          workspaceId={workspaceId}
          seriesId={seriesId}
          isLoading={isBibleLoading}
          isError={isBibleError}
          errorMessage={
            castQuery.error instanceof Error
              ? castQuery.error.message
              : bibleQuery.error instanceof Error
                ? bibleQuery.error.message
                : t('production.scriptTab.loadBibleError', 'Không thể tải dữ liệu Series Bible')
          }
          onRetry={() => {
            if (castQuery.error) void castQuery.refetch();
            if (bibleQuery.error) void bibleQuery.refetch();
          }}
        />
      )}
    </div>
  );
};
