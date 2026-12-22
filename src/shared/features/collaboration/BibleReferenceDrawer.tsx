import React, { useState, useEffect } from 'react';
import {
  X,
  BookOpen,
  Lock,
  Layers,
  Sparkles,
  ChevronRight,
  ExternalLink,
  ShieldCheck,
  Tag,
  AlertCircle,
  Eye,
  Filter,
} from 'lucide-react';
import { bibleService, BibleEntryDto } from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { ImageViewerLightbox } from '@/shared/components/image-viewer/ImageViewerLightbox';
import { Badge, Drawer, Spinner } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';

export interface BibleReferenceDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  seriesId?: string;
  chapterId?: string;
  chapterNumber?: number;
  panelId?: string | null;
  panelNumber?: number | null;
  availablePanels?: { id: string; panelNumber?: number; readingOrder?: number }[];
  onSelectPanel?: (panelId: string) => void;
}

export const BibleReferenceDrawer: React.FC<BibleReferenceDrawerProps> = ({
  isOpen,
  onClose,
  seriesId,
  chapterId,
  chapterNumber = 1,
  panelId,
  panelNumber,
  availablePanels = [],
  onSelectPanel,
}) => {
  const { t } = useTranslation('collaboration');
  const [activeMode, setActiveMode] = useState<'panel' | 'chapter'>('panel');
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(panelId || null);

  const [panelEntries, setPanelEntries] = useState<BibleEntryDto[]>([]);
  const [chapterEntries, setChapterEntries] = useState<BibleEntryDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedImageModal, setSelectedImageModal] = useState<{
    url: string;
    name: string;
  } | null>(null);

  // Sync prop panelId
  useEffect(() => {
    if (panelId) {
      setSelectedPanelId(panelId);
    } else if (availablePanels.length > 0 && !selectedPanelId) {
      setSelectedPanelId(availablePanels[0].id);
    }
  }, [panelId, availablePanels, selectedPanelId]);

  // Load panel bible entries (endpoint 3: GET /api/panels/{panelId}/bible)
  useEffect(() => {
    if (!isOpen || activeMode !== 'panel' || !selectedPanelId) {
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    bibleService
      .getPanelBible(selectedPanelId)
      .then((entries) => {
        if (isMounted) {
          setPanelEntries(entries || []);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || t('bibleDrawer.loadPanelError'));
          setPanelEntries([]);
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, activeMode, selectedPanelId, t]);

  // Load the Series Bible. Chapter-specific revision choices are resolved by chapter bindings elsewhere.
  useEffect(() => {
    if (!isOpen || activeMode !== 'chapter' || !seriesId) {
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    bibleService
      .getSeriesBible(seriesId)
      .then((bible) => {
        if (isMounted) {
          setChapterEntries(bible.entries || []);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || t('bibleDrawer.loadChapterError'));
          setChapterEntries([]);
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, activeMode, seriesId, t]);

  if (!isOpen) return null;

  const currentEntries = activeMode === 'panel' ? panelEntries : chapterEntries;
  const activePanelObj = availablePanels.find((p) => p.id === selectedPanelId);
  const displayPanelNumber = panelNumber ?? activePanelObj?.panelNumber ?? null;

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('bibleDrawer.close')}
      title={t('bibleDrawer.title')}
      size='lg'
      data-testid='bible-reference-drawer'
    >
      {/* Drawer Container */}
      <div className='h-full'>
        <div className='flex h-full w-full flex-col bg-studio-paper-pure text-xs text-studio-ink'>
          {/* Header */}
          <div className='p-4 border-b border-studio-line-soft bg-studio-hover flex items-center justify-between'>
            <div className='flex items-center gap-2.5 min-w-0'>
              <div className='w-9 h-9 rounded-xl bg-studio-accent-soft border border-studio-accent-border flex items-center justify-center text-studio-accent shrink-0 shadow-2xs'>
                <BookOpen className='w-4 h-4' />
              </div>
              <div className='min-w-0'>
                <div className='flex items-center gap-1.5'>
                  <span className='px-2 py-0.5 rounded bg-[#0c0a09] text-white font-mono text-xs font-bold'>
                    BIBLE REFERENCE
                  </span>
                  <span className='text-xs text-studio-ink-subtle font-mono'>
                    {t('bibleDrawer.chapter', { number: chapterNumber })}
                    {displayPanelNumber
                      ? t('bibleDrawer.panelSuffix', { number: displayPanelNumber })
                      : ''}
                  </span>
                </div>
                <h3
                  id='bible-reference-drawer-title'
                  className='text-sm font-bold text-studio-ink truncate font-serif mt-0.5 tracking-tight'
                >
                  {t('bibleDrawer.title')}
                </h3>
              </div>
            </div>

            <button
              type='button'
              onClick={onClose}
              className='w-8 h-8 rounded-lg hover:bg-studio-track/60 border border-transparent hover:border-studio-line-soft flex items-center justify-center text-studio-ink-subtle hover:text-studio-ink transition-colors cursor-pointer'
              data-testid='close-bible-drawer-btn'
              aria-label={t('bibleDrawer.closeAria')}
            >
              <X className='w-4 h-4' />
            </button>
          </div>

          {/* Mode Switcher & Panel selector */}
          <div className='p-3 bg-studio-paper-pure border-b border-studio-line-soft space-y-2.5'>
            <div className='flex items-center gap-1.5 bg-[#F4F2EB] p-1 rounded-xl'>
              <button
                type='button'
                onClick={() => setActiveMode('panel')}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeMode === 'panel'
                    ? 'bg-studio-paper-pure text-studio-ink shadow-xs'
                    : 'text-studio-ink-muted hover:text-studio-ink'
                }`}
                data-testid='tab-panel-bible'
              >
                <Layers className='w-3.5 h-3.5 text-studio-accent' />
                <span>{t('bibleDrawer.tabPanel', { count: panelEntries.length })}</span>
              </button>
              <button
                type='button'
                onClick={() => setActiveMode('chapter')}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeMode === 'chapter'
                    ? 'bg-studio-paper-pure text-studio-ink shadow-xs'
                    : 'text-studio-ink-muted hover:text-studio-ink'
                }`}
                data-testid='tab-chapter-bible'
              >
                <Lock className='w-3.5 h-3.5 text-studio-warning' />
                <span>{t('bibleDrawer.tabChapter')}</span>
              </button>
            </div>

            {/* Panel Selector (only in panel mode when panels exist) */}
            {activeMode === 'panel' && availablePanels.length > 1 && (
              <div className='flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar'>
                <span className='text-xs font-mono text-studio-ink-subtle whitespace-nowrap font-medium'>
                  {t('bibleDrawer.selectPanel')}
                </span>
                {availablePanels.map((p, idx) => {
                  const pNum = p.panelNumber ?? idx + 1;
                  const isSelected = p.id === selectedPanelId;
                  return (
                    <button
                      key={p.id}
                      type='button'
                      onClick={() => {
                        setSelectedPanelId(p.id);
                        onSelectPanel?.(p.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg font-mono text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#0c0a09] text-white shadow-xs ring-2 ring-studio-accent/30'
                          : 'bg-studio-hover text-studio-ink-muted hover:bg-[#F0ECE1] border border-studio-line-soft'
                      }`}
                      data-testid={`select-panel-${p.id}`}
                    >
                      {t('bibleDrawer.panelChip', { number: pNum })}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Drawer Body / Cards List */}
          <div className='flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar bg-studio-hover'>
            {loading ? (
              <div
                className='py-16 text-center text-studio-ink-subtle space-y-2'
                data-testid='bible-drawer-loading'
              >
                <Spinner size='lg' tone='brand' className='mx-auto flex w-fit' />
                <p className='text-xs font-medium'>{t('bibleDrawer.loading')}</p>
              </div>
            ) : error ? (
              <div className='p-4 bg-studio-danger-soft border border-studio-danger/40 rounded-xl text-studio-danger text-xs flex items-start gap-2.5'>
                <AlertCircle className='w-4 h-4 text-studio-danger shrink-0 mt-0.5' />
                <div>
                  <p className='font-semibold'>{t('bibleDrawer.errorTitle')}</p>
                  <p className='text-xs text-studio-danger mt-0.5'>{error}</p>
                </div>
              </div>
            ) : currentEntries.length === 0 ? (
              <div className='p-8 bg-studio-paper-pure border border-dashed border-studio-line rounded-2xl text-center space-y-3 shadow-2xs'>
                <div className='w-10 h-10 rounded-full bg-studio-hover flex items-center justify-center text-studio-ink-subtle mx-auto'>
                  <BookOpen className='w-5 h-5' />
                </div>
                <div>
                  <h4 className='font-bold text-sm text-studio-ink'>
                    {activeMode === 'panel'
                      ? t('bibleDrawer.emptyPanelTitle')
                      : t('bibleDrawer.emptyChapterTitle')}
                  </h4>
                  <p className='text-xs text-studio-ink-subtle mt-1 max-w-xs mx-auto leading-relaxed'>
                    {activeMode === 'panel'
                      ? t('bibleDrawer.emptyPanelDesc')
                      : t('bibleDrawer.emptyChapterDesc')}
                  </p>
                </div>

                {activeMode === 'panel' && (
                  <button
                    type='button'
                    onClick={() => setActiveMode('chapter')}
                    className='px-3.5 py-1.5 rounded-lg bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink font-semibold text-xs inline-flex items-center gap-1.5 shadow-2xs cursor-pointer'
                    data-testid='btn-view-all-chapter-bible'
                  >
                    <BookOpen className='w-3.5 h-3.5' />
                    <span>{t('bibleDrawer.viewAllSeriesBtn')}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className='space-y-4'>
                {activeMode === 'panel' && (
                  <div className='flex items-center justify-between text-xs text-studio-ink-subtle px-1 font-medium'>
                    <span>
                      {t('bibleDrawer.charactersInPanel')} <strong>{currentEntries.length}</strong>
                    </span>
                    <button
                      type='button'
                      onClick={() => setActiveMode('chapter')}
                      className='text-studio-accent hover:underline font-semibold flex items-center gap-1 cursor-pointer'
                      data-testid='switch-to-all-chapter-bible-btn'
                    >
                      <span>
                        {t('bibleDrawer.viewAll', { count: chapterEntries.length || '...' })}
                      </span>
                      <ChevronRight className='w-3.5 h-3.5' />
                    </button>
                  </div>
                )}

                {currentEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className='bg-studio-paper-pure border border-studio-line-soft rounded-2xl overflow-hidden shadow-soft-sm hover:border-studio-line-control hover:shadow-md transition-all'
                    data-testid={`bible-reference-card-${entry.id}`}
                  >
                    {/* Visual Reference Image */}
                    <div className='relative w-full h-52 bg-stone-950 overflow-hidden flex items-center justify-center border-b border-studio-line-soft'>
                      {entry.referenceImageUrl ? (
                        <button
                          type='button'
                          className='w-full h-full relative cursor-pointer group'
                          onClick={() =>
                            setSelectedImageModal({
                              url: entry.referenceImageUrl!,
                              name: entry.name,
                            })
                          }
                          title={t('bibleDrawer.zoomTooltip')}
                        >
                          <AuthenticatedImage
                            src={entry.referenceImageUrl}
                            alt={entry.name}
                            className='w-full h-full object-contain group-hover:scale-102 transition-transform duration-200'
                          />
                          <div className='absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold gap-1.5'>
                            <Eye className='w-4 h-4' />
                            <span>{t('bibleDrawer.zoomOverlayLabel')}</span>
                          </div>
                        </button>
                      ) : (
                        <div className='w-full h-full flex flex-col items-center justify-center bg-stone-950 text-stone-400 p-4 text-center'>
                          <BookOpen className='w-8 h-8 mb-1.5 opacity-40' />
                          <span className='text-xs font-mono uppercase tracking-wider text-studio-ink-subtle'>
                            {t('bibleDrawer.noReferenceImage')}
                          </span>
                        </div>
                      )}

                      {/* Canon Locked Badge */}
                      <div className='absolute top-2.5 left-2.5 flex items-center gap-1.5'>
                        <Badge
                          tone='warning'
                          size='sm'
                          appearance='solid'
                          icon={<Lock aria-hidden='true' />}
                        >
                          {t('bibleDrawer.canonLocked', 'Đã khóa chuẩn')}
                        </Badge>
                        {entry.code && (
                          <span className='px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-xs text-white text-xs font-mono'>
                            {entry.code}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Content Details */}
                    <div className='p-4 space-y-2.5'>
                      <div>
                        <h4 className='text-base font-bold text-studio-ink font-serif tracking-tight'>
                          {entry.name}
                        </h4>
                        {entry.subtitle && (
                          <p className='text-xs text-studio-accent font-mono font-semibold'>
                            {entry.subtitle}
                          </p>
                        )}
                      </div>

                      {entry.description && (
                        <p className='text-xs md:text-sm text-studio-ink-muted leading-relaxed line-clamp-3 hover:line-clamp-none transition-all'>
                          {entry.description}
                        </p>
                      )}

                      {entry.effectiveRevision && (
                        <div className='pt-2.5 border-t border-[#F0ECE1] flex items-center justify-between text-xs font-mono text-studio-ink-subtle'>
                          <span className='font-semibold'>
                            {t('bibleDrawer.lockedVersion', {
                              version: entry.effectiveRevision.versionNumber,
                            })}
                          </span>
                          <span>
                            {t('bibleDrawer.variant', {
                              label:
                                entry.effectiveRevision.stageName ||
                                t('bibleDrawer.defaultVariant'),
                            })}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className='p-4 bg-studio-paper-pure border-t border-studio-line-soft flex items-center justify-between'>
            <div className='flex items-center gap-1.5 text-xs text-studio-ink-subtle font-medium'>
              <ShieldCheck className='w-4 h-4 text-studio-success' />
              <span>{t('bibleDrawer.footerCanon')}</span>
            </div>
            <button
              type='button'
              onClick={onClose}
              className='px-4 py-2 bg-studio-ink hover:opacity-90 text-studio-paper-pure text-xs font-semibold rounded-xl transition-colors cursor-pointer shadow-soft-sm'
            >
              {t('bibleDrawer.close')}
            </button>
          </div>
        </div>
      </div>

      <ImageViewerLightbox
        isOpen={selectedImageModal !== null}
        onClose={() => setSelectedImageModal(null)}
        slides={
          selectedImageModal
            ? [{ src: selectedImageModal.url, title: selectedImageModal.name }]
            : []
        }
      />
    </Drawer>
  );
};
