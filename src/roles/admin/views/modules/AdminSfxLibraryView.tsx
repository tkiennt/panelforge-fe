import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { useDebounce } from '@/hooks/common/useDebounce';
import {
  SFX_CATEGORIES,
  SFX_SIZE_LEVELS,
  scriptOfLanguage,
  sfxLibraryKeys,
  sfxLibraryService,
  type SfxCategory,
  type SfxEntryDto,
  type SfxEntryRequest,
  type SfxSizeLevel,
  type SfxVariantRequest,
} from '@/services/sfxLibrary.service';
import { useFontCatalog } from '@/shared/features/lettering/SfxInput';
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminField,
  AdminModal,
  AdminPageHeader,
  AdminTableState,
  AdminToast,
} from '../components/AdminUi';
import { adminFieldClass, adminTable, useAdminToast } from '../components/adminUiStyles';

const KEY = 'admin.sfxLibrary';
const LANGUAGES = ['vi', 'en'] as const;

const errorMessage = (err: unknown, fallback: string) =>
  (isAxiosError(err) && (err.response?.data as { message?: string } | undefined)?.message) || fallback;

const isConflict = (err: unknown) => isAxiosError(err) && err.response?.status === 409;

const primaryText = (entry: SfxEntryDto, language: string) =>
  entry.variants.find((v) => v.language === language && v.isPrimary) ??
  entry.variants.find((v) => v.language === language);

const emptyVariant = (language: string, fontFamily: string, isPrimary: boolean): SfxVariantRequest => ({
  language,
  text: '',
  reading: '',
  meaning: '',
  isPrimary,
  fontFamily,
  sizeLevel: 'M',
});

/** Màn Admin quản lý kho SFX dùng chung (plan 14 §3.0): tìm, thêm, sửa cách viết, lưu trữ. */
export const AdminSfxLibraryView: React.FC = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { toast, show, clear } = useAdminToast();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<SfxCategory | ''>('');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<SfxEntryDto | 'new' | null>(null);
  const q = useDebounce(search.trim(), 250);

  const params = {
    q: q || undefined,
    category: category || undefined,
    includeArchived: showArchived,
    limit: 100,
  };
  const list = useQuery({
    queryKey: sfxLibraryKeys.search(params),
    queryFn: () => sfxLibraryService.search(params),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: sfxLibraryKeys.all });

  const archive = useMutation({
    mutationFn: (entry: SfxEntryDto) =>
      sfxLibraryService.setArchived(entry.id, !entry.isArchived, entry.version),
    onSuccess: (entry) => {
      show(t(`${KEY}.${entry.isArchived ? 'archived' : 'restored'}`, { key: entry.key }));
      void refresh();
    },
    onError: (err) => {
      show(
        isConflict(err) ? t(`${KEY}.conflict`) : errorMessage(err, t(`${KEY}.saveError`)),
        'error',
      );
      void refresh();
    },
  });

  const entries = list.data ?? [];

  return (
    <div className='space-y-5'>
      <AdminPageHeader
        title={t(`${KEY}.title`)}
        description={t(`${KEY}.description`)}
        actions={
          <AdminButton
            variant='primary'
            icon={<Plus className='h-4 w-4' aria-hidden />}
            onClick={() => setEditing('new')}
          >
            {t(`${KEY}.add`)}
          </AdminButton>
        }
      />

      <AdminCard>
        <div className='flex flex-wrap items-end gap-3 p-4'>
          <AdminField label={t(`${KEY}.search`)} htmlFor='sfx-admin-search' className='min-w-56 flex-1'>
            <input
              id='sfx-admin-search'
              className={adminFieldClass}
              value={search}
              placeholder={t(`${KEY}.searchPlaceholder`)}
              onChange={(e) => setSearch(e.target.value)}
            />
          </AdminField>
          <AdminField label={t(`${KEY}.category`)} htmlFor='sfx-admin-category' className='w-48'>
            <select
              id='sfx-admin-category'
              className={adminFieldClass}
              value={category}
              onChange={(e) => setCategory(e.target.value as SfxCategory | '')}
            >
              <option value=''>{t(`${KEY}.allCategories`)}</option>
              {SFX_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`${KEY}.categories.${c}`)}
                </option>
              ))}
            </select>
          </AdminField>
          <label className='flex min-h-11 items-center gap-2 text-sm text-admin-ink'>
            <input
              type='checkbox'
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            {t(`${KEY}.showArchived`)}
          </label>
        </div>

        <div className={adminTable.wrap}>
          <table className={adminTable.table}>
            <thead className={adminTable.thead}>
              <tr>
                <th className={adminTable.th}>{t(`${KEY}.columns.key`)}</th>
                <th className={adminTable.th}>{t(`${KEY}.columns.category`)}</th>
                <th className={adminTable.th}>{t(`${KEY}.columns.vi`)}</th>
                <th className={adminTable.th}>{t(`${KEY}.columns.en`)}</th>
                <th className={adminTable.th}>{t(`${KEY}.columns.intensity`)}</th>
                <th className={adminTable.th}>{t(`${KEY}.columns.status`)}</th>
                <th className={adminTable.th}>
                  <span className='sr-only'>{t(`${KEY}.columns.actions`)}</span>
                </th>
              </tr>
            </thead>
            <tbody className={adminTable.tbody}>
              {list.isPending && <AdminTableState colSpan={7} kind='loading' message={t(`${KEY}.loading`)} />}
              {list.isError && (
                <AdminTableState
                  colSpan={7}
                  kind='error'
                  message={t(`${KEY}.loadError`)}
                  action={
                    <AdminButton size='sm' onClick={() => void list.refetch()}>
                      {t(`${KEY}.retry`)}
                    </AdminButton>
                  }
                />
              )}
              {list.isSuccess && entries.length === 0 && (
                <AdminTableState colSpan={7} kind={q || category ? 'no-results' : 'empty'} message={t(`${KEY}.empty`)} />
              )}
              {entries.map((entry) => (
                <tr key={entry.id} className={adminTable.tr} data-testid={`sfx-admin-row-${entry.key}`}>
                  <td className={adminTable.td}>
                    <span className='font-mono text-xs'>{entry.key}</span>
                    {entry.usageNote && <p className='mt-0.5 text-xs text-admin-muted'>{entry.usageNote}</p>}
                  </td>
                  <td className={adminTable.td}>{t(`${KEY}.categories.${entry.category}`)}</td>
                  {LANGUAGES.map((lang) => {
                    const v = primaryText(entry, lang);
                    return (
                      <td key={lang} className={adminTable.td}>
                        {v ? (
                          <>
                            <span className='text-lg' style={{ fontFamily: v.fontFamily }}>
                              {v.text}
                            </span>
                            <p className='text-xs text-admin-muted'>
                              {v.fontFamily} · {v.sizeLevel}
                            </p>
                          </>
                        ) : (
                          <span className='text-xs text-admin-muted'>—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className={adminTable.td}>{t(`${KEY}.intensity.${entry.intensity}`)}</td>
                  <td className={adminTable.td}>
                    <AdminBadge tone={entry.isArchived ? 'neutral' : 'success'}>
                      {t(`${KEY}.${entry.isArchived ? 'statusArchived' : 'statusActive'}`)}
                    </AdminBadge>
                  </td>
                  <td className={adminTable.td}>
                    <div className='flex justify-end gap-1.5'>
                      <AdminButton
                        size='sm'
                        icon={<Pencil className='h-3.5 w-3.5' aria-hidden />}
                        onClick={() => setEditing(entry)}
                      >
                        {t(`${KEY}.edit`)}
                      </AdminButton>
                      <AdminButton
                        size='sm'
                        variant='ghost'
                        disabled={archive.isPending}
                        icon={
                          entry.isArchived ? (
                            <ArchiveRestore className='h-3.5 w-3.5' aria-hidden />
                          ) : (
                            <Archive className='h-3.5 w-3.5' aria-hidden />
                          )
                        }
                        onClick={() => archive.mutate(entry)}
                      >
                        {t(`${KEY}.${entry.isArchived ? 'restore' : 'archive'}`)}
                      </AdminButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminCard>

      {editing && (
        <SfxEntryEditor
          entry={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            show(t(`${KEY}.saved`, { key: saved.key }));
            void refresh();
          }}
        />
      )}
      <AdminToast toast={toast} onClose={clear} />
    </div>
  );
};

const SfxEntryEditor: React.FC<{
  entry: SfxEntryDto | null;
  onClose: () => void;
  onSaved: (entry: SfxEntryDto) => void;
}> = ({ entry, onClose, onSaved }) => {
  const { t } = useTranslation();
  const fonts = (useFontCatalog().data?.fonts ?? []).filter((f) => f.forSfx);
  const defaultFont = fonts[0]?.family ?? 'Bangers';
  const [key, setKey] = useState(entry?.key ?? '');
  const [category, setCategory] = useState<SfxCategory>(entry?.category ?? 'Impact');
  const [intensity, setIntensity] = useState(entry?.intensity ?? 2);
  const [usageNote, setUsageNote] = useState(entry?.usageNote ?? '');
  const [variants, setVariants] = useState<SfxVariantRequest[]>(
    entry
      ? entry.variants.map((v) => ({ ...v, reading: v.reading ?? '', meaning: v.meaning ?? '' }))
      : LANGUAGES.map((lang) => emptyVariant(lang, defaultFont, true)),
  );
  const [error, setError] = useState<string | null>(null);

  const setVariant = (index: number, patch: Partial<SfxVariantRequest>) =>
    setVariants((list) =>
      list.map((v, i) => {
        if (i === index) return { ...v, ...patch };
        // Mỗi ngôn ngữ một cách viết chính: chọn chính ở dòng này thì bỏ chính ở dòng cùng ngôn ngữ
        if (patch.isPrimary && v.language === list[index]?.language) return { ...v, isPrimary: false };
        return v;
      }),
    );

  const save = useMutation({
    mutationFn: () => {
      const req: SfxEntryRequest = {
        key: key.trim(),
        category,
        intensity,
        usageNote: usageNote.trim() || null,
        variants: variants.map((v) => ({
          ...v,
          text: v.text.trim(),
          reading: v.reading?.trim() || null,
          meaning: v.meaning?.trim() || null,
        })),
        expectedVersion: entry?.version,
      };
      return entry ? sfxLibraryService.update(entry.id, req) : sfxLibraryService.create(req);
    },
    onSuccess: onSaved,
    onError: (err) =>
      setError(
        isConflict(err) && entry
          ? t(`${KEY}.conflict`)
          : errorMessage(err, t(`${KEY}.saveError`)),
      ),
  });

  const fontsFor = (language: string) =>
    fonts.filter((f) => f.scripts.includes(scriptOfLanguage(language)));

  return (
    <AdminModal
      size='lg'
      title={entry ? t(`${KEY}.editTitle`, { key: entry.key }) : t(`${KEY}.addTitle`)}
      onClose={onClose}
      footer={
        <div className='flex justify-end gap-2'>
          <AdminButton variant='ghost' onClick={onClose}>
            {t(`${KEY}.cancel`)}
          </AdminButton>
          <AdminButton variant='primary' isLoading={save.isPending} onClick={() => save.mutate()}>
            {t(`${KEY}.save`)}
          </AdminButton>
        </div>
      }
    >
      <div className='space-y-4'>
        {error && (
          <p role='alert' className='rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700'>
            {error}
          </p>
        )}
        <div className='grid gap-3 sm:grid-cols-3'>
          <AdminField label={t(`${KEY}.fields.key`)} htmlFor='sfx-key' required hint={t(`${KEY}.fields.keyHint`)}>
            <input
              id='sfx-key'
              className={adminFieldClass}
              value={key}
              disabled={Boolean(entry)}
              maxLength={60}
              onChange={(e) => setKey(e.target.value)}
            />
          </AdminField>
          <AdminField label={t(`${KEY}.fields.category`)} htmlFor='sfx-category'>
            <select
              id='sfx-category'
              className={adminFieldClass}
              value={category}
              onChange={(e) => setCategory(e.target.value as SfxCategory)}
            >
              {SFX_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`${KEY}.categories.${c}`)}
                </option>
              ))}
            </select>
          </AdminField>
          <AdminField label={t(`${KEY}.fields.intensity`)} htmlFor='sfx-intensity'>
            <select
              id='sfx-intensity'
              className={adminFieldClass}
              value={intensity}
              onChange={(e) => setIntensity(Number(e.target.value))}
            >
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {t(`${KEY}.intensity.${n}`)}
                </option>
              ))}
            </select>
          </AdminField>
        </div>
        <AdminField label={t(`${KEY}.fields.usageNote`)} htmlFor='sfx-note'>
          <input
            id='sfx-note'
            className={adminFieldClass}
            value={usageNote}
            maxLength={300}
            onChange={(e) => setUsageNote(e.target.value)}
          />
        </AdminField>

        <div className='space-y-2'>
          <p className='text-sm font-semibold text-admin-ink'>{t(`${KEY}.fields.variants`)}</p>
          {variants.map((v, i) => (
            <div
              key={i}
              className='grid gap-2 rounded-xl border border-admin-line p-3 sm:grid-cols-6'
              data-testid={`sfx-variant-${i}`}
            >
              <select
                aria-label={t(`${KEY}.fields.language`)}
                className={adminFieldClass}
                value={v.language}
                onChange={(e) => setVariant(i, { language: e.target.value })}
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang.toUpperCase()}
                  </option>
                ))}
              </select>
              <input
                aria-label={t(`${KEY}.fields.text`)}
                placeholder={t(`${KEY}.fields.text`)}
                className={`${adminFieldClass} sm:col-span-2`}
                style={{ fontFamily: v.fontFamily }}
                maxLength={24}
                value={v.text}
                onChange={(e) => setVariant(i, { text: e.target.value })}
              />
              <select
                aria-label={t(`${KEY}.fields.font`)}
                className={adminFieldClass}
                value={v.fontFamily}
                onChange={(e) => setVariant(i, { fontFamily: e.target.value })}
              >
                {fontsFor(v.language).map((f) => (
                  <option key={f.family} value={f.family}>
                    {f.family}
                  </option>
                ))}
              </select>
              <select
                aria-label={t(`${KEY}.fields.size`)}
                className={adminFieldClass}
                value={v.sizeLevel}
                onChange={(e) => setVariant(i, { sizeLevel: e.target.value as SfxSizeLevel })}
              >
                {SFX_SIZE_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
              <div className='flex items-center justify-between gap-2'>
                <label className='flex items-center gap-1.5 text-xs text-admin-ink'>
                  <input
                    type='radio'
                    name={`sfx-primary-${v.language}`}
                    checked={v.isPrimary}
                    onChange={() => setVariant(i, { isPrimary: true })}
                  />
                  {t(`${KEY}.fields.primary`)}
                </label>
                <AdminButton
                  size='icon'
                  variant='ghost'
                  aria-label={t(`${KEY}.removeVariant`)}
                  disabled={variants.length <= 1}
                  onClick={() => setVariants((list) => list.filter((_, j) => j !== i))}
                  icon={<Trash2 className='h-4 w-4' aria-hidden />}
                />
              </div>
              <input
                aria-label={t(`${KEY}.fields.reading`)}
                placeholder={t(`${KEY}.fields.reading`)}
                className={`${adminFieldClass} sm:col-span-2`}
                maxLength={60}
                value={v.reading ?? ''}
                onChange={(e) => setVariant(i, { reading: e.target.value })}
              />
              <input
                aria-label={t(`${KEY}.fields.meaning`)}
                placeholder={t(`${KEY}.fields.meaning`)}
                className={`${adminFieldClass} sm:col-span-4`}
                maxLength={120}
                value={v.meaning ?? ''}
                onChange={(e) => setVariant(i, { meaning: e.target.value })}
              />
            </div>
          ))}
          <AdminButton
            size='sm'
            icon={<Plus className='h-3.5 w-3.5' aria-hidden />}
            onClick={() =>
              setVariants((list) => [
                ...list,
                emptyVariant('vi', defaultFont, !list.some((v) => v.language === 'vi')),
              ])
            }
          >
            {t(`${KEY}.addVariant`)}
          </AdminButton>
        </div>
      </div>
    </AdminModal>
  );
};
