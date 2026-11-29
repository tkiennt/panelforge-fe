import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from '@/lib/i18n';
import { Lock, FileText, ExternalLink, RotateCcw, Loader2, Users } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { EmptyState } from '@/shared/ui';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';
import {
  extractScriptCharacters,
  isCharacterCompliant,
  type ScriptCharacter,
} from '../../lib/chapterScript';
import {
  chapterService,
  type ScriptVersionDetailDto,
  type ScriptVersionRow,
} from '@/services/chapter.service';
import { chapterCastService, type ChapterCastDto } from '@/services/chapterCast.service';
import { bibleService, type SeriesBibleDto } from '@/services/bible.service';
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

  // 1. Quản lý trạng thái sub-tab và nhân vật đang chọn
  const [activeSubTab, setActiveSubTab] = useState<ScriptSubTab>('script');
  const [selectedCharName, setSelectedCharName] = useState<string | null>(null);

  // Đổi chương: tab con và nhân vật về mặc định (§3.11.3 + Rule 34)
  useEffect(() => {
    setActiveSubTab('script');
    setSelectedCharName(null);
  }, [chapter.id]);

  // 2. Xác định trạng thái kịch bản thật (§3.11.3 + Rule 24)
  const isLocked =
    phase !== 'preProduction' || chapter.isScriptFrozen || chapter.scriptStatus === 'Frozen';
  const isDraft = !isLocked && chapter.scriptStatus === 'Draft';
  const isInReview = !isLocked && chapter.scriptStatus === 'InReview';

  // 3. Quản lý tải dữ liệu kịch bản, cast và Bible
  const [scriptDetail, setScriptDetail] = useState<ScriptVersionDetailDto | null>(null);
  const [scriptLoading, setScriptLoading] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);

  const [castData, setCastData] = useState<ChapterCastDto | null>(null);
  const [bibleData, setBibleData] = useState<SeriesBibleDto | null>(null);

  // Tải bản kịch bản phù hợp theo quy tắc (§3.11.3 + Rule 25)
  const loadScript = useCallback(async () => {
    // Nếu là bản nháp ở Tiền SX: không hiện bản nháp của Writer, hiển thị EmptyState
    if (isDraft) {
      setScriptDetail(null);
      setScriptLoading(false);
      setScriptError(null);
      return;
    }

    setScriptLoading(true);
    setScriptError(null);

    try {
      let targetVersionId: string | null = null;

      if (isLocked) {
        targetVersionId = chapter.frozenScriptVersionId || null;
      } else if (isInReview) {
        targetVersionId = chapter.lastSubmittedVersionId || null;
      }

      // Nếu chưa có ID gắn sẵn trong chapter, lấy danh sách versions để chọn bản phù hợp
      if (!targetVersionId) {
        const versions = await chapterService.getScriptVersions(chapter.id);
        if (versions && versions.length > 0) {
          if (isInReview) {
            // Bản đã gửi: có submittedAt mới nhất (Rule 25)
            const submittedVersions = versions.filter((v) => Boolean(v.submittedAt));
            if (submittedVersions.length > 0) {
              targetVersionId = submittedVersions[0].id;
            }
          } else {
            // Bản frozen / mới nhất
            targetVersionId = versions[0].id;
          }
        }
      }

      if (targetVersionId) {
        const detail = await chapterService.getScriptVersion(chapter.id, targetVersionId);
        setScriptDetail(detail);
      } else {
        setScriptDetail(null);
      }
    } catch (err: any) {
      setScriptError(
        err?.message || t('production.scriptTab.loadScriptError', 'Không thể tải kịch bản'),
      );
    } finally {
      setScriptLoading(false);
    }
  }, [
    chapter.id,
    chapter.frozenScriptVersionId,
    chapter.lastSubmittedVersionId,
    isDraft,
    isInReview,
    isLocked,
    t,
  ]);

  // Tải dữ liệu Cast & Bible
  const loadCastAndBible = useCallback(async () => {
    try {
      const castPromise = chapterCastService.getChapterCast(chapter.id).catch(() => null);
      const biblePromise = seriesId
        ? bibleService.getSeriesBible(seriesId).catch(() => null)
        : Promise.resolve(null);

      const [cast, bible] = await Promise.all([castPromise, biblePromise]);
      setCastData(cast);
      setBibleData(bible);
    } catch {
      // nuốt lỗi nhẹ để không phá vỡ kịch bản
    }
  }, [chapter.id, seriesId]);

  useEffect(() => {
    void loadScript();
  }, [loadScript]);

  useEffect(() => {
    void loadCastAndBible();
  }, [loadCastAndBible]);

  // 4. Gom nhân vật trong kịch bản bằng hàm thuần (Rule 31)
  const characters: ScriptCharacter[] = useMemo(() => {
    const rows = scriptDetail?.rows || [];
    return extractScriptCharacters(rows, castData?.entities, bibleData?.entries);
  }, [scriptDetail?.rows, castData?.entities, bibleData?.entries]);

  // Số lượng nhân vật chưa đạt Bible
  const nonCompliantCount = useMemo(() => {
    return characters.filter((c) => !isCharacterCompliant(c)).length;
  }, [characters]);

  // Tác giả kịch bản (Writer) có nguồn thật từ version summary hoặc chapter
  const writerName = scriptDetail?.version?.authorName || chapter.createdBy || null;

  // Gom các dòng theo từng trang cho cột trái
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

  // Tab items cho hàng đầu (§3.11.3)
  const topTabItems = [
    {
      id: 'script',
      label: t('production.scriptTab.subTabScript', 'Kịch bản'),
    },
    {
      id: 'bible',
      label: t('production.scriptTab.subTabBible', 'Series Bible'),
      count: nonCompliantCount > 0 ? nonCompliantCount : undefined,
    },
  ];

  return (
    <div className='space-y-4'>
      {/* Hàng đầu theo §3.11.3: SegTabs, chip trạng thái kịch bản, Writer, nút mở script/review */}
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap items-center gap-3'>
          <SegTabs
            items={topTabItems}
            value={activeSubTab}
            onChange={(val) => setActiveSubTab(val as ScriptSubTab)}
            aria-label={t('production.scriptTab.previewTabsAria', 'Xem trước kịch bản')}
          />

          {/* Chip trạng thái kịch bản thật (§3.11.3 + Rule 24) */}
          {isLocked ? (
            <span className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300 border border-stone-200 dark:border-stone-700'>
              <Lock className='w-3 h-3' />
              {t('production.scriptTab.statusFrozen', 'Đã khoá')}
            </span>
          ) : isInReview ? (
            <span className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800'>
              {t('production.scriptTab.statusInReview', 'Chờ Editor duyệt')}
            </span>
          ) : (
            <span className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400 border border-stone-200 dark:border-stone-700'>
              {t('production.scriptTab.statusDraft', 'Writer đang viết')}
            </span>
          )}

          {/* Thông tin Writer và chỉ xem (chỉ hiện tên khi có nguồn thật - Rule 24) */}
          <span className='text-xs text-stone-500 dark:text-stone-400'>
            {writerName && `${t('production.scriptTab.writerPrefix', 'Writer')} ${writerName} · `}
            {t('production.scriptTab.readOnlyNotice', 'chỉ xem')}
          </span>
        </div>

        {/* Nút mở script/review có sẵn (§3.11.3 + Rule 24) */}
        {workspaceId && seriesId && (
          <a
            href={buildScriptReviewUrl(workspaceId, seriesId, chapter.id)}
            target='_blank'
            rel='noopener noreferrer'
            className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
          >
            <span>{t('production.scriptTab.openReviewDetail', 'Đánh giá kịch bản')}</span>
            <ExternalLink className='w-3.5 h-3.5 text-stone-400' />
          </a>
        )}
      </div>

      {/* Tab con 1: Kịch bản */}
      {activeSubTab === 'script' && (
        <div>
          {/* Đang tải */}
          {scriptLoading && (
            <div className='p-12 text-center text-xs text-stone-500'>
              <Loader2 className='w-8 h-8 mx-auto mb-2 animate-spin text-orange-500' />
              <p>{t('production.scriptTab.loadingScript', 'Đang tải kịch bản…')}</p>
            </div>
          )}

          {/* Lỗi kèm nút thử lại */}
          {!scriptLoading && scriptError && (
            <div className='p-8 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20 text-center space-y-3'>
              <p className='text-xs text-rose-800 dark:text-rose-200'>{scriptError}</p>
              <button
                type='button'
                onClick={() => void loadScript()}
                className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-700 cursor-pointer'
              >
                <RotateCcw className='w-3.5 h-3.5' />
                <span>{t('production.scriptTab.retryBtn', 'Thử lại')}</span>
              </button>
            </div>
          )}

          {/* Bản nháp ở Tiền SX (§3.11.3 + Rule 28) */}
          {!scriptLoading && !scriptError && isDraft && (
            <div className='p-12 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
              <FileText className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
              <p className='text-xs text-stone-600 dark:text-stone-400 max-w-md mx-auto'>
                {writerName
                  ? t(
                      'production.scriptTab.draftWithWriter',
                      { writer: writerName, number: chapter.chapterNumber },
                      'Writer {writer} đang viết kịch bản Ch.{number} — chưa có bản nộp để xem.',
                    )
                  : t(
                      'production.scriptTab.draftWithoutWriter',
                      { number: chapter.chapterNumber },
                      'Writer đang viết kịch bản Ch.{number} — chưa có bản nộp để xem.',
                    )}
              </p>
            </div>
          )}

          {/* Trống nếu không có bản phù hợp */}
          {!scriptLoading &&
            !scriptError &&
            !isDraft &&
            (!scriptDetail || pagesMap.length === 0) && (
              <div className='p-12 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
                <FileText className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
                <p className='text-xs text-stone-500 dark:text-stone-400'>
                  {t(
                    'production.scriptTab.noScriptAvailable',
                    'Chưa có bản nộp kịch bản nào cho chương này.',
                  )}
                </p>
              </div>
            )}

          {/* Dữ liệu kịch bản: Lưới 1fr 280px (§3.11.3, responsive §1.4) */}
          {!scriptLoading && !scriptError && !isDraft && scriptDetail && pagesMap.length > 0 && (
            <div className='grid grid-cols-1 md:grid-cols-[1fr_280px] gap-4 items-start'>
              {/* Cột trái: Nội dung kịch bản theo trang */}
              <Panel className='p-3 sm:p-4 space-y-4'>
                {pagesMap.map(([pageNum, rows]) => (
                  <div key={pageNum} className='space-y-1.5'>
                    <div className='pt-2 pb-1 border-b border-stone-100 dark:border-stone-800'>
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

                        return (
                          <div
                            key={row.key || `row-${pageNum}-${idx}`}
                            className='grid grid-cols-[34px_96px_1fr] items-start gap-2 py-1.5 px-2 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-800/50 text-xs transition-colors'
                          >
                            {/* Mã khung: chỉ hiện khi có số khung > 0, không có thì để trống (Rule 30) */}
                            <div className='text-stone-400 dark:text-stone-500 font-mono select-none'>
                              {row.panel && row.panel > 0 ? `K${row.panel}` : ''}
                            </div>

                            {/* Người nói / Loại dòng */}
                            <div className='truncate'>
                              {isActionOrNarration ? (
                                <span className='text-stone-400 dark:text-stone-500 italic font-medium'>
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
                                    !compliant && matchingChar
                                      ? 'text-amber-700 dark:text-amber-400 hover:underline'
                                      : 'text-stone-800 dark:text-stone-200 hover:text-orange-600 dark:hover:text-orange-400'
                                  }`}
                                  title={t(
                                    'production.scriptTab.viewInBibleTitle',
                                    { name: charName },
                                    'Xem {name} trong Series Bible',
                                  )}
                                >
                                  {charName}
                                  {!compliant && matchingChar && ' !'}
                                </button>
                              )}
                            </div>

                            {/* Nội dung dòng kịch bản */}
                            <div
                              className={
                                isActionOrNarration
                                  ? 'italic text-stone-500 dark:text-stone-400 break-words'
                                  : 'text-stone-800 dark:text-stone-200 break-words'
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

              {/* Cột phải sticky: Nhân vật trong chương (§3.11.3) */}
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
                  {characters.length === 0 ? (
                    <p className='text-xs text-stone-500 p-2'>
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
                            className='w-full flex items-center justify-between p-2 rounded-lg text-left text-xs border border-transparent hover:border-stone-200 dark:hover:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer'
                          >
                            <div className='min-w-0 pr-2'>
                              <div className='font-bold text-stone-900 dark:text-stone-100 truncate'>
                                {char.name}
                              </div>
                              <div className='text-xs text-stone-400 dark:text-stone-500'>
                                {t(
                                  'production.scriptTab.linesCount',
                                  { count: char.lineCount },
                                  '{count} lời',
                                )}
                              </div>
                            </div>

                            {/* Chip trạng thái Bible của nhân vật (§3.11.3 + Rule 32) */}
                            <div className='shrink-0'>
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

                  <p className='text-xs text-stone-400 dark:text-stone-500 mt-3 pt-2 border-t border-stone-100 dark:border-stone-800'>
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

      {/* Tab con 2: Series Bible (§3.11.3 + Rule 33) */}
      {activeSubTab === 'bible' && (
        <ScriptBibleSubTab
          chapterNumber={chapter.chapterNumber}
          characters={characters}
          selectedCharacterName={selectedCharName}
          onSelectCharacterName={(name) => setSelectedCharName(name)}
          castData={castData}
          bibleEntries={bibleData?.entries}
          workspaceId={workspaceId}
          seriesId={seriesId}
        />
      )}
    </div>
  );
};
