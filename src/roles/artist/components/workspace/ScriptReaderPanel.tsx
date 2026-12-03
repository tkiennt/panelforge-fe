import React from 'react';
import { BookOpen, Sparkles, Layers } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { ScriptLineItem } from './workspace.types';
import { Spinner } from '@/shared/ui';

interface ScriptReaderPanelProps {
  pageNumber: number;
  sceneTitle?: string;
  sceneSlugline?: string;
  lines: ScriptLineItem[];
  selectedPanelId?: string | null;
  onSelectPanel?: (panelId: string) => void;
  onAutoSync?: () => void;
  isSyncing?: boolean;
}

export const ScriptReaderPanel: React.FC<ScriptReaderPanelProps> = ({
  pageNumber,
  sceneTitle,
  sceneSlugline,
  lines,
  selectedPanelId,
  onSelectPanel,
  onAutoSync,
  isSyncing = false,
}) => {
  const { t } = useTranslation('artist');
  const resolvedSceneTitle = sceneTitle ?? t('scriptReaderPanel.defaultSceneTitle');
  const resolvedSceneSlugline = sceneSlugline ?? t('scriptReaderPanel.defaultSceneSlugline');
  return (
    <aside
      data-testid='writer-script-reader-panel'
      className='w-[340px] shrink-0 bg-studio-paper-warm border-r border-studio-line-soft flex flex-col h-full overflow-hidden select-none'
    >
      {/* 1. Header Trang & Phân cảnh */}
      <div className='p-4 border-b border-studio-line-soft/80 bg-[#F5F2EB]/50 shrink-0 space-y-1.5'>
        <div className='flex items-center justify-between'>
          <div className='flex items-center gap-2'>
            <BookOpen className='w-4 h-4 text-orange-600' />
            <h2 className='text-xs font-bold uppercase tracking-wider text-studio-ink'>
              {t('scriptReaderPanel.pageScriptTitle', { pageNumber })}
            </h2>
          </div>
          <span className='text-xs font-mono px-1.5 py-0.5 rounded bg-studio-track/70 text-studio-ink-muted font-semibold'>
            {t('scriptReaderPanel.linesCount', { count: lines.length })}
          </span>
        </div>

        {/* Scene Heading & Slugline */}
        <div className='pt-1'>
          <div className='font-serif font-bold text-studio-ink text-sm tracking-tight truncate'>
            {resolvedSceneTitle}
          </div>
          <div className='text-xs font-mono text-studio-ink-subtle uppercase tracking-wide truncate mt-0.5'>
            {resolvedSceneSlugline}
          </div>
        </div>
      </div>

      {/* 2. Script Manuscript Body (Văn bản kịch bản liền mạch chuẩn Writer's Studio) */}
      <div className='flex-1 overflow-y-auto custom-scrollbar p-3.5 space-y-2.5'>
        {lines.length === 0 ? (
          <div className='h-full flex flex-col items-center justify-center text-center p-6 text-studio-ink-faint'>
            <BookOpen className='w-8 h-8 stroke-[1.5] text-studio-ink-faint mb-2' />
            <p className='text-xs font-serif italic'>{t('scriptReaderPanel.emptyScript')}</p>
          </div>
        ) : (
          lines.map((line) => {
            const isLinkedToSelectedPanel = Boolean(
              selectedPanelId && line.panelId === selectedPanelId,
            );

            return (
              <div
                key={line.id}
                onClick={() => line.panelId && onSelectPanel?.(line.panelId)}
                data-testid={`script-block-${line.id}`}
                className={`p-3 rounded-lg text-left transition-all duration-150 cursor-pointer relative group ${
                  isLinkedToSelectedPanel
                    ? 'border-l-4 border-orange-500 bg-studio-accent-soft/70 shadow-xs'
                    : 'border-l-4 border-transparent bg-studio-paper-pure/70 hover:bg-studio-paper-pure hover:shadow-2xs border border-studio-line-soft/60'
                }`}
              >
                {/* Panel Association Badge ở góc phải */}
                <div className='absolute right-2.5 top-2.5 flex items-center gap-1'>
                  {line.panelId ? (
                    <span
                      title={t('scriptReaderPanel.linkedToPanelTitle', {
                        panelNumber: line.panelId.replace('panel-', ''),
                      })}
                      className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded transition-colors ${
                        isLinkedToSelectedPanel
                          ? 'bg-orange-500 text-white shadow-2xs'
                          : 'bg-studio-hover text-studio-ink-muted group-hover:bg-studio-track'
                      }`}
                    >
                      {t('scriptReaderPanel.panelBadge', {
                        panelNumber: line.panelId.replace('panel-', ''),
                      })}
                    </span>
                  ) : (
                    <span
                      title={t('scriptReaderPanel.unassignedPanelTitle')}
                      className='text-xs font-mono text-studio-ink-faint'
                    >
                      —
                    </span>
                  )}
                </div>

                {/* Line Order Pill */}
                <div className='flex items-center gap-1.5 mb-1.5'>
                  <span className='text-xs font-mono font-semibold text-studio-ink-faint'>
                    #{line.lineOrder}
                  </span>
                  {line.cameraAngle && (
                    <span className='text-xs font-mono px-1 py-0.2 rounded bg-studio-hover text-studio-ink-muted uppercase'>
                      {line.cameraAngle}
                    </span>
                  )}
                </div>

                {/* 1. Action / Stage Direction Block */}
                {line.stageDirection && (
                  <p className='text-xs text-studio-ink-muted font-serif italic leading-relaxed pr-14'>
                    {line.stageDirection}
                  </p>
                )}

                {/* 2. Dialogue Block */}
                {line.dialogueText && (
                  <div className='mt-2 space-y-1 pr-4'>
                    {line.characterName && (
                      <div className='flex items-center gap-1.5'>
                        <span
                          className='w-2 h-2 rounded-full shrink-0'
                          style={{ backgroundColor: line.characterColor || '#F97316' }}
                        />
                        <span className='text-xs font-bold text-studio-ink tracking-wide'>
                          {line.characterName}
                        </span>
                        {line.characterVariant && (
                          <span className='rounded-full border border-violet-200 bg-violet-50 px-1.5 text-xs font-semibold text-violet-800'>
                            {line.characterVariant}
                          </span>
                        )}
                      </div>
                    )}
                    <p className='text-xs text-studio-ink font-sans leading-relaxed pl-3 border-l-2 border-studio-line/80'>
                      "{line.dialogueText}"
                    </p>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 3. Bottom Interactive Sync Action */}
      <div className='p-3 border-t border-studio-line-soft bg-[#F5F2EB]/80 shrink-0'>
        <button
          type='button'
          data-testid='auto-sync-script-dialogue-btn'
          onClick={onAutoSync}
          disabled={isSyncing || lines.length === 0}
          className='w-full py-2 px-3 bg-studio-paper-pure hover:bg-studio-accent-soft/60 active:bg-orange-100/80 border border-studio-line hover:border-orange-400 text-studio-ink hover:text-orange-700 font-semibold text-xs rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed'
        >
          {isSyncing ? (
            <>
              <Spinner size='sm' tone='brand' />
              <span>{t('scriptReaderPanel.syncing')}</span>
            </>
          ) : (
            <>
              <Sparkles className='w-3.5 h-3.5 text-orange-600' />
              <span>{t('scriptReaderPanel.autoSync')}</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
};
