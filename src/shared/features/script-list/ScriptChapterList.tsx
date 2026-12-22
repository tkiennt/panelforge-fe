import React, { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, ChevronRight, Clock, Hash, Plus, Snowflake } from 'lucide-react';
import { PageContainer } from '@/shared/components/PageContainer';
import { Button, PageHeader, StatusBadge } from '@/shared/ui';
import type { ChapterDto } from '@/services/chapter.service';
import type { SeriesDetailDto } from '@/services/series.service';
import { formatSeriesFormat } from '@/shared/utils/seriesFormat';
import { useTranslation } from '@/lib/i18n';
import { CompactChapterList, type ChapterListFilter } from '@/shared/features/chapter-list';
import {
  getRowStatus,
  isApprovedOrPublished,
  isScriptFrozen,
  isScriptWriting,
  scriptStatusRank,
  type ScriptRowStatus,
} from './scriptListModel';
import { CreateChapterModal, type CreateChapterHandler } from './CreateChapterModal';
import type { StoryArcDto } from '@/services/story.service';
import { RenumberChapterModal } from './RenumberChapterModal';

export interface ScriptChapterListProps {
  chapters: ChapterDto[];
  currentChapterId?: string | null;
  seriesDetail?: SeriesDetailDto | null;
  loadingChapters?: boolean;
  onSelectChapter: (chapter: ChapterDto) => void;
  /** Hiện nút "Đọc demo" trên mỗi dòng khi có. */
  onReadChapter?: (chapter: ChapterDto) => void;
  /** Producer và Writer của Series (X1): bật nút và hộp thoại tạo chương. */
  canCreateChapter?: boolean;
  onCreateChapter?: CreateChapterHandler;
  /** Arc cho hộp Thêm chương. */
  arcs?: Pick<StoryArcDto, 'id' | 'title' | 'status'>[];
  /** RDS-V20: có thì Producer/Writer của Series (canCreateChapter) đổi số chương PreProduction. */
  onChapterRenumbered?: (chapter: ChapterDto) => void;
  onShowToast?: (title: string, desc: string) => void;
  /**
   * `editor`: người viết kịch bản (hiện đề cương và mã băm bản khóa).
   * `reference`: vai trò chỉ đọc kịch bản để đối chiếu (Artist, Letterer).
   */
  presentationMode?: 'editor' | 'reference';
  /** Khi false, nút chính luôn là "Xem kịch bản" (vd Editor mở màn duyệt). */
  canEditScript?: boolean;
}

const STATUS_LABEL_KEYS: Record<ScriptRowStatus, string> = {
  preProduction: 'statusPreProduction',
  inProgress: 'statusInProgress',
  frozen: 'statusFrozen',
  approved: 'statusApproved',
  published: 'statusPublished',
};

export const ScriptChapterList: React.FC<ScriptChapterListProps> = ({
  chapters,
  currentChapterId,
  seriesDetail,
  loadingChapters = false,
  onSelectChapter,
  onReadChapter,
  canCreateChapter = false,
  onCreateChapter,
  arcs,
  onChapterRenumbered,
  onShowToast,
  presentationMode = 'editor',
  canEditScript = true,
}) => {
  const { t: tf } = useTranslation('features');
  const t = (key: string, params?: Record<string, string | number>) =>
    tf(`scriptList.${key}`, params);
  const isReference = presentationMode === 'reference';
  const [createOpen, setCreateOpen] = useState(false);
  const [renumbering, setRenumbering] = useState<ChapterDto | null>(null);
  const canRenumber = (chapter: ChapterDto) =>
    !isReference && canCreateChapter && !!onChapterRenumbered && chapter.status === 'PreProduction';

  const filters = useMemo<ChapterListFilter[]>(
    () => [
      { id: 'all', label: tf('scriptList.filterAll'), tone: 'neutral', match: () => true },
      {
        id: 'in_progress',
        label: tf('scriptList.filterInProgress'),
        icon: <Clock aria-hidden='true' />,
        tone: 'amber',
        match: isScriptWriting,
      },
      {
        id: 'frozen',
        label: tf('scriptList.filterFrozen'),
        icon: <Snowflake aria-hidden='true' />,
        tone: 'neutral',
        match: isScriptFrozen,
      },
      {
        id: 'approved',
        label: tf('scriptList.filterApproved'),
        icon: <CheckCircle2 aria-hidden='true' />,
        tone: 'emerald',
        match: isApprovedOrPublished,
      },
    ],
    [tf],
  );

  const openCreate = () => {
    if (!canCreateChapter || !onCreateChapter) {
      onShowToast?.(t('create.noPermissionTitle'), t('create.onlyProducer'));
      return;
    }
    setCreateOpen(true);
  };

  const renderStatus = (chapter: ChapterDto) => {
    const status = getRowStatus(chapter);
    const label = t(STATUS_LABEL_KEYS[status]);
    if (status === 'frozen') {
      return (
        <StatusBadge
          kind='script'
          status='Frozen'
          label={
            <>
              <span>{label}</span>
              {!isReference && chapter.scriptContentHash && (
                <span
                  className='font-mono'
                  title={`SHA-256: ${chapter.scriptContentHash}`}
                  data-testid={`chapter-hash-${chapter.chapterNumber}`}
                >
                  #{chapter.scriptContentHash.slice(0, 8)}
                </span>
              )}
            </>
          }
        />
      );
    }
    return (
      <StatusBadge kind='chapter' status={String(chapter.status || 'InProduction')} label={label} />
    );
  };

  const primaryLabel = (chapter: ChapterDto) =>
    isReference || !canEditScript || chapter.isScriptFrozen || chapter.scriptStatus === 'InReview'
      ? t('viewScript')
      : t('writeScript');

  const seriesFormat = seriesDetail?.format ? formatSeriesFormat(seriesDetail.format) : undefined;

  return (
    <PageContainer
      data-testid='script-chapter-list'
      className='space-y-4 py-6 text-studio-ink font-sans'
    >
      <PageHeader
        icon={<BookOpen className='w-5 h-5' />}
        eyebrow={seriesFormat}
        title={t('pageTitleBare')}
        description={isReference ? t('referenceSubtitle') : t('editorSubtitle')}
        actions={
          canCreateChapter ? (
            <Button
              variant='primary'
              size='sm'
              data-testid='create-chapter-btn'
              leadingIcon={<Plus />}
              onClick={openCreate}
            >
              {t('create.openBtn')}
            </Button>
          ) : undefined
        }
      />

      <CompactChapterList
        testIdPrefix='script'
        chapters={chapters}
        currentChapterId={currentChapterId}
        loading={loadingChapters}
        filters={filters}
        statusRank={scriptStatusRank}
        renderStatus={renderStatus}
        onOpenChapter={onSelectChapter}
        renderNote={(chapter) =>
          !isReference && chapter.outline ? (
            <div className='truncate text-xs italic text-studio-ink-subtle' title={chapter.outline}>
              {chapter.outline}
            </div>
          ) : null
        }
        renderActions={(chapter) => (
          <>
            {canRenumber(chapter) && (
              <Button
                size='sm'
                variant='ghost'
                data-testid={`script-renumber-btn-${chapter.chapterNumber}`}
                aria-label={t('renumber.button')}
                title={t('renumber.button')}
                leadingIcon={<Hash />}
                onClick={() => setRenumbering(chapter)}
              >
                <span className='hidden @5xl:inline'>{t('renumber.button')}</span>
              </Button>
            )}
            {onReadChapter && (
              <Button
                size='sm'
                variant='ghost'
                data-testid={`script-read-btn-${chapter.chapterNumber}`}
                title={t('readDemoTooltip')}
                aria-label={t('readDemo')}
                leadingIcon={<BookOpen className='text-studio-accent-text' />}
                onClick={() => onReadChapter(chapter)}
              >
                <span className='hidden @5xl:inline'>{t('readDemo')}</span>
              </Button>
            )}
            <Button
              size='sm'
              variant='secondary'
              data-testid={`script-open-btn-${chapter.chapterNumber}`}
              trailingIcon={<ChevronRight />}
              onClick={() => onSelectChapter(chapter)}
            >
              {primaryLabel(chapter)}
            </Button>
          </>
        )}
        emptyTitle={t('emptyTitle')}
        emptyDescription={canCreateChapter ? t('emptyProducerHint') : t('emptyMemberHint')}
        emptyAction={
          canCreateChapter ? (
            <Button variant='primary' leadingIcon={<Plus />} onClick={openCreate}>
              {t('createChapter1Btn')}
            </Button>
          ) : undefined
        }
      />

      {canCreateChapter && onCreateChapter && (
        <CreateChapterModal
          isOpen={createOpen}
          onClose={() => setCreateOpen(false)}
          nextChapterNumber={
            chapters.length > 0 ? Math.max(...chapters.map((c) => c.chapterNumber || 0)) + 1 : 1
          }
          onCreateChapter={onCreateChapter}
          arcs={arcs}
          onShowToast={onShowToast}
        />
      )}
      {onChapterRenumbered && (
        <RenumberChapterModal
          chapter={renumbering}
          onClose={() => setRenumbering(null)}
          onRenumbered={onChapterRenumbered}
        />
      )}
    </PageContainer>
  );
};
