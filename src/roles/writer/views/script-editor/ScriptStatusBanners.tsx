import { Link } from 'react-router-dom';
import { Lock, AlertTriangle } from 'lucide-react';
import { Alert } from '@/shared/ui';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptDraft } from './useScriptDraft';

interface ScriptStatusBannersProps {
  chapter: SelectedChapterScriptInfo;
  draft: ScriptDraft;
}

export function ScriptStatusBanners({ chapter, draft }: ScriptStatusBannersProps) {
  const {
    t,
    workspaceId,
    seriesId,
    isArtistReference,
    currentChapter,
    isScriptFrozen,
    chapterCast,
    isStartBlocked,
  } = chapter;
  const { protectedPageNumbers } = draft;

  return (
    <>
      {isArtistReference && (
        <Alert
          tone='neutral'
          announce
          data-testid='artist-script-reference-banner'
          className='shrink-0 rounded-none border-x-0 border-t-0'
        >
          <span className='font-semibold'>{t('writer.scriptEditor.referenceReadOnlyBanner')}</span>
        </Alert>
      )}

      {/* Kịch bản đã chốt (Gate 1): giải thích vì sao editor chỉ đọc */}
      {isScriptFrozen && !isArtistReference && (
        <Alert
          tone='neutral'
          announce
          data-testid='script-frozen-banner'
          icon={<Lock className='size-4' aria-hidden='true' />}
          className='shrink-0 rounded-none border-x-0 border-t-0'
        >
          <span className='font-bold'>{t('writer.statusDrawer.frozenBadge')}</span>
          <span className='ml-2'>{t('writer.statusDrawer.frozenHandoffDesc')}</span>{' '}
          <span className='text-studio-ink-muted'>
            {t('writer.statusDrawer.frozenReadOnlyDesc')}
          </span>
        </Alert>
      )}

      {/* Bảo vệ trang đang sản xuất: hiển thị các trang đã có công đoạn đang vẽ để Writer không xóa nhầm */}
      {currentChapter?.status === 'InProduction' &&
        !isScriptFrozen &&
        protectedPageNumbers.length > 0 && (
          <div
            data-testid='production-protected-pages-bar'
            title={t('scriptStudio.protectedPagesTitle')}
            className='shrink-0 border-b border-amber-200 bg-amber-50/70 px-4 py-1.5 text-xs text-amber-900 flex items-center gap-2'
          >
            <Lock className='w-3.5 h-3.5 text-amber-600 shrink-0' aria-hidden='true' />
            <span>
              {t('writer.scriptEditor.protectedPagesPrefix')}{' '}
              <strong>
                {protectedPageNumbers
                  .map((n) => t('writer.scriptEditor.pageNumber', { page: n }))
                  .join(', ')}
              </strong>
            </span>
          </div>
        )}

      {/* Gate 1 bị chặn: còn biến thể Bible chưa khoá Canon (F#24) */}
      {isStartBlocked && (chapterCast?.gate?.blockers?.length ?? 0) > 0 && (
        <Alert
          tone='danger'
          announce
          data-testid='start-blocked-banner'
          icon={<AlertTriangle className='size-4' aria-hidden='true' />}
          className='shrink-0 rounded-none border-x-0 border-t-0'
          action={
            workspaceId && seriesId ? (
              <Link
                to={`/workspaces/${workspaceId}/series/${seriesId}/bible`}
                className='font-semibold text-rose-700 hover:text-rose-900 underline'
              >
                {t('writer.statusDrawer.openBibleForCanon')}
              </Link>
            ) : undefined
          }
        >
          <strong>{t('writer.statusDrawer.gate1WriterBannerTitle')}</strong>{' '}
          {t('writer.statusDrawer.startBlockedCount', {
            count: chapterCast?.gate?.blockers?.length ?? 0,
          })}
        </Alert>
      )}
    </>
  );
}
