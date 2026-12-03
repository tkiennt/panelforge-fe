import React, { useState } from 'react';
import {
  Clapperboard,
  Edit2,
  PanelLeftClose,
  Plus,
  PlusCircle,
  Search,
  Trash2,
} from 'lucide-react';
import type { SceneDetailDto, SceneDto } from '@/services/scriptLine.service';
import { useTranslation } from '@/lib/i18n';
import { parseScenePanelRange } from '../../utils/sceneUtils';

interface ScriptScenesDrawerProps {
  scenes: SceneDto[];
  sceneDetails?: SceneDetailDto[];
  selectedSceneId?: string | null;
  canEdit: boolean;
  onSelect: (scene: SceneDto) => void;
  onAdd: () => void;
  onRenameSelected: () => void;
  onDelete: (scene: SceneDto) => void;
  onClose: () => void;
  /** Chỉ Producer: xoá chương đang mở */
  onDeleteChapter?: () => void;
}

/**
 * Ngăn kéo danh sách phân cảnh (Scene Outline Sidebar) chuẩn giao diện Stitch Writer Studio
 */
export const ScriptScenesDrawer: React.FC<ScriptScenesDrawerProps> = ({
  scenes,
  sceneDetails,
  selectedSceneId,
  canEdit,
  onSelect,
  onAdd,
  onRenameSelected,
  onDelete,
  onClose,
  onDeleteChapter,
}) => {
  const { t } = useTranslation('production');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const visible = scenes.filter(
    (s) => !q || `${s.sceneNumber} ${s.heading ?? ''} ${s.summary ?? ''}`.toLowerCase().includes(q),
  );

  return (
    <aside
      id='scene-outline-sidebar'
      data-testid='script-scenes-drawer'
      className='w-72 bg-[#FBF9F4] border-r border-[#E8E3DA] flex flex-col shrink-0 z-20 animate-in slide-in-from-left-2 fade-in duration-150 select-none'
    >
      <div className='p-3.5 border-b border-studio-line-soft/80 flex items-start justify-between bg-studio-paper-pure'>
        <div className='min-w-0 pr-2'>
          <div className='flex items-center gap-1.5'>
            <Clapperboard className='w-4 h-4 text-studio-accent-hover' />
            <h3 className='font-headline-sm text-[15px] font-bold text-studio-ink leading-tight'>
              {t('scriptStudio.scenes.title', 'Phân cảnh')}
            </h3>
          </div>
          <p className='text-xs text-studio-ink-subtle mt-0.5'>
            {t(
              'collaboration.writerStudio.sceneOutlineHint',
              'Ghi chú phân đoạn · Không ảnh hưởng logic',
            )}
          </p>
        </div>
        <div className='flex items-center gap-1 shrink-0'>
          {canEdit && (
            <button
              type='button'
              data-testid='add-scene-btn'
              onClick={onAdd}
              title={t('scriptStudio.scenes.add', 'Thêm cảnh mới')}
              aria-label={t('scriptStudio.scenes.add', 'Thêm cảnh mới')}
              className='p-1 text-studio-accent-hover hover:bg-studio-accent-soft rounded transition-colors cursor-pointer'
            >
              <Plus className='w-4 h-4' />
            </button>
          )}
          <button
            type='button'
            data-testid='close-scenes-drawer-btn'
            onClick={onClose}
            title={t('common.close', 'Đóng')}
            aria-label={t('common.close', 'Đóng')}
            className='p-1 text-studio-ink-subtle hover:text-studio-ink hover:bg-studio-hover rounded transition-colors cursor-pointer'
          >
            <PanelLeftClose className='w-4 h-4' />
          </button>
        </div>
      </div>

      {scenes.length > 3 && (
        <div className='px-3 pt-3 bg-studio-paper-pure/50'>
          <label className='relative block'>
            <Search className='w-3.5 h-3.5 text-studio-ink-faint absolute left-2.5 top-2.5' />
            <input
              type='text'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('scriptStudio.scenes.search', 'Tìm phân cảnh...')}
              className='w-full pl-8 pr-2 py-1.5 text-xs rounded-lg border border-studio-line-soft bg-studio-paper-pure outline-none focus:border-primary text-studio-ink placeholder:text-studio-ink-faint'
            />
          </label>
        </div>
      )}

      <div className='flex-1 overflow-y-auto p-3 space-y-3 custom-scrollbar'>
        {scenes.length === 0 ? (
          <div className='text-xs text-studio-ink-subtle text-center py-10 bg-studio-paper-pure rounded-xl border border-dashed border-studio-line-soft p-4'>
            <p>{t('scriptStudio.scenes.empty', 'Chưa có phân cảnh nào.')}</p>
            {canEdit && (
              <button
                type='button'
                onClick={onAdd}
                className='block mx-auto mt-2 font-semibold text-primary hover:underline cursor-pointer'
              >
                {t('scriptStudio.scenes.add', 'Thêm phân cảnh')}
              </button>
            )}
          </div>
        ) : (
          visible.map((s) => {
            const isSelected = s.id === selectedSceneId;
            const rangeInfo = parseScenePanelRange(s.summary);
            const pageNumbers = [
              ...new Set(
                sceneDetails
                  ?.find((scene) => scene.id === s.id)
                  ?.scriptLines.flatMap((line) =>
                    line.pageNumber && line.pageNumber > 0 ? [line.pageNumber] : [],
                  ),
              ),
            ].sort((a, b) => a - b);
            const rangeLabel =
              pageNumbers.length > 0
                ? t('writer.scriptEditor.scenePages', { pages: pageNumbers.join(', ') })
                : rangeInfo.fromPanel && rangeInfo.toPanel
                  ? rangeInfo.fromPanel === rangeInfo.toPanel
                    ? `Panel ${rangeInfo.fromPanel}`
                    : t('writer.scenesDrawer.panelRange', {
                        from: rangeInfo.fromPanel,
                        to: rangeInfo.toPanel,
                      })
                  : t('collaboration.writerStudio.unassignedPages', 'Chưa gán trang');

            return (
              <div
                key={s.id}
                onClick={() => onSelect(s)}
                className={`bg-studio-paper-pure rounded-xl p-3 shadow-xs transition-all relative overflow-hidden group cursor-pointer ${
                  isSelected
                    ? 'border border-studio-accent-hover/40'
                    : 'border border-studio-line-soft/80 hover:border-studio-accent-hover/40'
                }`}
              >
                {isSelected && (
                  <div className='absolute top-0 left-0 w-1 h-full bg-studio-accent-hover' />
                )}
                <div className={`${isSelected ? 'pl-1.5' : ''} space-y-2`}>
                  <div className='flex items-center justify-between gap-1'>
                    <div className='flex items-center gap-1.5 min-w-0'>
                      <span className='px-1.5 py-0.5 rounded text-xs font-bold bg-studio-accent-hover/10 text-[#EA580C] border border-studio-accent-hover/20 shrink-0 font-mono'>
                        {t('collaboration.writerStudio.sceneNumber', { n: s.sceneNumber })}
                      </span>
                      <h4
                        className={`text-xs font-bold truncate transition-colors uppercase ${
                          isSelected
                            ? 'text-studio-accent-hover'
                            : 'text-studio-ink group-hover:text-studio-accent-hover'
                        }`}
                      >
                        {s.heading ||
                          t('collaboration.writerStudio.untitledScene', 'PHÂN ĐOẠN KHÔNG TÊN')}
                      </h4>
                    </div>

                    {canEdit && (
                      <div className='flex items-center gap-0.5 opacity-80 group-hover:opacity-100 transition-opacity shrink-0'>
                        <button
                          type='button'
                          data-testid='edit-scene-heading-btn'
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelect(s);
                            onRenameSelected();
                          }}
                          title={t('scriptStudio.scenes.rename', 'Sửa tên cảnh')}
                          className='p-1 text-studio-ink-faint hover:text-primary hover:bg-studio-accent-soft rounded transition-colors cursor-pointer'
                        >
                          <Edit2 className='w-3.5 h-3.5' />
                        </button>
                        <button
                          type='button'
                          data-testid={`delete-scene-${s.sceneNumber}-btn`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete(s);
                          }}
                          title={t('scriptStudio.scenes.delete', 'Xoá cảnh')}
                          className='p-1 text-studio-ink-faint hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer'
                        >
                          <Trash2 className='w-3.5 h-3.5' />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className='flex flex-wrap items-center gap-2 text-xs text-studio-ink-subtle'>
                    <span className='font-mono font-medium text-studio-ink'>{rangeLabel}</span>
                    <span>•</span>
                    <span className='font-mono text-studio-ink-subtle'>
                      {t('scriptStudio.scenes.lines', { count: s.scriptLinesCount })}
                    </span>
                  </div>

                  {rangeInfo.cleanSummary && (
                    <p className='text-xs text-studio-ink-muted leading-relaxed line-clamp-2 bg-studio-paper-warm p-2 rounded-lg border border-studio-line-soft/80'>
                      {rangeInfo.cleanSummary}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}

        {canEdit && (
          <button
            type='button'
            data-testid='add-scene-dashed-btn'
            onClick={onAdd}
            className='w-full py-2.5 px-3 rounded-xl border border-dashed border-studio-line hover:border-primary text-studio-ink-subtle hover:text-primary text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors bg-studio-paper-pure/60 shadow-xs cursor-pointer'
          >
            <PlusCircle className='w-4 h-4' />
            <span>{t('collaboration.writerStudio.addScene', '+ Thêm phân cảnh')}</span>
          </button>
        )}
      </div>

      {onDeleteChapter && (
        <div className='p-3 border-t border-studio-line-soft/80 bg-studio-paper-pure'>
          <button
            type='button'
            data-testid='delete-current-chapter-btn'
            onClick={onDeleteChapter}
            className='w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 border border-rose-200/60 transition-colors cursor-pointer'
          >
            <Trash2 className='w-3.5 h-3.5' />
            <span>{t('scriptStudio.scenes.deleteChapter', 'Xoá chương này')}</span>
          </button>
        </div>
      )}
    </aside>
  );
};
