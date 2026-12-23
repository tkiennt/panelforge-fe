// src/roles/writer/views/ScriptChapterSelectionView.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { storyService } from '@/services/story.service';
import { useCreateChapterInArcs } from '@/shared/features/script-list/useCreateChapterInArcs';
import { chapterService, ChapterDto, CreateChapterRequest } from '@/services/chapter.service';
import { seriesService, SeriesDetailDto } from '@/services/series.service';
import { ScriptChapterList } from '@/shared/features/script-list';
import { normalizeWorkspaceRole } from '@/types/auth';
import { useTranslation } from '@/lib/i18n';
import { buildRoleChapterReaderUrl, buildScriptEditorUrl } from '@/app/routePaths';

interface ScriptChapterSelectionViewProps {
  onShowToast?: (title: string, desc: string) => void;
  workspaceRole?: string | null;
}

export const ScriptChapterSelectionView: React.FC<ScriptChapterSelectionViewProps> = ({
  onShowToast,
  workspaceRole,
}) => {
  const { t } = useTranslation('writer');
  const { workspaceId, seriesId } = useParams<{ workspaceId?: string; seriesId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const chapterIdParam = searchParams.get('chapterId');

  const [seriesDetail, setSeriesDetail] = useState<SeriesDetailDto | null>(null);
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [loading, setLoading] = useState(true);

  // RBAC: Only Producer can create new chapters
  const normRole = workspaceRole ? normalizeWorkspaceRole(workspaceRole) : null;
  const effectiveRole =
    normRole ||
    (typeof window !== 'undefined'
      ? normalizeWorkspaceRole(localStorage.getItem('workspaceRole'))
      : null);
  const isProducer = effectiveRole === 'PRODUCER';
  // X1 (spec V3 §5.1): Writer của Series cũng tạo chương; BE vẫn chặn người ngoài ê-kíp
  const canCreateChapter = isProducer || effectiveRole === 'WRITER';

  const createChapterInArcs = useCreateChapterInArcs();
  const { data: storyOutline } = useQuery({
    queryKey: ['story-outline', seriesId],
    queryFn: () => storyService.outline(seriesId!),
    enabled: Boolean(seriesId) && canCreateChapter,
  });

  const notify = useCallback(
    (title: string, desc: string) => {
      if (onShowToast) {
        onShowToast(title, desc);
      }
    },
    [onShowToast],
  );

  const loadData = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    try {
      const [seriesRes, chaptersRes] = await Promise.all([
        seriesService.getSeriesById(seriesId).catch(() => null),
        chapterService.getChaptersBySeries(seriesId, 1, 100).catch(() => ({ items: [], total: 0 })),
      ]);

      if (seriesRes) {
        setSeriesDetail(seriesRes);
      }
      setChapters(chaptersRes.items || []);
    } catch (err: any) {
      notify(
        t('chapterSelectionView.loadErrorTitle'),
        err.message || t('chapterSelectionView.loadErrorDesc'),
      );
    } finally {
      setLoading(false);
    }
  }, [seriesId, notify, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectChapter = (chapter: ChapterDto) => {
    if (!workspaceId || !seriesId) return;
    // Chuyển sang Focus Workspace (ẩn Sidebar chính của app, mở bàn làm việc toàn màn hình)
    navigate(buildScriptEditorUrl(workspaceId, seriesId, { chapterId: chapter.id }));
  };

  const handleReadChapter = (chapter: ChapterDto) => {
    if (!workspaceId || !seriesId) return;
    navigate(buildRoleChapterReaderUrl('writer', workspaceId, seriesId, chapter.id));
  };

  const handleCreateChapter = async (data: CreateChapterRequest, arcIds?: string[]) => {
    if (!seriesId) return;
    await createChapterInArcs(seriesId, data, arcIds);
    await loadData();
  };

  if (chapterIdParam) {
    // Mọi vai trò đều mở về 1 màn kịch bản duy nhất (ScriptEditorView)
    return (
      <Navigate
        to={buildScriptEditorUrl(workspaceId ?? '', seriesId ?? '', {
          chapterId: chapterIdParam,
        })}
        replace
      />
    );
  }

  return (
    <ScriptChapterList
      chapters={chapters}
      currentChapterId={searchParams.get('chapter')}
      seriesDetail={seriesDetail}
      canCreateChapter={canCreateChapter}
      loadingChapters={loading}
      onSelectChapter={handleSelectChapter}
      arcs={storyOutline?.arcs}
      onCreateChapter={canCreateChapter ? handleCreateChapter : undefined}
      onChapterRenumbered={(updated) =>
        setChapters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      }
      onShowToast={notify}
      presentationMode={
        effectiveRole === 'ARTIST' || effectiveRole === 'LETTERER' ? 'reference' : 'editor'
      }
      canEditScript={effectiveRole === 'WRITER'}
      onReadChapter={handleReadChapter}
    />
  );
};

export default ScriptChapterSelectionView;
