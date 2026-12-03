import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Languages, Loader2, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { isImeComposing } from '@/lib/keyboard';
import {
  bibleService,
  type BibleCategory,
  type BibleGlossaryRowDto,
} from '@/services/bible.service';
import { CONTENT_LANGUAGES } from '@/services/payment.service';
import { formatContentLanguageName } from '@/shared/lib/multilingual';
import { Badge, Button, EmptyState } from '@/shared/ui';
import { getCategoryBadgeStyle } from './bibleCategory';

const MAX_TERM_LENGTH = 200;

export interface BibleGlossaryPanelProps {
  seriesId: string;
  /** Khi mở cạnh màn dịch, cố định theo ngôn ngữ của ấn bản. */
  fixedLang?: string;
  /** Ngôn ngữ gốc của Series (mặc định 'vi') để lọc ngôn ngữ dịch hợp lệ. */
  originalLanguage?: string;
  /** Các ngôn ngữ phát hành của Series nếu có. */
  releaseLanguages?: string[];
  /** Chỉ Producer, Writer, Editor được chốt/sửa/xóa thuật ngữ (BE kiểm lại). */
  canEdit: boolean;
  /** Gọn cho thanh bên của màn dịch. */
  compact?: boolean;
  onShowToast?: (title: string, desc: string) => void;
  /** Gọi sau khi lưu/xóa thành công để màn cha (vd. màn dịch) tải lại cảnh báo. */
  onChanged?: () => void;
}

type GlossaryStatusFilter = 'all' | 'unset' | 'set';

const normalizeCategoryKey = (
  category: BibleCategory,
): 'character' | 'location' | 'prop' | 'terminology' => {
  const s = String(category).toLowerCase();
  if (s === 'character' || s === '1' || s === '0') return 'character';
  if (s === 'location' || s === '2') return 'location';
  if (s === 'prop' || s === '3') return 'prop';
  return 'terminology';
};

export const BibleGlossaryPanel: React.FC<BibleGlossaryPanelProps> = ({
  seriesId,
  fixedLang,
  originalLanguage,
  releaseLanguages,
  canEdit,
  compact = false,
  onShowToast,
  onChanged,
}) => {
  const { t, lang: uiLang } = useTranslation();

  const translationLangs = useMemo(() => {
    if (fixedLang) return [fixedLang.toLowerCase()];
    const orig = (originalLanguage || 'vi').toLowerCase();
    const list = Array.from(
      new Set([...(releaseLanguages ?? []), ...CONTENT_LANGUAGES].map((l) => l.toLowerCase())),
    ).filter((l) => l && l !== orig);
    return list.length > 0 ? list : [orig === 'en' ? 'vi' : 'en'];
  }, [fixedLang, originalLanguage, releaseLanguages]);

  const [selectedLang, setSelectedLang] = useState<string>(translationLangs[0]);
  const [rows, setRows] = useState<BibleGlossaryRowDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<GlossaryStatusFilter>('all');
  const loadSeqRef = useRef(0);

  useEffect(() => {
    if (!translationLangs.includes(selectedLang)) {
      setSelectedLang(translationLangs[0]);
    }
  }, [translationLangs, selectedLang]);

  const activeLang = fixedLang ? fixedLang.toLowerCase() : selectedLang;

  const loadGlossary = useCallback(async () => {
    if (!seriesId || !activeLang) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await bibleService.getGlossary(seriesId, activeLang);
      if (loadSeqRef.current === seq) setRows(data);
    } catch (err: any) {
      if (loadSeqRef.current === seq) setLoadError(err?.message || t('bible.glossary.loadError'));
    } finally {
      if (loadSeqRef.current === seq) setLoading(false);
    }
  }, [seriesId, activeLang, t]);

  useEffect(() => {
    setDrafts({});
    setActionError(null);
    void loadGlossary();
  }, [loadGlossary]);

  const counts = useMemo(() => {
    const setCount = rows.filter((r) => r.term !== null).length;
    return { total: rows.length, set: setCount, unset: rows.length - setCount };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === 'unset' && r.term !== null) return false;
      if (statusFilter === 'set' && r.term === null) return false;
      if (!q) return true;
      return r.entryName.toLowerCase().includes(q) || (r.term ?? '').toLowerCase().includes(q);
    });
  }, [rows, search, statusFilter]);

  const clearDraft = (entryId: string) => {
    setDrafts((prev) => {
      if (!(entryId in prev)) return prev;
      const { [entryId]: _drop, ...rest } = prev;
      return rest;
    });
  };

  const handleSave = async (row: BibleGlossaryRowDto) => {
    if (!canEdit) return;
    const raw = drafts[row.entryId] ?? row.term ?? '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed === (row.term ?? '')) return;

    setBusyId(row.entryId);
    setActionError(null);
    try {
      const saved = await bibleService.upsertGlossaryTerm(
        seriesId,
        row.entryId,
        activeLang,
        trimmed,
      );
      setRows((prev) =>
        prev.map((item) =>
          item.entryId === row.entryId
            ? { ...item, term: saved.term, updatedAt: saved.updatedAt }
            : item,
        ),
      );
      clearDraft(row.entryId);
      onShowToast?.(
        t('bible.glossary.saveSuccessTitle'),
        t('bible.glossary.saveSuccessDesc', { name: row.entryName, term: saved.term }),
      );
      onChanged?.();
    } catch (err: any) {
      const isConflict = err?.status === 409 || err?.code === 'CONFLICT';
      if (isConflict) {
        const msg = err?.message || t('bible.glossary.conflictDesc');
        clearDraft(row.entryId);
        setActionError(msg);
        onShowToast?.(t('bible.glossary.conflictTitle'), msg);
        await loadGlossary();
      } else {
        const msg = err?.message || t('bible.glossary.saveErrorDesc');
        setActionError(msg);
        onShowToast?.(t('bible.glossary.saveErrorTitle'), msg);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (row: BibleGlossaryRowDto) => {
    if (!canEdit || row.term === null) return;

    setBusyId(row.entryId);
    setActionError(null);
    try {
      await bibleService.deleteGlossaryTerm(seriesId, row.entryId, activeLang);
      setRows((prev) =>
        prev.map((item) =>
          item.entryId === row.entryId ? { ...item, term: null, updatedAt: null } : item,
        ),
      );
      clearDraft(row.entryId);
      onShowToast?.(
        t('bible.glossary.deleteSuccessTitle'),
        t('bible.glossary.deleteSuccessDesc', { name: row.entryName }),
      );
      onChanged?.();
    } catch (err: any) {
      const msg = err?.message || t('bible.glossary.deleteErrorDesc');
      setActionError(msg);
      onShowToast?.(t('bible.glossary.deleteErrorTitle'), msg);
      if (err?.status === 404 || err?.status === 409 || err?.code === 'CONFLICT') {
        clearDraft(row.entryId);
        await loadGlossary();
      }
    } finally {
      setBusyId(null);
    }
  };

  const categoryLabel = (category: BibleCategory) =>
    t(`bible.glossary.category.${normalizeCategoryKey(category)}`);

  const langLabel = formatContentLanguageName(activeLang, uiLang);

  return (
    <section
      aria-label={t('bible.glossary.title')}
      data-testid='bible-glossary-panel'
      className={
        compact
          ? 'space-y-2.5'
          : 'rounded-xl border border-stone-200/80 bg-white p-4 shadow-xs space-y-4'
      }
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-2'>
          <span className='inline-flex items-center gap-1.5 text-sm font-bold text-stone-900'>
            <Languages className='h-4 w-4 text-orange-600' aria-hidden='true' />
            {t('bible.glossary.title')}
          </span>
          {!fixedLang && translationLangs.length > 1 ? (
            <select
              aria-label={t('bible.glossary.languageAria')}
              data-testid='glossary-lang-select'
              value={activeLang}
              onChange={(e) => setSelectedLang(e.target.value)}
              className='rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-700 focus:border-orange-500 focus:outline-none cursor-pointer'
            >
              {translationLangs.map((code) => (
                <option key={code} value={code}>
                  {formatContentLanguageName(code, uiLang)}
                </option>
              ))}
            </select>
          ) : (
            <Badge tone='brand' data-testid='glossary-lang-badge'>
              {langLabel}
            </Badge>
          )}
          <span className='text-xs text-stone-500' data-testid='glossary-summary-count'>
            {t('bible.glossary.progress', { set: counts.set, total: counts.total })}
          </span>
        </div>

        <Button
          size='sm'
          variant='ghost'
          disabled={loading}
          onClick={() => void loadGlossary()}
          aria-label={t('bible.glossary.refresh')}
          leadingIcon={
            <RefreshCw className={loading ? 'animate-spin' : undefined} aria-hidden='true' />
          }
        >
          {!compact && t('bible.glossary.refresh')}
        </Button>
      </div>

      <p className='text-xs text-stone-500'>
        {canEdit
          ? t('bible.glossary.hintEditable')
          : fixedLang
            ? t('bible.glossary.hintReadOnlyEdition')
            : t('bible.glossary.hintReadOnly')}
      </p>

      <div className='flex flex-wrap items-center gap-2'>
        <div className='relative min-w-[160px] flex-1'>
          <Search className='pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-stone-400' />
          <input
            type='text'
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('bible.glossary.searchPlaceholder')}
            aria-label={t('bible.glossary.searchPlaceholder')}
            data-testid='glossary-search-input'
            className='w-full rounded-lg border border-stone-200 bg-stone-50 py-1.5 pl-8 pr-2.5 text-xs text-stone-800 placeholder-stone-400 focus:border-orange-500 focus:bg-white focus:outline-none'
          />
        </div>

        <div
          className='inline-flex rounded-lg border border-stone-200/80 bg-stone-100 p-0.5 text-xs'
          role='group'
          aria-label={t('bible.glossary.filterAria')}
        >
          {(['all', 'unset', 'set'] as const).map((key) => {
            const count =
              key === 'all' ? counts.total : key === 'unset' ? counts.unset : counts.set;
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type='button'
                onClick={() => setStatusFilter(key)}
                data-testid={`glossary-filter-${key}`}
                className={`rounded-md px-2 py-1 text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-white font-semibold text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {t(`bible.glossary.filter.${key}`, { count })}
              </button>
            );
          })}
        </div>
      </div>

      {actionError && (
        <div
          role='alert'
          data-testid='glossary-error-banner'
          className='flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900'
        >
          <AlertTriangle
            className='mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600'
            aria-hidden='true'
          />
          <span>{actionError}</span>
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className='flex items-center justify-center gap-2 py-8 text-xs text-stone-500'>
          <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
          <span>{t('bible.glossary.loading')}</span>
        </div>
      ) : loadError ? (
        <div className='rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-center space-y-2'>
          <p className='text-xs text-rose-800'>{loadError}</p>
          <Button size='sm' variant='secondary' onClick={() => void loadGlossary()}>
            {t('bible.glossary.retry')}
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title={t('bible.glossary.emptyTitle')}
          description={t('bible.glossary.emptyDesc')}
        />
      ) : filteredRows.length === 0 ? (
        <p className='py-6 text-center text-xs text-stone-500'>{t('bible.glossary.noMatch')}</p>
      ) : compact ? (
        <div className='space-y-2' data-testid='glossary-rows'>
          {filteredRows.map((row) => {
            const draft = drafts[row.entryId] ?? row.term ?? '';
            const trimmed = draft.trim();
            const isDirty = trimmed.length > 0 && trimmed !== (row.term ?? '');
            const isBusy = busyId === row.entryId;
            const catKey = normalizeCategoryKey(row.category);

            return (
              <div
                key={row.entryId}
                data-testid={`glossary-row-${row.entryId}`}
                className='space-y-1.5 rounded-xl border border-stone-200 bg-white p-2.5'
              >
                <div className='flex items-center justify-between gap-1.5'>
                  <span className='min-w-0 truncate text-xs font-semibold text-stone-900'>
                    {row.entryName}
                  </span>
                  <div className='flex shrink-0 items-center gap-1'>
                    <span
                      className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${getCategoryBadgeStyle(row.category)}`}
                    >
                      {categoryLabel(row.category)}
                    </span>
                    {row.term === null && (
                      <Badge tone='warning' data-testid={`glossary-unset-${row.entryId}`}>
                        {t('bible.glossary.unset')}
                      </Badge>
                    )}
                  </div>
                </div>

                {canEdit ? (
                  <div className='flex items-center gap-1'>
                    <input
                      type='text'
                      maxLength={MAX_TERM_LENGTH}
                      value={draft}
                      disabled={isBusy}
                      aria-label={t('bible.glossary.termInputAria', { name: row.entryName })}
                      placeholder={
                        catKey === 'character'
                          ? t('bible.glossary.characterPlaceholder', { name: row.entryName })
                          : t('bible.glossary.termPlaceholder')
                      }
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [row.entryId]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (isImeComposing(e)) return;
                        if (e.key === 'Enter' && isDirty && !isBusy) {
                          e.preventDefault();
                          void handleSave(row);
                        } else if (e.key === 'Escape') {
                          clearDraft(row.entryId);
                        }
                      }}
                      className='min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs text-stone-900 focus:border-orange-500 focus:outline-none'
                    />
                    <Button
                      size='sm'
                      variant='primary'
                      disabled={isBusy || !isDirty}
                      data-testid={`glossary-save-${row.entryId}`}
                      aria-label={t('bible.glossary.saveAria', { name: row.entryName })}
                      onClick={() => void handleSave(row)}
                      leadingIcon={<Check aria-hidden='true' />}
                    />
                    {row.term !== null && (
                      <Button
                        size='sm'
                        variant='ghost'
                        disabled={isBusy}
                        data-testid={`glossary-delete-${row.entryId}`}
                        aria-label={t('bible.glossary.deleteAria', { name: row.entryName })}
                        onClick={() => void handleDelete(row)}
                        leadingIcon={<Trash2 aria-hidden='true' />}
                      />
                    )}
                  </div>
                ) : (
                  <p className='text-xs text-stone-700'>
                    {row.term ?? (
                      <span className='italic text-stone-400'>
                        {catKey === 'character'
                          ? t('bible.glossary.characterFallback', { name: row.entryName })
                          : t('bible.glossary.unset')}
                      </span>
                    )}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className='overflow-x-auto rounded-lg border border-stone-200/80'>
          <table className='w-full border-collapse text-left text-xs' data-testid='glossary-rows'>
            <thead className='border-b border-stone-200 bg-stone-50 text-stone-600'>
              <tr>
                <th className='px-3 py-2 font-semibold'>{t('bible.glossary.colOriginal')}</th>
                <th className='px-3 py-2 font-semibold'>{t('bible.glossary.colCategory')}</th>
                <th className='px-3 py-2 font-semibold'>
                  {t('bible.glossary.colTerm', { lang: activeLang.toUpperCase() })}
                </th>
                {canEdit && (
                  <th className='w-36 px-3 py-2 text-right font-semibold'>
                    {t('bible.glossary.colActions')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className='divide-y divide-stone-100'>
              {filteredRows.map((row) => {
                const draft = drafts[row.entryId] ?? row.term ?? '';
                const trimmed = draft.trim();
                const isDirty = trimmed.length > 0 && trimmed !== (row.term ?? '');
                const isBusy = busyId === row.entryId;
                const catKey = normalizeCategoryKey(row.category);

                return (
                  <tr
                    key={row.entryId}
                    data-testid={`glossary-row-${row.entryId}`}
                    className='hover:bg-stone-50/60'
                  >
                    <td className='px-3 py-2.5 font-semibold text-stone-900'>
                      <div>{row.entryName}</div>
                      {row.term === null && catKey === 'character' && (
                        <div className='text-[11px] font-normal text-stone-400'>
                          {t('bible.glossary.characterFallback', { name: row.entryName })}
                        </div>
                      )}
                    </td>
                    <td className='px-3 py-2.5'>
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${getCategoryBadgeStyle(row.category)}`}
                      >
                        {categoryLabel(row.category)}
                      </span>
                    </td>
                    <td className='px-3 py-2.5'>
                      {canEdit ? (
                        <div className='flex items-center gap-2'>
                          <input
                            type='text'
                            maxLength={MAX_TERM_LENGTH}
                            value={draft}
                            disabled={isBusy}
                            aria-label={t('bible.glossary.termInputAria', { name: row.entryName })}
                            placeholder={
                              catKey === 'character'
                                ? t('bible.glossary.characterPlaceholder', { name: row.entryName })
                                : t('bible.glossary.termPlaceholder')
                            }
                            onChange={(e) =>
                              setDrafts((prev) => ({ ...prev, [row.entryId]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (isImeComposing(e)) return;
                              if (e.key === 'Enter' && isDirty && !isBusy) {
                                e.preventDefault();
                                void handleSave(row);
                              } else if (e.key === 'Escape') {
                                clearDraft(row.entryId);
                              }
                            }}
                            className='w-full max-w-sm rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-orange-500 focus:outline-none'
                          />
                          {row.term === null && (
                            <Badge tone='warning' data-testid={`glossary-unset-${row.entryId}`}>
                              {t('bible.glossary.unset')}
                            </Badge>
                          )}
                        </div>
                      ) : row.term !== null ? (
                        <span className='font-medium text-stone-900'>{row.term}</span>
                      ) : (
                        <Badge tone='warning' data-testid={`glossary-unset-${row.entryId}`}>
                          {t('bible.glossary.unset')}
                        </Badge>
                      )}
                    </td>
                    {canEdit && (
                      <td className='px-3 py-2.5 text-right'>
                        <div className='inline-flex items-center justify-end gap-1'>
                          <Button
                            size='sm'
                            variant='primary'
                            disabled={isBusy || !isDirty}
                            data-testid={`glossary-save-${row.entryId}`}
                            onClick={() => void handleSave(row)}
                          >
                            {t('bible.glossary.save')}
                          </Button>
                          {row.term !== null && (
                            <Button
                              size='sm'
                              variant='ghost'
                              disabled={isBusy}
                              data-testid={`glossary-delete-${row.entryId}`}
                              aria-label={t('bible.glossary.deleteAria', { name: row.entryName })}
                              onClick={() => void handleDelete(row)}
                              leadingIcon={<Trash2 aria-hidden='true' />}
                            />
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
