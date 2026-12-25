// src/shared/features/script-versions/ScriptVersionDiff.tsx
/**
 * So sánh hai phiên bản kịch bản theo từng dòng: dòng thêm viền xanh, dòng bỏ viền đỏ gạch ngang,
 * phần không đổi được ẩn. Mỗi phiên bản ghi rõ đã gửi duyệt hay mới lưu; có thể so với "bản đang viết".
 */
import React, { useEffect, useMemo, useState } from 'react';

import { useTranslation } from '@/lib/i18n';
import {
  chapterService,
  type ScriptVersionRow,
  type ScriptVersionSummaryDto,
} from '@/services/chapter.service';
import {
  diffRows,
  diffStats,
  toHunks,
  EMPTY_BASE,
  WORKING_COPY,
  type RowLabels,
} from './versionDiff';
import { Spinner } from '@/shared/ui';

export interface ScriptVersionDiffProps {
  chapterId: string;
  /** Bản gốc mặc định (cũ hơn). null = phiên bản trước bản "to", hoặc trống nếu không có. */
  defaultFromId?: string | null;
  /** Bản mới mặc định. null = phiên bản mới nhất; `working` = bản đang viết. */
  defaultToId?: string | null;
  /** Cho chọn "Bản đang viết" (Writer). */
  allowWorkingCopy?: boolean;
  /** Ẩn hai ô chọn bản khi màn gọi đã có bộ chọn riêng (so theo defaultFromId / defaultToId). */
  hideSelectors?: boolean;
  /** Giữ nguyên bản đang xem, chỉ cho đổi bản để so; luôn so từ bản cũ sang bản mới. */
  lockTo?: boolean;
}

export const ScriptVersionDiff: React.FC<ScriptVersionDiffProps> = ({
  chapterId,
  defaultFromId = null,
  defaultToId = null,
  allowWorkingCopy = false,
  hideSelectors = false,
  lockTo = false,
}) => {
  const { t, lang } = useTranslation('production');
  const [versions, setVersions] = useState<ScriptVersionSummaryDto[] | null>(null);
  const [fromId, setFromId] = useState<string>('');
  const [toId, setToId] = useState<string>('');
  const [fromRows, setFromRows] = useState<ScriptVersionRow[] | null>(null);
  const [toRows, setToRows] = useState<ScriptVersionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const labels: RowLabels = useMemo(
    () => ({
      page: (n) => t('scriptStudio.versions.rowPage', { n }),
      panel: (n) => t('scriptStudio.gn.panel', { n }),
      caption: t('scriptStudio.gn.caption'),
      sfx: t('scriptStudio.gn.sfx'),
      thought: t('scriptStudio.versions.rowThought'),
    }),
    [t],
  );

  // Danh sách phiên bản + chọn mặc định
  useEffect(() => {
    let cancelled = false;
    setError(null);
    chapterService
      .getScriptVersions(chapterId)
      .then((list) => {
        if (cancelled) return;
        setVersions(list);
        const to = defaultToId ?? list[0]?.id ?? (allowWorkingCopy ? WORKING_COPY : '');
        setToId(to);
        if (defaultFromId) {
          setFromId(defaultFromId);
        } else {
          const toIdx = list.findIndex((v) => v.id === to);
          const base = to === WORKING_COPY ? list[0] : toIdx >= 0 ? list[toIdx + 1] : undefined;
          setFromId(base?.id ?? EMPTY_BASE);
        }
      })
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [chapterId, defaultFromId, defaultToId, allowWorkingCopy]);

  // Nạp hàng của một lựa chọn
  const loadRows = async (id: string): Promise<ScriptVersionRow[]> => {
    if (!id || id === EMPTY_BASE) return [];
    if (id === WORKING_COPY) return (await chapterService.getScriptWorkingCopy(chapterId)).rows;
    return (await chapterService.getScriptVersion(chapterId, id)).rows;
  };

  useEffect(() => {
    if (!fromId) return;
    let cancelled = false;
    setFromRows(null);
    loadRows(fromId)
      .then((rows) => !cancelled && setFromRows(rows))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId, fromId]);

  useEffect(() => {
    if (!toId) return;
    let cancelled = false;
    setToRows(null);
    loadRows(toId)
      .then((rows) => !cancelled && setToRows(rows))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId, toId]);

  const ageOf = (id: string) =>
    id === EMPTY_BASE
      ? -1
      : id === WORKING_COPY
        ? Infinity
        : (versions?.find((v) => v.id === id)?.versionNumber ?? 0);
  const nameOf = (id: string) =>
    id === WORKING_COPY
      ? t('scriptStudio.versions.draft')
      : `v${versions?.find((v) => v.id === id)?.versionNumber ?? ''}`;
  const swapped = lockTo && ageOf(fromId) > ageOf(toId);
  // Bản đầu tiên không có gì để so: hiện nguyên nội dung, không tô xanh cả bản.
  const plain = lockTo && fromId === EMPTY_BASE;
  const compareOptions = versions?.filter((v) => v.id !== toId) ?? [];

  const diff = useMemo(
    () =>
      fromRows && toRows
        ? swapped
          ? diffRows(toRows, fromRows, labels)
          : diffRows(fromRows, toRows, labels)
        : null,
    [fromRows, toRows, labels, swapped],
  );
  const hunks = useMemo(() => (diff ? toHunks(diff) : []), [diff]);
  const stats = diff ? diffStats(diff) : null;

  const dateFormat = (iso: string) =>
    new Date(iso).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-GB', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  const optionLabel = (v: ScriptVersionSummaryDto) =>
    `v${v.versionNumber} · ${v.submittedAt ? t('scriptStudio.versions.pushed') : t('scriptStudio.versions.committed')} · ${dateFormat(v.createdAt)}`;

  if (error) return <p className='p-4 text-xs text-studio-danger'>{error}</p>;
  if (!versions)
    return (
      <div className='flex items-center gap-2 p-4 text-xs text-studio-ink-subtle'>
        <Spinner size='sm' tone='current' /> {t('scriptStudio.versions.loading')}
      </div>
    );
  if (versions.length === 0 && !allowWorkingCopy)
    return <p className='p-4 text-xs text-studio-ink-subtle'>{t('scriptStudio.versions.none')}</p>;

  const selectCls =
    'min-w-0 flex-1 rounded-md border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-xs text-studio-ink';

  return (
    <div className='flex min-h-0 flex-1 flex-col' data-testid='script-version-diff'>
      {lockTo && (compareOptions.length > 0 || allowWorkingCopy) && (
        <div className='flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-studio-line-soft px-5 py-3 text-xs'>
          <label className='flex min-w-0 flex-1 items-center gap-3 max-sm:basis-full'>
            <span className='shrink-0 text-studio-ink-muted'>
              {t('scriptStudio.versions.from')}
            </span>
            <select
              data-testid='version-compare-with'
              className='focus-ring h-9 min-w-0 flex-1 cursor-pointer border border-studio-line-control bg-studio-paper-pure px-3 text-xs text-studio-ink'
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
            >
              {plain && (
                <option value={EMPTY_BASE}>{t('scriptStudio.versions.pickCompare')}</option>
              )}
              {allowWorkingCopy && toId !== WORKING_COPY && (
                <option value={WORKING_COPY}>{t('scriptStudio.versions.draft')}</option>
              )}
              {compareOptions.map((v) => (
                <option key={v.id} value={v.id}>
                  {optionLabel(v)}
                </option>
              ))}
            </select>
          </label>
          {stats && !plain && (
            <span className='shrink-0 tabular-nums text-studio-ink-muted'>
              {`${nameOf(swapped ? toId : fromId)} → ${nameOf(swapped ? fromId : toId)}`}
              {stats.added > 0 && (
                <span className='ml-3 font-semibold text-studio-success'>
                  {t('scriptStudio.versions.addedCount', { count: stats.added })}
                </span>
              )}
              {stats.removed > 0 && (
                <span className='ml-3 font-semibold text-studio-danger'>
                  {t('scriptStudio.versions.removedCount', { count: stats.removed })}
                </span>
              )}
            </span>
          )}
        </div>
      )}
      {!lockTo && (
        <div className='flex flex-wrap items-center gap-2 border-b border-studio-line-soft px-3 py-2 text-xs'>
          {!hideSelectors && (
            <>
              <label className='flex min-w-0 flex-1 items-center gap-1.5'>
                <span className='shrink-0 text-studio-ink-subtle'>
                  {t('scriptStudio.versions.from')}
                </span>
                <select
                  className={selectCls}
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                >
                  <option value={EMPTY_BASE}>{t('scriptStudio.versions.emptyBase')}</option>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {optionLabel(v)}
                    </option>
                  ))}
                </select>
              </label>
              <label className='flex min-w-0 flex-1 items-center gap-1.5'>
                <span className='shrink-0 text-studio-ink-subtle'>
                  {t('scriptStudio.versions.to')}
                </span>
                <select
                  className={selectCls}
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                >
                  {allowWorkingCopy && (
                    <option value={WORKING_COPY}>{t('scriptStudio.versions.working')}</option>
                  )}
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {optionLabel(v)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {stats && (
            <span className='shrink-0 tabular-nums'>
              <span className='text-studio-success'>
                {t('scriptStudio.versions.addedCount', { count: stats.added })}
              </span>
              {' · '}
              <span className='text-studio-danger'>
                {t('scriptStudio.versions.removedCount', { count: stats.removed })}
              </span>
            </span>
          )}
        </div>
      )}

      <div className={`min-h-0 flex-1 overflow-auto text-xs leading-5 ${lockTo ? 'py-3' : ''}`}>
        {!diff ? (
          <div className='flex items-center gap-2 p-4 text-xs text-studio-ink-subtle'>
            <Spinner size='sm' tone='current' /> {t('scriptStudio.versions.loading')}
          </div>
        ) : hunks.length === 0 ? (
          <p className='p-4 text-xs text-studio-ink-subtle'>
            {t('scriptStudio.versions.noChanges')}
          </p>
        ) : (
          hunks.map((h, hi) => (
            <div key={hi}>
              {hi > 0 && (
                <div className='border-y border-dashed border-studio-line-soft bg-studio-hover px-3 py-0.5 text-center text-studio-ink-subtle'>
                  {t('scriptStudio.versions.unchangedGap')}
                </div>
              )}
              <ul>
                {h.lines.map((l, li) => {
                  const tone = plain
                    ? 'border-l-transparent'
                    : l.kind === 'add'
                      ? 'border-l-emerald-500 bg-studio-mint-soft'
                      : l.kind === 'del'
                        ? 'border-l-studio-danger bg-studio-danger-soft text-studio-ink-subtle line-through decoration-rose-300'
                        : 'border-l-transparent';
                  return (
                    <li
                      key={li}
                      className={`whitespace-pre-wrap break-words border-l-4 py-0.5 ${lockTo ? 'px-4' : 'px-3'} ${tone} ${
                        l.rowType === 'page' || l.rowType === 'panel'
                          ? 'font-bold text-studio-ink'
                          : 'text-studio-ink'
                      }`}
                    >
                      {!plain && l.kind !== 'context' && (
                        <span className='sr-only'>
                          {l.kind === 'add'
                            ? t('scriptStudio.versions.addedLine')
                            : t('scriptStudio.versions.removedLine')}
                        </span>
                      )}
                      {l.text}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
