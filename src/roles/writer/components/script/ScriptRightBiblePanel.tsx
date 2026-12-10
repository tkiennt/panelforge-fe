// src/roles/writer/components/script/ScriptRightBiblePanel.tsx
import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Plus,
  Users,
  User,
  X,
  ArrowRight,
  ShieldCheck,
  MapPin,
  Package,
  Layers,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { BibleEntryDto, BibleCategory } from '@/services/bible.service';
import type {
  ChapterCastDto,
  SetChapterCastRevisionResultDto,
} from '@/services/chapterCast.service';
import { buildBibleUrl } from '@/app/routePaths';
import { Button, SearchInput } from '@/shared/ui';
import { toCategoryKey, type BibleCategoryKey } from '@/shared/features/production/bibleCategory';
import { visibleRevisionOptions } from './ChapterCastEntityCard';
import { LucianPanelSelect } from './LucianPanelSelect';
import { NewEraForm, type NewEraFormValues } from './NewEraForm';
import { panelStageKey, type PanelStageCast, type PanelStageTarget } from './chapterCastStage';

const numericCategoryKeys: Partial<Record<string, BibleCategoryKey>> = {
  '0': 'char',
  '1': 'loc',
  '2': 'prop',
  '3': 'term',
  '4': 'style',
  '5': 'plot',
};

const getCategoryKey = (category?: BibleCategory) =>
  numericCategoryKeys[String(category)] ?? toCategoryKey(category ?? 'Character');

export interface ScriptRightBiblePanelProps {
  characters: BibleEntryDto[];
  chapterCast?: ChapterCastDto | null;
  allBibleEntries?: BibleEntryDto[];
  seriesId?: string;
  workspaceId?: string;
  onClose?: () => void;
  onSelectEntity?: (entity: BibleEntryDto) => void;
  /** Q18/Q23: chỉ Writer khi kịch bản chưa Frozen mới đổi được bản của chương. */
  canEditCast?: boolean;
  onChangeChapterRevision?: (
    entryId: string,
    revisionId: string | null,
  ) => Promise<SetChapterCastRevisionResultDto | null>;
  onPreviewChapterRevision?: (
    entryId: string,
    revisionId: string | null,
  ) => Promise<SetChapterCastRevisionResultDto | null>;
  onOpenPanelStage?: () => void;
  onCreateChapterEra?: (entryId: string, values: NewEraFormValues) => Promise<void>;
  panelTargets?: PanelStageTarget[];
  activePanel?: { pageNumber: number; panelNumber: number } | null;
  currentPanelStages?: (key: string) => PanelStageCast[];
  onChangePanelRevision?: (panelKey: string, entryId: string, revisionId: string | null) => void;
  onCreatePanelEra?: (panelKey: string, entryId: string, values: NewEraFormValues) => Promise<void>;
  hasUnsavedChanges?: boolean;
  onSaveChanges?: () => void;
}

export const ScriptRightBiblePanel: React.FC<ScriptRightBiblePanelProps> = ({
  characters,
  chapterCast,
  allBibleEntries = [],
  seriesId,
  workspaceId,
  onClose,
  onSelectEntity,
  canEditCast = false,
  onChangeChapterRevision,
  onPreviewChapterRevision,
  onOpenPanelStage,
  onCreateChapterEra,
  panelTargets = [],
  activePanel,
  currentPanelStages,
  onChangePanelRevision,
  onCreatePanelEra,
  hasUnsavedChanges = false,
  onSaveChanges,
}) => {
  const { t } = useTranslation('production');
  const [subTab, setSubTab] = useState<'chapter' | 'all'>('chapter');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPanelKey, setSelectedPanelKey] = useState<string>('');
  const [expandedEntityId, setExpandedEntityId] = useState<string | null>(null);
  const [showNewEraForId, setShowNewEraForId] = useState<string | null>(null);

  useEffect(() => {
    if (activePanel?.pageNumber && activePanel?.panelNumber) {
      setSelectedPanelKey(panelStageKey(activePanel.pageNumber, activePanel.panelNumber));
    }
  }, [activePanel?.pageNumber, activePanel?.panelNumber]);

  const effectivePanelTarget = useMemo(() => {
    if (panelTargets.length === 0 || !selectedPanelKey) return null;
    return panelTargets.find((p) => p.key === selectedPanelKey) ?? null;
  }, [panelTargets, selectedPanelKey]);

  const activePanelLabel = effectivePanelTarget
    ? t(
        'production.cast.pagePanelFormat',
        { page: effectivePanelTarget.pageNumber, panel: effectivePanelTarget.panelNumber },
        `Trang ${effectivePanelTarget.pageNumber} · Panel ${effectivePanelTarget.panelNumber}`,
      )
    : null;
  const activePanelStages =
    effectivePanelTarget && currentPanelStages ? currentPanelStages(effectivePanelTarget.key) : [];

  const castEntryIds = useMemo(() => {
    return new Set(chapterCast?.entities?.map((e) => e.bibleEntryId) ?? []);
  }, [chapterCast]);

  // Nhân vật chính / phụ trong chương
  const chapterCharacters = useMemo(() => {
    if (castEntryIds.size > 0) {
      return characters.filter((c) => castEntryIds.has(c.id));
    }
    return characters;
  }, [characters, castEntryIds]);

  // Quần chúng & extras trong chương
  const crowdCharacters = useMemo(() => {
    return characters.filter((c) => {
      const entity = chapterCast?.entities?.find((e) => e.bibleEntryId === c.id);
      return Boolean(entity?.isCrowd || c.isCrowd);
    });
  }, [characters, chapterCast]);

  const regularChapterCharacters = useMemo(() => {
    return chapterCharacters.filter((c) => {
      const entity = chapterCast?.entities?.find((e) => e.bibleEntryId === c.id);
      return !entity?.isCrowd && !c.isCrowd;
    });
  }, [chapterCharacters, chapterCast]);

  const regularCastEntities = useMemo(
    () => chapterCast?.entities?.filter((e) => !e.isCrowd) ?? [],
    [chapterCast],
  );

  const shownCount = chapterCast ? regularCastEntities.length : regularChapterCharacters.length;

  const findBibleEntry = (entryId: string) =>
    characters.find((c) => c.id === entryId) ?? allBibleEntries.find((e) => e.id === entryId);

  // Lọc toàn bộ thực thể theo từ khoá
  const filteredAllEntries = useMemo(() => {
    const list = allBibleEntries.length > 0 ? allBibleEntries : characters;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        (e.subtitle && e.subtitle.toLowerCase().includes(q)) ||
        (e.effectiveRevision?.stageName && e.effectiveRevision.stageName.toLowerCase().includes(q)),
    );
  }, [allBibleEntries, characters, searchQuery]);

  const groupedAllEntries = useMemo(() => {
    const groups = new Map<BibleCategoryKey, BibleEntryDto[]>();
    filteredAllEntries.forEach((entry) => {
      const category = getCategoryKey(entry.category);
      groups.set(category, [...(groups.get(category) ?? []), entry]);
    });
    return Array.from(groups.entries());
  }, [filteredAllEntries]);

  const vaultUrl =
    workspaceId && seriesId
      ? buildBibleUrl(workspaceId, seriesId)
      : seriesId
        ? `/series/${seriesId}/bible`
        : '#';

  const getEntityIcon = (category?: BibleCategory) => {
    const cat = String(category ?? '').toLowerCase();
    switch (cat) {
      case 'location':
      case '1':
        return <MapPin className='w-3.5 h-3.5' />;
      case 'prop':
      case 'item':
      case '2':
        return <Package className='w-3.5 h-3.5' />;
      default:
        return <User className='w-3.5 h-3.5' />;
    }
  };

  return (
    <div
      id='right-panel-bible'
      data-testid='script-right-bible-panel'
      className='flex-1 flex flex-col overflow-hidden bg-[#FBF9F4]'
    >
      {/* Header bar */}
      <div className='p-3 border-b border-studio-line-soft/80 bg-studio-paper-pure flex items-center justify-between select-none'>
        <div className='flex items-center gap-2'>
          <div className='w-7 h-7 rounded-lg bg-studio-accent-hover/10 text-studio-accent-hover flex items-center justify-center font-bold'>
            <BookOpen className='w-4 h-4' />
          </div>
          <h3 className='font-headline-sm text-xs font-bold text-studio-ink'>
            {t('collaboration.writerStudio.toolPanelTitle', 'Bảng công cụ Biên kịch')}
          </h3>
        </div>
        {onClose && (
          <button
            type='button'
            className='p-1 text-studio-ink-subtle hover:text-studio-ink-muted hover:bg-studio-hover rounded transition-colors cursor-pointer'
            onClick={onClose}
            title={t('common.close', 'Đóng')}
            aria-label={t('common.close', 'Đóng')}
          >
            <X className='w-4 h-4' />
          </button>
        )}
      </div>

      {/* Subtabs bar: Trong chương | Toàn bộ | Vault đầy đủ */}
      <div className='p-2.5 border-b border-studio-line-soft/80 bg-[#FDFBF7] flex items-center justify-between gap-1 select-none'>
        <div className='flex items-center gap-1 bg-studio-paper-warm p-0.5 rounded-lg border border-studio-line-soft/80'>
          <button
            type='button'
            id='bible-subtab-chapter'
            onClick={() => setSubTab('chapter')}
            className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
              subTab === 'chapter'
                ? 'font-semibold bg-studio-accent-hover text-studio-accent-ink shadow-xs'
                : 'font-medium text-studio-ink-muted hover:bg-studio-track/60'
            }`}
          >
            {t('collaboration.writerStudio.inChapter', 'Trong chương')}
          </button>
          <button
            type='button'
            id='bible-subtab-all'
            onClick={() => setSubTab('all')}
            className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
              subTab === 'all'
                ? 'font-semibold bg-studio-accent-hover text-studio-accent-ink shadow-xs'
                : 'font-medium text-studio-ink-muted hover:bg-studio-track/60'
            }`}
          >
            {t('collaboration.writerStudio.allVault', 'Toàn bộ')}
          </button>
        </div>

        <Link
          to={vaultUrl}
          className='px-2 py-1 rounded text-xs font-semibold text-studio-accent-hover hover:underline flex items-center gap-1'
        >
          <span>{t('collaboration.writerStudio.fullVaultLink', 'Vault đầy đủ')}</span>
          <ExternalLink className='w-3 h-3' />
        </Link>
      </div>

      {/* Subpanel 1: Trong chương */}
      {subTab === 'chapter' && (
        <div id='bible-subpanel-chapter' className='flex-1 overflow-y-auto p-3 space-y-4'>
          <div className='space-y-2.5'>
            <div className='flex items-center justify-between px-0.5 select-none'>
              <span className='text-xs font-bold uppercase tracking-wider text-studio-ink-subtle flex items-center gap-1'>
                <ShieldCheck className='w-3.5 h-3.5 text-studio-accent-hover' />
                <span>
                  {t('collaboration.writerStudio.charactersInChapter', {
                    count: shownCount,
                    defaultValue: `NHÂN VẬT XUẤT HIỆN (${shownCount})`,
                  })}
                </span>
              </span>
              <span className='text-xs font-mono text-studio-ink-subtle'>
                {t('collaboration.writerStudio.canonGate1', 'Canon Gate 1')}
              </span>
            </div>

            {canEditCast && (panelTargets.length > 0 || onOpenPanelStage) && (
              <div className='space-y-1.5'>
                <div className='flex items-center justify-between gap-2'>
                  <span className='text-xs font-semibold text-studio-ink-muted flex items-center gap-1'>
                    <Layers className='w-3.5 h-3.5 text-studio-accent' aria-hidden='true' />
                    {t('production.cast.followingPanel', 'Kéo theo Panel')}
                  </span>
                  {onOpenPanelStage && (
                    <button
                      type='button'
                      onClick={onOpenPanelStage}
                      className='text-xs font-semibold text-studio-accent hover:underline cursor-pointer'
                    >
                      {t('production.cast.setPanelStageBtn', 'Đặt theo Panel')}
                    </button>
                  )}
                </div>
                {panelTargets.length > 0 && (
                  <LucianPanelSelect
                    ariaLabel={t(
                      'production.cast.followingPanelSelect',
                      'Chọn Panel đang theo dõi',
                    )}
                    value={effectivePanelTarget?.key ?? ''}
                    onChange={setSelectedPanelKey}
                    options={[
                      {
                        value: '',
                        badge: 'CH',
                        label: t('production.cast.noPanelSelectedDefault', 'Mặc định theo chương'),
                        sublabel: t('production.cast.noPanelSublabel', 'Không chọn Panel riêng'),
                        accent: '#78716c',
                      },
                      ...panelTargets.map((target) => ({
                        value: target.key,
                        badge: `P${target.panelNumber}`,
                        label: t(
                          'production.cast.pagePanelFormat',
                          { page: target.pageNumber, panel: target.panelNumber },
                          `Trang ${target.pageNumber} · Panel ${target.panelNumber}`,
                        ),
                        ...(target.direction ? { sublabel: target.direction } : {}),
                        accent: '#ea580c',
                      })),
                    ]}
                  />
                )}
              </div>
            )}

            {chapterCast ? (
              regularCastEntities.length === 0 ? (
                <p className='text-xs text-studio-ink-subtle py-3 text-center'>
                  {t(
                    'production.cast.noEntitiesInChapter',
                    'Chưa có tài liệu tham chiếu nào trong chương.',
                  )}
                </p>
              ) : (
                <ul className='divide-y divide-studio-line-soft/70 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure overflow-hidden'>
                  {regularCastEntities.map((entity) => {
                    const panelOverride = activePanelStages.find(
                      (stage) => stage.bibleEntryId === entity.bibleEntryId,
                    );
                    const displayRev = panelOverride ?? entity.boundRevision;
                    const eraName = displayRev
                      ? displayRev.variantLabel || t('production.cast.defaultVariant', 'Mặc định')
                      : t('production.cast.noBoundRevision', 'Chưa gắn bản tạo hình nào');
                    const isExpanded = canEditCast && expandedEntityId === entity.bibleEntryId;
                    const revisions = visibleRevisionOptions(
                      entity.availableRevisions,
                      entity.boundRevision?.revisionId,
                    );
                    const isPanelMode = Boolean(effectivePanelTarget && onChangePanelRevision);
                    const activeRevId = isPanelMode
                      ? (panelOverride?.revisionId ?? null)
                      : (entity.boundRevision?.revisionId ?? null);

                    return (
                      <li key={entity.bibleEntryId}>
                        <button
                          type='button'
                          aria-expanded={canEditCast ? isExpanded : undefined}
                          data-testid={`chapter-cast-entity-${entity.bibleEntryId}`}
                          onClick={() => {
                            if (canEditCast) {
                              setShowNewEraForId(null);
                              setExpandedEntityId((prev) =>
                                prev === entity.bibleEntryId ? null : entity.bibleEntryId,
                              );
                            } else {
                              const entry = findBibleEntry(entity.bibleEntryId);
                              if (entry) onSelectEntity?.(entry);
                            }
                          }}
                          className='flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-studio-paper-warm cursor-pointer'
                        >
                          <div className='min-w-0 flex-1 space-y-0.5'>
                            <span className='block truncate text-xs font-bold text-studio-ink'>
                              {entity.name}
                            </span>
                            <p
                              className={`truncate text-xs ${
                                panelOverride
                                  ? 'font-semibold text-studio-accent-text'
                                  : 'text-studio-ink-subtle'
                              }`}
                            >
                              {panelOverride && effectivePanelTarget
                                ? `Panel ${effectivePanelTarget.panelNumber}: ${eraName}`
                                : eraName}
                            </p>
                          </div>
                          {canEditCast &&
                            (isExpanded ? (
                              <ChevronDown
                                className='h-4 w-4 shrink-0 text-studio-accent'
                                aria-hidden='true'
                              />
                            ) : (
                              <ChevronRight
                                className='h-4 w-4 shrink-0 text-studio-ink-faint'
                                aria-hidden='true'
                              />
                            ))}
                        </button>

                        {isExpanded && (
                          <div className='border-t border-studio-line-soft/60 bg-studio-paper-warm px-2.5 py-2 space-y-1.5'>
                            {showNewEraForId === entity.bibleEntryId ? (
                              <NewEraForm
                                onCancel={() => setShowNewEraForId(null)}
                                onSubmit={async (values) => {
                                  if (isPanelMode && effectivePanelTarget && onCreatePanelEra) {
                                    await onCreatePanelEra(
                                      effectivePanelTarget.key,
                                      entity.bibleEntryId,
                                      values,
                                    );
                                  } else if (onCreateChapterEra) {
                                    await onCreateChapterEra(entity.bibleEntryId, values);
                                  }
                                  setShowNewEraForId(null);
                                  setExpandedEntityId(null);
                                }}
                              />
                            ) : (
                              <>
                                {isPanelMode && effectivePanelTarget && onChangePanelRevision && (
                                  <button
                                    type='button'
                                    onClick={() => {
                                      onChangePanelRevision(
                                        effectivePanelTarget.key,
                                        entity.bibleEntryId,
                                        null,
                                      );
                                      setExpandedEntityId(null);
                                    }}
                                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                      activeRevId === null
                                        ? 'bg-studio-accent-soft/45 font-semibold text-studio-ink'
                                        : 'text-studio-ink-muted hover:bg-studio-paper-pure'
                                    }`}
                                  >
                                    <span className='truncate'>
                                      {entity.boundRevision
                                        ? `Mặc định theo chương (${entity.boundRevision.variantLabel || t('production.cast.defaultVariant', 'Mặc định')})`
                                        : t(
                                            'production.cast.followChapterNone',
                                            'Mặc định theo chương',
                                          )}
                                    </span>
                                    {activeRevId === null && (
                                      <Check className='h-3.5 w-3.5 shrink-0 text-studio-accent' />
                                    )}
                                  </button>
                                )}

                                {revisions.map((rev) => {
                                  const revName =
                                    rev.variantLabel ||
                                    t('production.cast.defaultVariant', 'Mặc định');
                                  const selected = activeRevId === rev.revisionId;
                                  return (
                                    <button
                                      key={rev.revisionId}
                                      type='button'
                                      onClick={() => {
                                        if (
                                          isPanelMode &&
                                          effectivePanelTarget &&
                                          onChangePanelRevision
                                        ) {
                                          onChangePanelRevision(
                                            effectivePanelTarget.key,
                                            entity.bibleEntryId,
                                            rev.revisionId,
                                          );
                                        } else if (onChangeChapterRevision) {
                                          void onChangeChapterRevision(
                                            entity.bibleEntryId,
                                            rev.revisionId,
                                          );
                                        }
                                        setExpandedEntityId(null);
                                      }}
                                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                        selected
                                          ? 'bg-studio-accent-soft/45 font-semibold text-studio-ink'
                                          : 'text-studio-ink hover:bg-studio-paper-pure'
                                      }`}
                                    >
                                      <span className='truncate'>{revName}</span>
                                      {selected && (
                                        <Check className='h-3.5 w-3.5 shrink-0 text-studio-accent' />
                                      )}
                                    </button>
                                  );
                                })}

                                {(isPanelMode ? onCreatePanelEra : onCreateChapterEra) && (
                                  <button
                                    type='button'
                                    onClick={() => setShowNewEraForId(entity.bibleEntryId)}
                                    className='flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-studio-accent hover:bg-studio-paper-pure cursor-pointer'
                                  >
                                    <Plus className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
                                    <span>
                                      {t('production.cast.newEraOption', '+ Thời kỳ mới…').replace(
                                        /^\+\s*/,
                                        '',
                                      )}
                                    </span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )
            ) : regularChapterCharacters.length === 0 ? (
              <p className='text-xs text-studio-ink-subtle py-3 text-center'>
                {t(
                  'production.cast.noCharactersInChapter',
                  'Chưa có nhân vật nào trong chương này.',
                )}
              </p>
            ) : (
              <div className='space-y-2.5'>
                {regularChapterCharacters.map((char) => {
                  const variantLabel =
                    char.effectiveRevision?.stageName ||
                    char.subtitle ||
                    t('production.cast.mainCharacter', 'Mặc định');
                  const versionNum = char.effectiveRevision?.versionNumber ?? 1;
                  const initials = char.name
                    .split(' ')
                    .map((s) => s[0])
                    .filter(Boolean)
                    .slice(0, 2)
                    .join('')
                    .toUpperCase();
                  const isLocked = Boolean(
                    char.effectiveRevision?.isLocked ||
                    char.effectiveRevision?.reviewStatus === 'CanonLocked',
                  );

                  return (
                    <button
                      type='button'
                      key={char.id}
                      onClick={() => onSelectEntity?.(char)}
                      className='w-full text-left bg-studio-paper-pure border border-studio-line-soft/80 rounded-xl p-2.5 shadow-2xs hover:border-studio-accent-hover/40 transition-all relative overflow-hidden group cursor-pointer'
                    >
                      <div className='flex items-start justify-between gap-2'>
                        <div className='flex items-center gap-2 min-w-0'>
                          <div className='w-7 h-7 rounded-lg bg-stone-900 text-[#FAF9F5] flex items-center justify-center font-bold text-xs shrink-0'>
                            {initials || 'CH'}
                          </div>
                          <div className='min-w-0'>
                            <h4 className='font-headline-sm text-xs font-bold text-studio-ink leading-tight group-hover:text-studio-accent-hover transition-colors truncate'>
                              <span>{char.name}</span>
                              <span className='font-normal text-studio-ink-subtle font-sans'>
                                {' '}
                                — {variantLabel} (v{versionNum})
                              </span>
                            </h4>
                            <p className='text-xs text-studio-ink-subtle truncate'>
                              {char.subtitle || variantLabel}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`px-1.5 py-0.2 rounded text-xs font-semibold shrink-0 border ${
                            isLocked
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {isLocked
                            ? t('production.cast.lockedStatus', 'Đã khóa')
                            : t('production.cast.pendingStatus', 'Chờ khóa')}
                        </span>
                      </div>

                      {char.description && (
                        <div className='mt-2 pt-2 border-t border-studio-line-soft/60 text-xs text-studio-ink-muted space-y-1'>
                          <p className='line-clamp-2 leading-relaxed'>{char.description}</p>
                          <div className='flex items-center justify-between pt-0.5'>
                            <span className='text-studio-accent-hover font-semibold text-xs flex items-center gap-0.5'>
                              <span>{t('common.details', 'Chi tiết')}</span>
                              <ArrowRight className='w-3 h-3' />
                            </span>
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* QUẦN CHÚNG & EXTRAS */}
          {crowdCharacters.length > 0 && (
            <div className='pt-3 border-t-2 border-dashed border-studio-line-soft/80 space-y-2.5'>
              <div className='flex items-center justify-between px-0.5 select-none'>
                <div className='flex items-center gap-1.5'>
                  <Users className='w-3.5 h-3.5 text-studio-ink-faint' />
                  <span className='text-xs font-bold uppercase tracking-wider text-studio-ink-subtle'>
                    {t('collaboration.writerStudio.crowdAndExtras', 'QUẦN CHÚNG & EXTRAS')}
                  </span>
                </div>
                <span className='px-1.5 py-0.2 rounded bg-studio-hover text-studio-ink-muted text-xs font-semibold border border-studio-line-soft'>
                  {t('collaboration.writerStudio.exemptGate1', 'Miễn trừ Gate 1')}
                </span>
              </div>

              <div className='space-y-2'>
                {crowdCharacters.map((crowd) => (
                  <button
                    type='button'
                    key={crowd.id}
                    onClick={() => onSelectEntity?.(crowd)}
                    className='w-full text-left bg-studio-paper-pure border border-studio-line-soft/80 rounded-lg p-2.5 space-y-1 hover:border-studio-accent-hover/30 transition-all cursor-pointer'
                  >
                    <div className='flex items-center justify-between'>
                      <span className='font-headline-sm text-xs font-bold text-studio-ink'>
                        {crowd.name}
                      </span>
                      <span className='px-1.5 py-0.2 rounded text-xs font-medium bg-studio-hover text-studio-ink-subtle'>
                        {t('collaboration.writerStudio.exemptLock', 'Miễn trừ khóa')}
                      </span>
                    </div>
                    {crowd.description && (
                      <p className='text-xs text-studio-ink-subtle line-clamp-2'>
                        {crowd.description}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Subpanel 2: Toàn bộ */}
      {subTab === 'all' && (
        <div id='bible-subpanel-all' className='flex-1 overflow-y-auto p-3 space-y-3'>
          <SearchInput
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('production.cast.searchCharacter', 'Tìm nhân vật & thực thể...')}
            clearLabel={t('common.clear')}
          />

          <div className='text-xs'>
            {filteredAllEntries.length === 0 ? (
              <p className='text-xs text-studio-ink-subtle py-4 text-center'>
                {t('common.noResults', 'Không tìm thấy kết quả')}
              </p>
            ) : (
              <ul className='divide-y divide-stone-200/80'>
                {groupedAllEntries.flatMap(([category, entries]) => [
                  <li
                    key={`category-${category}`}
                    className='px-2.5 pb-1 pt-3 text-xs font-semibold uppercase text-stone-500 first:pt-0'
                  >
                    {t(`production.scriptBible.category.${category}`)}
                  </li>,
                  ...entries.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type='button'
                        onClick={() => onSelectEntity?.(entry)}
                        className='w-full px-2.5 py-2 text-left transition-colors hover:bg-studio-paper-warm cursor-pointer'
                      >
                        <strong className='flex items-center gap-1.5 text-studio-ink'>
                          {getEntityIcon(entry.category)}
                          <span className='truncate'>{entry.name}</span>
                        </strong>
                        <p className='mt-0.5 truncate text-xs text-studio-ink-subtle'>
                          {entry.subtitle ||
                            entry.effectiveRevision?.stageName ||
                            entry.description ||
                            t(`production.scriptBible.category.${category}`)}
                        </p>
                      </button>
                    </li>
                  )),
                ])}
              </ul>
            )}
          </div>
        </div>
      )}

      {canEditCast && onSaveChanges && subTab === 'chapter' && (
        <div className='border-t border-studio-line-soft/80 bg-studio-paper-pure px-3 py-2.5 pr-16 flex items-center justify-start gap-2.5 shrink-0'>
          <Button
            size='sm'
            variant='primary'
            disabled={!hasUnsavedChanges}
            onClick={onSaveChanges}
            data-testid='drawer-save-cast-btn'
          >
            {t('production.cast.saveDrawerBtn', 'Lưu')}
          </Button>
          <span className='text-xs text-studio-ink-subtle truncate'>
            {hasUnsavedChanges
              ? t('production.cast.unsavedDrawerChanges', 'Có thay đổi chưa lưu')
              : t('production.cast.syncedDrawerChanges', 'Đã lưu')}
          </span>
        </div>
      )}
    </div>
  );
};
