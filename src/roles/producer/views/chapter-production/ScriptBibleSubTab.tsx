import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { Check, ExternalLink, BookOpen, Users, RotateCcw } from 'lucide-react';
import { Spinner } from '@/shared/ui';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import type { ScriptCharacter } from '../../lib/chapterScript';
import {
  formatScriptAppearance,
  isCharacterCompliant,
  isBibleEntryUsedInChapter,
} from '../../lib/chapterScript';
import type { BibleEntryDto, BibleCategory } from '@/services/bible.service';
import type { ChapterCastDto } from '@/services/chapterCast.service';
import type { ScriptVersionRow } from '@/services/chapter.service';
import { buildBibleUrl } from '@/app/routePaths';

export interface ScriptBibleSubTabProps {
  chapterNumber: number;
  characters: ScriptCharacter[];
  selectedCharacterName?: string | null;
  onSelectCharacterName?: (name: string) => void;
  castData?: ChapterCastDto | null;
  bibleEntries?: BibleEntryDto[] | null;
  scriptRows?: ScriptVersionRow[] | null;
  workspaceId?: string;
  seriesId?: string;
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
}

type BibleTabCategory = 'characters' | 'locations' | 'props' | 'terminology' | 'style' | 'facts';

export const ScriptBibleSubTab: React.FC<ScriptBibleSubTabProps> = ({
  chapterNumber,
  characters,
  selectedCharacterName,
  onSelectCharacterName,
  castData,
  bibleEntries,
  scriptRows,
  workspaceId,
  seriesId,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
}) => {
  const { t } = useTranslation('production');
  const [activeCategory, setActiveCategory] = useState<BibleTabCategory>('characters');

  const effectiveSelectedChar = useMemo(() => {
    if (characters.length === 0) return null;
    if (selectedCharacterName) {
      const found = characters.find(
        (c) => c.name.toLowerCase() === selectedCharacterName.toLowerCase(),
      );
      if (found) return found;
    }
    const firstNonCompliant = characters.find((c) => !isCharacterCompliant(c));
    return firstNonCompliant || characters[0];
  }, [characters, selectedCharacterName]);

  const otherCategoryEntries = useMemo(() => {
    const all = bibleEntries || [];
    const isUsed = (entry: BibleEntryDto) => {
      return isBibleEntryUsedInChapter(entry, castData?.entities, scriptRows);
    };

    const filterByCategory = (cat: BibleCategory | string) => {
      return all.filter((e) => {
        const c = String(e.category).toLowerCase();
        const target = String(cat).toLowerCase();
        return (c === target || c === target.replace(/s$/, '')) && isUsed(e);
      });
    };

    return {
      locations: filterByCategory('Location'),
      props: filterByCategory('Prop'),
      terminology: filterByCategory('Terminology'),
      style: filterByCategory('StyleRule'),
      facts: filterByCategory('PlotFact'),
    };
  }, [bibleEntries, castData?.entities, scriptRows]);

  const nonCompliantCharactersCount = useMemo(() => {
    return characters.filter((c) => !isCharacterCompliant(c)).length;
  }, [characters]);

  const categoryTabItems = [
    {
      id: 'characters',
      name: t('production.scriptTab.catCharacters', 'Nhân vật'),
      label: `${t('production.scriptTab.catCharacters', 'Nhân vật')} (${characters.length})`,
      count: nonCompliantCharactersCount > 0 ? nonCompliantCharactersCount : undefined,
    },
    {
      id: 'locations',
      name: t('production.scriptTab.catLocations', 'Bối cảnh'),
      label: `${t('production.scriptTab.catLocations', 'Bối cảnh')} (${otherCategoryEntries.locations.length})`,
    },
    {
      id: 'props',
      name: t('production.scriptTab.catProps', 'Đạo cụ'),
      label: `${t('production.scriptTab.catProps', 'Đạo cụ')} (${otherCategoryEntries.props.length})`,
    },
    {
      id: 'terminology',
      name: t('production.scriptTab.catTerminology', 'Thuật ngữ'),
      label: `${t('production.scriptTab.catTerminology', 'Thuật ngữ')} (${otherCategoryEntries.terminology.length})`,
    },
    {
      id: 'style',
      name: t('production.scriptTab.catStyle', 'Quy tắc mỹ thuật'),
      label: `${t('production.scriptTab.catStyle', 'Quy tắc mỹ thuật')} (${otherCategoryEntries.style.length})`,
    },
    {
      id: 'facts',
      name: t('production.scriptTab.catFacts', 'Tình tiết'),
      label: `${t('production.scriptTab.catFacts', 'Tình tiết')} (${otherCategoryEntries.facts.length})`,
    },
  ];

  if (isLoading) {
    return (
      <div className='p-12 text-center text-xs text-studio-ink-subtle'>
        <Spinner size='xl' tone='brand' className='mx-auto mb-2 flex w-fit' />
        <p>{t('production.scriptTab.loadingBible', 'Đang tải dữ liệu Series Bible…')}</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className='p-8 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20 text-center space-y-3'>
        <p className='text-xs text-rose-800 dark:text-rose-200'>
          {errorMessage ||
            t('production.scriptTab.loadBibleError', 'Không thể tải dữ liệu Series Bible')}
        </p>
        {onRetry && (
          <button
            type='button'
            onClick={onRetry}
            className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-studio-paper-pure dark:bg-stone-800 border border-studio-line-soft dark:border-stone-700 text-xs font-medium text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-700 cursor-pointer'
          >
            <RotateCcw className='w-3.5 h-3.5' />
            <span>{t('production.scriptTab.retryBtn', 'Thử lại')}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className='space-y-4'>
      <div className='flex items-center overflow-x-auto pb-1'>
        <SegTabs
          items={categoryTabItems}
          value={activeCategory}
          onChange={(val) => setActiveCategory(val as BibleTabCategory)}
          aria-label={t('production.scriptTab.bibleCategoriesAria', 'Phân loại Series Bible')}
        />
      </div>

      {activeCategory === 'characters' && (
        <div className='grid grid-cols-1 md:grid-cols-[260px_1fr] gap-4 items-start'>
          <Panel
            title={t(
              'production.scriptTab.charactersInChapterTitle',
              { number: chapterNumber },
              'Nhân vật xuất hiện trong Ch.{number}',
            )}
            className='p-3'
          >
            {characters.length === 0 ? (
              <p className='text-xs text-studio-ink-subtle p-4 text-center'>
                {t(
                  'production.scriptTab.noCharactersInScript',
                  'Chưa có nhân vật nào trong kịch bản.',
                )}
              </p>
            ) : (
              <div
                className='space-y-1'
                role='radiogroup'
                aria-label={t('production.scriptTab.selectCharacterAria', 'Chọn nhân vật')}
              >
                {characters.map((char) => {
                  const isSelected =
                    effectiveSelectedChar?.name.toLowerCase() === char.name.toLowerCase();
                  const compliant = isCharacterCompliant(char);

                  return (
                    <button
                      key={char.name}
                      type='button'
                      role='radio'
                      aria-checked={isSelected}
                      onClick={() => onSelectCharacterName?.(char.name)}
                      className={`w-full flex items-center justify-between p-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                        isSelected
                          ? 'border border-orange-500 bg-studio-accent-soft/60 dark:bg-orange-950/20 text-studio-ink dark:text-stone-100 font-semibold'
                          : 'border border-transparent hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-studio-ink-muted dark:text-stone-300'
                      }`}
                    >
                      <div className='min-w-0 pr-2'>
                        <div className='font-bold truncate'>{char.name}</div>
                        <div className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                          {t(
                            'production.scriptTab.dialogueCount',
                            { count: char.lineCount },
                            '{count} lời thoại',
                          )}
                        </div>
                      </div>
                      <div className='shrink-0'>
                        {compliant ? (
                          <span
                            className='inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                            title={t('production.scriptTab.canonLockedTitle', 'Canon đã khoá')}
                          >
                            <Check className='w-3 h-3' />
                          </span>
                        ) : (
                          <span
                            className='inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400 font-bold text-xs'
                            title={t('production.scriptTab.notCompliantTitle', 'Chưa đạt Bible')}
                          >
                            !
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Panel>

          {effectiveSelectedChar ? (
            <Panel className='p-5 space-y-4'>
              <div className='flex flex-wrap items-start justify-between gap-3 border-b border-studio-line-soft dark:border-stone-800 pb-3'>
                <div>
                  <h3 className='text-base font-bold text-studio-ink dark:text-stone-100'>
                    {effectiveSelectedChar.name}
                  </h3>
                  <p className='text-xs text-studio-ink-subtle dark:text-stone-400 mt-0.5'>
                    {effectiveSelectedChar.bibleEntry?.subtitle ||
                      effectiveSelectedChar.bibleEntry?.description ||
                      t('production.scriptTab.characterDefaultSubtitle', 'Nhân vật')}
                    {' · '}
                    {t(
                      'production.scriptTab.dialogueCountInChapter',
                      { count: effectiveSelectedChar.lineCount },
                      '{count} lời thoại trong chương',
                    )}
                    {' · '}
                    {t(
                      'production.scriptTab.firstAppearanceAt',
                      { pos: formatScriptAppearance(effectiveSelectedChar.firstAppearance) },
                      'xuất hiện {pos}',
                    )}
                  </p>
                </div>

                {workspaceId && seriesId && effectiveSelectedChar.bibleEntryId && (
                  <Link
                    to={buildBibleUrl(workspaceId, seriesId, {
                      entry: effectiveSelectedChar.bibleEntryId,
                    })}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-studio-ink-muted dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
                  >
                    <span>{t('production.scriptTab.openBibleBtn', 'Mở Series Bible')}</span>
                    <ExternalLink className='w-3.5 h-3.5' />
                  </Link>
                )}
              </div>

              {effectiveSelectedChar.isCrowd || effectiveSelectedChar.status === 'crowd' ? (
                <div className='space-y-4'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-studio-hover text-studio-ink-muted dark:bg-stone-800 dark:text-stone-300'>
                      {t('production.scriptTab.chipCrowd', 'Quần chúng')}
                    </span>
                  </div>

                  <div className='grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-4 items-start'>
                    <div className='w-full aspect-[3/4] rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-hover dark:bg-stone-800 overflow-hidden flex items-center justify-center'>
                      {effectiveSelectedChar.referenceImageUrl ? (
                        <AuthenticatedImage
                          src={effectiveSelectedChar.referenceImageUrl}
                          alt={effectiveSelectedChar.name}
                          className='w-full h-full object-cover'
                        />
                      ) : (
                        <div className='text-center p-3 text-studio-ink-faint'>
                          <Users className='w-8 h-8 mx-auto mb-1 opacity-50' />
                          <span className='text-xs'>
                            {t('production.scriptTab.noConceptImg', 'Chưa có ảnh')}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className='space-y-2 text-xs'>
                      {effectiveSelectedChar.summary && (
                        <div>
                          <span className='font-semibold text-studio-ink-muted dark:text-stone-300 block mb-0.5'>
                            {t('production.scriptTab.appearanceTitle', 'Mô tả & Ngoại hình')}:
                          </span>
                          <p className='text-studio-ink-muted dark:text-stone-400 bg-studio-paper-warm dark:bg-stone-800/50 p-2.5 rounded-lg'>
                            {effectiveSelectedChar.summary}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : effectiveSelectedChar.status === 'missing_bible' ? (
                <div className='p-4 rounded-lg border-l-4 border-rose-500 bg-rose-50/60 dark:bg-rose-950/20 space-y-1'>
                  <h4 className='font-bold text-rose-900 dark:text-rose-200 text-xs'>
                    {t('production.scriptTab.missingBibleTitle', 'Chưa có trong Series Bible')}
                  </h4>
                  <p className='text-xs text-studio-ink-muted dark:text-stone-400'>
                    {t(
                      'production.scriptTab.missingBibleDesc',
                      'Writer cần thêm nhân vật, Editor xác nhận canon trước khi bắt đầu sản xuất để Artist có thiết kế tham chiếu.',
                    )}
                  </p>
                </div>
              ) : effectiveSelectedChar.status === 'no_era' ? (
                <div className='p-4 rounded-lg border-l-4 border-amber-500 bg-amber-50/60 dark:bg-amber-950/20 space-y-2'>
                  <h4 className='font-bold text-amber-900 dark:text-amber-200 text-xs'>
                    {t('production.scriptTab.noEraTitle', 'Chưa chọn biến thể')}
                  </h4>
                  <p className='text-xs text-studio-ink-muted dark:text-stone-400'>
                    {effectiveSelectedChar.castItem?.availableRevisions &&
                    effectiveSelectedChar.castItem.availableRevisions.length > 0
                      ? t(
                          'production.scriptTab.availableErasList',
                          {
                            list: effectiveSelectedChar.castItem.availableRevisions
                              .map((r) => r.variantLabel || `v${r.versionNumber}`)
                              .join(' · '),
                          },
                          'Era hiện có: {list}',
                        )
                      : t(
                          'production.scriptTab.noEraDesc',
                          'Nhân vật chưa được gán biến thể phù hợp cho chương này.',
                        )}
                  </p>
                </div>
              ) : (
                <div className='space-y-4'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='font-bold text-xs text-studio-ink dark:text-stone-100'>
                      {t(
                        'production.scriptTab.eraUsedForChapter',
                        {
                          number: chapterNumber,
                          era:
                            effectiveSelectedChar.variantLabel ||
                            t('production.scriptTab.defaultEra', 'Mặc định'),
                        },
                        'Era dùng cho Ch.{number}: {era}',
                      )}
                    </span>
                    {effectiveSelectedChar.status === 'canon_locked' ? (
                      <span className='inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'>
                        <Check className='w-3 h-3' />
                        {t('production.scriptTab.canonLockedBadge', 'Canon đã khoá')}
                      </span>
                    ) : (
                      <span className='inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'>
                        {t('production.scriptTab.pendingApprovalBadge', 'Chờ Editor xác nhận')}
                      </span>
                    )}
                  </div>

                  <div className='grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-4 items-start'>
                    <div className='w-full aspect-[3/4] rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-hover dark:bg-stone-800 overflow-hidden flex items-center justify-center'>
                      {effectiveSelectedChar.referenceImageUrl ? (
                        <AuthenticatedImage
                          src={effectiveSelectedChar.referenceImageUrl}
                          alt={effectiveSelectedChar.name}
                          className='w-full h-full object-cover'
                        />
                      ) : (
                        <div className='text-center p-3 text-studio-ink-faint'>
                          <Users className='w-8 h-8 mx-auto mb-1 opacity-50' />
                          <span className='text-xs'>
                            {t('production.scriptTab.noConceptImg', 'Chưa có ảnh')}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className='space-y-2 text-xs'>
                      {effectiveSelectedChar.summary && (
                        <div>
                          <span className='font-semibold text-studio-ink-muted dark:text-stone-300 block mb-0.5'>
                            {t('production.scriptTab.appearanceTitle', 'Mô tả & Ngoại hình')}:
                          </span>
                          <p className='text-studio-ink-muted dark:text-stone-400 bg-studio-paper-warm dark:bg-stone-800/50 p-2.5 rounded-lg'>
                            {effectiveSelectedChar.summary}
                          </p>
                        </div>
                      )}

                      {effectiveSelectedChar.status === 'pending_approval' && (
                        <p className='text-xs text-amber-700 dark:text-amber-400 font-medium'>
                          {t(
                            'production.scriptTab.eraPendingWarning',
                            'Era này đang chặn bắt đầu sản xuất cho tới khi Editor xác nhận.',
                          )}
                        </p>
                      )}

                      {effectiveSelectedChar.castItem?.availableRevisions &&
                        effectiveSelectedChar.castItem.availableRevisions.length > 1 && (
                          <div className='text-xs text-studio-ink-subtle pt-1'>
                            <span>{t('production.scriptTab.otherErasLabel', 'Era khác')}: </span>
                            <span>
                              {effectiveSelectedChar.castItem.availableRevisions
                                .filter(
                                  (r) => r.revisionId !== effectiveSelectedChar.boundRevisionId,
                                )
                                .map((r) => r.variantLabel || `v${r.versionNumber}`)
                                .join(' · ')}
                            </span>
                          </div>
                        )}
                    </div>
                  </div>
                </div>
              )}
            </Panel>
          ) : (
            <div className='p-6 text-center text-xs text-studio-ink-subtle'>
              {t(
                'production.scriptTab.selectACharacter',
                'Chọn một nhân vật để xem chi tiết Bible.',
              )}
            </div>
          )}
        </div>
      )}

      {activeCategory !== 'characters' && (
        <Panel
          title={t(
            'production.scriptTab.entriesUsedInChapter',
            {
              number: chapterNumber,
              type: categoryTabItems.find((c) => c.id === activeCategory)?.name || '',
            },
            'Mục dùng trong Ch.{number}',
          )}
          className='p-4'
        >
          {otherCategoryEntries[activeCategory].length === 0 ? (
            <div className='p-8 text-center text-xs text-studio-ink-subtle dark:text-stone-400'>
              <BookOpen className='w-8 h-8 mx-auto mb-2 text-studio-ink-faint dark:text-stone-600' />
              <p>
                {t(
                  'production.scriptTab.emptyOtherCategory',
                  {
                    number: chapterNumber,
                    type: (
                      categoryTabItems.find((c) => c.id === activeCategory)?.name || ''
                    ).toLowerCase(),
                  },
                  'Ch.{number} không dùng mục {type} nào.',
                )}
              </p>
            </div>
          ) : (
            <div className='grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3'>
              {otherCategoryEntries[activeCategory].map((entry) => (
                <div
                  key={entry.id}
                  className='p-3 rounded-lg border border-studio-line-soft dark:border-stone-700 bg-studio-paper-pure dark:bg-stone-800/60 space-y-1 text-xs'
                >
                  <div className='flex items-center justify-between gap-1'>
                    <span className='font-bold text-studio-ink dark:text-stone-100 truncate'>
                      {entry.name}
                    </span>
                    {entry.code && (
                      <span className='px-1.5 py-0.5 rounded text-xs font-mono bg-studio-hover dark:bg-stone-700 text-studio-ink-muted dark:text-stone-300 shrink-0'>
                        {entry.code}
                      </span>
                    )}
                  </div>
                  {entry.description && (
                    <p className='text-studio-ink-subtle dark:text-stone-400 line-clamp-2'>
                      {entry.description}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
};
