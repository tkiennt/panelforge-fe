import { useState, useEffect, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { ChapterCastDto, chapterCastService } from '@/services/chapterCast.service';
import {
  chapterService,
  ChapterDto,
  CreateChapterRequest,
  ScriptStatus,
} from '@/services/chapter.service';
import { SeriesDetailDto } from '@/services/series.service';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { normalizeWorkspaceRole } from '@/types/auth';
import { useScriptDrawers } from '../../components/script/useScriptDrawers';
import { useTranslation } from '@/lib/i18n';
import { useConfirm } from '@/shared/context/ConfirmContext';
import type { ScriptPages } from './useScriptPages';

export interface ScriptEditorViewProps {
  onShowToast?: (
    title: string,
    desc: string,
    options?: { tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral' },
  ) => void;
  workspaceRole?: string | null;
  currentUserId?: string | null;
}

export function useChapterScriptInfo(props: ScriptEditorViewProps, pages: ScriptPages) {
  const { onShowToast, workspaceRole, currentUserId } = props;
  const { setChapterScriptLines } = pages;

  const { t, lang } = useTranslation('production');
  const { t: tReview } = useTranslation('review');
  const { t: tf } = useTranslation('features');
  const confirm = useConfirm();
  const { workspaceId, seriesId } = useParams<{ workspaceId?: string; seriesId?: string }>();
  const navigate = useNavigate();

  const [searchParams, setSearchParams] = useSearchParams();
  const from = searchParams.get('from');
  const returnTab = from === 'grid' || from === 'script' ? from : 'work';
  const chapterIdFromUrl = searchParams.get('chapterId');
  const tabFromUrl = searchParams.get('tab');

  // Phân quyền Zero-Trust RBAC:
  // - Producer: Có toàn quyền quản lý chương (khởi tạo chương, xoá chương, đóng băng/mở lại) và duyệt kịch bản.
  // - Editor: Duyệt kịch bản, góp ý inline, xem diff và chạy AI Review.
  // - Writer: Soạn thảo kịch bản, chỉnh sửa outline/story arc, tạo chương và xoá chương trống do mình tạo (X1).
  const normRole = workspaceRole ? normalizeWorkspaceRole(workspaceRole) : null;
  const effectiveRole =
    normRole ||
    (typeof window !== 'undefined'
      ? normalizeWorkspaceRole(localStorage.getItem('workspaceRole'))
      : null);
  const isProducer = effectiveRole === 'PRODUCER';
  const isEditorRole = effectiveRole === 'EDITOR';
  const isReviewRole = isEditorRole || isProducer;
  const isArtistReference = effectiveRole === 'ARTIST';
  const canCreateChapter = isProducer || effectiveRole === 'WRITER';

  // Xác định ID người dùng hiện tại (từ prop, localStorage hoặc JWT)
  const [selfUserId, setSelfUserId] = useState<string | null>(() => {
    if (currentUserId) return currentUserId;
    try {
      const savedUser = localStorage.getItem('user');
      if (savedUser) {
        const u = JSON.parse(savedUser);
        if (u?.id) return u.id;
        if (u?.userId) return u.userId;
      }
    } catch {
      // ignore
    }
    return null;
  });

  useEffect(() => {
    if (currentUserId) setSelfUserId(currentUserId);
  }, [currentUserId]);

  const effectiveUserId = currentUserId || selfUserId;

  // Dữ liệu kịch bản
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [currentChapter, setCurrentChapter] = useState<ChapterDto | null>(null);
  // D12: Draft ↔ InReview → Frozen. Lưu = commit, Gửi duyệt = push: Editor đọc bản đã gửi,
  // nên khi InReview Writer vẫn sửa và lưu tiếp; chỉ Frozen (và chương đã duyệt/xuất bản) khoá sửa.
  const scriptStatus: ScriptStatus =
    currentChapter?.scriptStatus ?? (currentChapter?.isScriptFrozen ? 'Frozen' : 'Draft');
  const isScriptFrozen = scriptStatus === 'Frozen';
  const isScriptInReview = scriptStatus === 'InReview';
  const isChapterContentLocked =
    currentChapter?.status === 'ChapterApproved' ||
    currentChapter?.status === 'HandedOffAndPublished';
  const isChapterLocked = isScriptFrozen || isChapterContentLocked;

  // SCR-11 & BIB-16: canEditScript must not fail open when role is unknown; only Writer edits.
  const canEditScript = effectiveRole === 'WRITER';

  // BIB-16: Thực thể chương (Chapter Cast) & Giai đoạn Panel
  const [chapterCast, setChapterCast] = useState<ChapterCastDto | null>(null);
  const [loadingCast, setLoadingCast] = useState(false);

  // Trạng thái tải & lỗi
  const [loadingChapters, setLoadingChapters] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);

  // Trạng thái xoá Chương (Lucian #269 Modals)
  const [chapterToDelete, setChapterToDelete] = useState<ChapterDto | null>(null);
  const [isDeletingChapter, setIsDeletingChapter] = useState(false);

  // Series Detail
  const [seriesDetail, setSeriesDetail] = useState<SeriesDetailDto | null>(null);

  const { activeRightDrawer, setActiveRightDrawer, columnTab, toggleRightDrawer } =
    useScriptDrawers();
  const [importRequestKey, setImportRequestKey] = useState(0);

  // BIB-16: Nạp danh sách thực thể chương (Chapter Cast)
  const loadChapterCast = useCallback(
    async (chapId?: string) => {
      const id = chapId || currentChapter?.id;
      if (!id) return;
      setLoadingCast(true);
      try {
        const cast = await chapterCastService.getChapterCast(id);
        setChapterCast(cast);
      } catch (err) {
        console.warn('Lỗi nạp thực thể chương (cast):', err);
      } finally {
        setLoadingCast(false);
      }
    },
    [currentChapter?.id],
  );

  const notify = useCallback(
    (
      title: string,
      desc: string,
      options?: { tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral' },
    ) => {
      if (onShowToast) {
        if (options) onShowToast(title, desc, options);
        else onShowToast(title, desc);
      }
    },
    [onShowToast],
  );

  // 2. Nạp chi tiết Chapter (cập nhật versionVector)
  const refreshChapterDetail = useCallback(async (chapId: string) => {
    try {
      const detail = await chapterService.getChapterById(chapId);
      setCurrentChapter((prev) => (prev ? { ...prev, ...detail } : detail));
    } catch (err) {
      console.error('Lỗi refresh chi tiết chương:', err);
    }
  }, []);

  /**
   * BE trả khoá kịch bản (Gate 1) cùng mã 409 với xung đột phiên bản; message chính là lý do khoá.
   * Tải lại chương để phân biệt: đã khoá thì màn chuyển sang chỉ đọc và hiện lý do, không mời tải lại phiên bản.
   */

  // Xử lý Xoá Chương (Delete Chapter - Lucian #269 TypeToConfirmModal)
  const handleConfirmDeleteChapter = async () => {
    if (!chapterToDelete) return;
    setIsDeletingChapter(true);
    try {
      await chapterService.deleteChapter(chapterToDelete.id);
      notify(
        t('writer.scriptEditor.chapterDeletedTitle'),
        t('writer.scriptEditor.chapterDeletedDesc', { number: chapterToDelete.chapterNumber }),
      );
      setChapterToDelete(null);
      if (seriesId) {
        const chapRes = await chapterService.getChaptersBySeries(seriesId, 1, 50);
        const remainingChapters = Array.isArray(chapRes) ? chapRes : chapRes?.items || [];
        setChapters(remainingChapters);
        if (remainingChapters.length > 0) {
          handleSelectChapter(remainingChapters[0].id);
        } else {
          setCurrentChapter(null);
          setChapterScriptLines([]);
        }
      }
    } catch (err: any) {
      notify(
        t('writer.scriptEditor.chapterDeleteErrorTitle'),
        err.message || t('writer.scriptEditor.systemErrorFallback'),
      );
    } finally {
      setIsDeletingChapter(false);
    }
  };

  // Chọn Chapter từ dropdown hoặc danh sách chọn chương
  const handleSelectChapter = async (chapId: string) => {
    if (chapId === '__all__' || !chapId) {
      handleBackToChapterSelection();
      return;
    }

    const matched = chapters.find((c) => c.id.toLowerCase() === chapId.toLowerCase());
    if (matched) {
      setCurrentChapter(matched);
      setSearchParams((prev) => {
        const p = new URLSearchParams(prev);
        p.set('chapterId', chapId);
        return p;
      });
    }
  };

  // Quay lại màn hình chọn chương
  const handleBackToChapterSelection = () => {
    setCurrentChapter(null);
    setChapterScriptLines([]);
    if (workspaceId && seriesId) {
      navigate(`/workspaces/${workspaceId}/series/${seriesId}/script`);
      return;
    }
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.delete('chapterId');
      return p;
    });
  };

  // Producer hoặc Writer của Series tạo chương mới (X1)
  const handleCreateNewChapter = async (data: CreateChapterRequest) => {
    if (!seriesId) return;
    if (!canCreateChapter) {
      notify(
        t('writer.scriptEditor.permissionDeniedTitle'),
        t('writer.scriptEditor.onlyProducerCanCreateChapter'),
      );
      return;
    }
    const created = await chapterService.createChapter(seriesId, data);
    setChapters((prev) => [...prev, created]);
    setCurrentChapter(created);
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set('chapterId', created.id);
      return p;
    });
  };

  const handleStartProduction = useCallback(() => {
    if (!workspaceId || !seriesId || !currentChapter?.id) return;
    navigate(
      buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId: currentChapter.id,
        tab: 'pre',
      }),
    );
  }, [currentChapter?.id, navigate, seriesId, workspaceId]);

  const isWriterRole = normRole === 'WRITER' || effectiveRole === 'WRITER';

  const isStartBlocked = !isScriptFrozen && chapterCast?.gate?.canStart === false;

  return {
    t,
    lang,
    tReview,
    tf,
    confirm,
    workspaceId,
    seriesId,
    navigate,
    returnTab,
    chapterIdFromUrl,
    tabFromUrl,
    normRole,
    effectiveRole,
    isProducer,
    isReviewRole,
    isArtistReference,
    canCreateChapter,
    selfUserId,
    effectiveUserId,
    chapters,
    setChapters,
    currentChapter,
    setCurrentChapter,
    scriptStatus,
    isScriptFrozen,
    isScriptInReview,
    isChapterContentLocked,
    isChapterLocked,
    setActiveRightDrawer,
    canEditScript,
    chapterCast,
    setChapterCast,
    loadingChapters,
    setLoadingChapters,
    setLoadError,
    chapterToDelete,
    setChapterToDelete,
    isDeletingChapter,
    seriesDetail,
    setSeriesDetail,
    activeRightDrawer,
    columnTab,
    toggleRightDrawer,
    loadChapterCast,
    notify,
    refreshChapterDetail,
    handleConfirmDeleteChapter,
    handleSelectChapter,
    handleCreateNewChapter,
    handleStartProduction,
    isWriterRole,
    isStartBlocked,
  };
}

export type ChapterScriptInfo = ReturnType<typeof useChapterScriptInfo>;
export type SelectedChapterScriptInfo = ChapterScriptInfo & { currentChapter: ChapterDto };
