import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type {
  EditionBalloonRequestItem,
  TranslationWorkspacePageDto,
  TranslationElementDto,
} from '@/services/chapter-edition.service';
import { Button } from '@/shared/ui/Button';
import { Field, Textarea } from '@/shared/ui/Field';

/** Một bóng Editor có thể chỉ ra: bóng lớp bản dịch (`el:`) hoặc bóng gốc chưa có bản dịch (`src:`). */
export interface PickableBalloon {
  key: string;
  number: number;
  elementId?: string;
  sourceElementId?: string;
  sourceText: string;
  targetText: string;
  untranslated: boolean;
}

export const translationBalloonKey = (elementId: string) => `el:${elementId}`;
export const sourceBalloonKey = (sourceElementId: string) => `src:${sourceElementId}`;

// A blank translation row has an ID for review, but no translated text.
export const hasTranslatedText = (row: Pick<TranslationElementDto, 'text'> | undefined) =>
  Boolean(row?.text?.trim());

/** Danh sách bóng theo thứ tự bóng gốc, rồi các bóng chỉ có ở bản dịch. */
export function pickableBalloons(page: TranslationWorkspacePageDto): PickableBalloon[] {
  const list: PickableBalloon[] = [];
  const usedElements = new Set<string>();
  page.sourceElements.forEach((src) => {
    const translated = page.elements.find((el) => el.sourceElementId === src.elementId);
    if (translated) usedElements.add(translated.elementId);
    list.push({
      key: translated
        ? translationBalloonKey(translated.elementId)
        : sourceBalloonKey(src.elementId),
      number: list.length + 1,
      elementId: translated?.elementId,
      sourceElementId: translated ? undefined : src.elementId,
      sourceText: src.text ?? '',
      targetText: translated?.text ?? '',
      untranslated: !hasTranslatedText(translated),
    });
  });
  page.elements
    .filter((el) => !usedElements.has(el.elementId))
    .forEach((el) =>
      list.push({
        key: translationBalloonKey(el.elementId),
        number: list.length + 1,
        elementId: el.elementId,
        sourceText: el.sourceText ?? '',
        targetText: el.text ?? '',
        untranslated: !hasTranslatedText(el),
      }),
    );
  return list;
}

/** Bóng đã chọn → nhận xét (có thể rỗng khi chưa viết). */
export type BalloonPicks = Record<string, string>;

export function balloonRequestItems(
  page: TranslationWorkspacePageDto,
  picks: BalloonPicks,
): EditionBalloonRequestItem[] {
  return pickableBalloons(page)
    .filter((b) => b.key in picks)
    .map((b) => ({
      pageId: page.pageId,
      elementId: b.elementId ?? null,
      sourceElementId: b.sourceElementId ?? null,
      comment: picks[b.key].trim(),
    }));
}

export interface TranslationBalloonFixFormProps {
  page: TranslationWorkspacePageDto;
  picks: BalloonPicks;
  onPicksChange: (picks: BalloonPicks) => void;
  overallComment: string;
  onOverallCommentChange: (value: string) => void;
  busy: boolean;
  onSend: (balloons: EditionBalloonRequestItem[]) => void;
}

/** IMP-8.5: Editor chọn bóng cần sửa trên trang dịch, mỗi bóng một nhận xét; nhận xét chung tuỳ chọn. */
export const TranslationBalloonFixForm: React.FC<TranslationBalloonFixFormProps> = ({
  page,
  picks,
  onPicksChange,
  overallComment,
  onOverallCommentChange,
  busy,
  onSend,
}) => {
  const { t } = useTranslation();
  const balloons = pickableBalloons(page);
  const pickedCount = Object.keys(picks).length;
  const missingComments = Object.values(picks).filter((c) => !c.trim()).length;
  const blocker =
    pickedCount === 0
      ? t('production.translationsTab.balloonFix.pickAtLeastOne')
      : missingComments > 0
        ? t('production.translationsTab.balloonFix.missingComments', { count: missingComments })
        : null;
  const blockerId = `balloon-fix-blocker-${page.pageId}`;

  const toggle = (key: string) => {
    const next = { ...picks };
    if (key in next) delete next[key];
    else next[key] = '';
    onPicksChange(next);
  };

  return (
    <div className='space-y-2.5' data-testid='translation-balloon-fix'>
      <p className='text-xs text-studio-ink-subtle'>
        {t('production.translationsTab.balloonFix.hint')}
      </p>
      <ul className='space-y-1.5'>
        {balloons.map((b) => {
          const picked = b.key in picks;
          const label = t('production.translationsTab.balloonFix.balloonLabel', { n: b.number });
          return (
            <li
              key={b.key}
              className={cn(
                'border-b border-studio-line-soft py-3',
                picked
                  ? 'border-studio-danger/30 bg-studio-danger-soft'
                  : 'border-studio-line-soft',
              )}
            >
              <label className='flex min-h-10 cursor-pointer items-start gap-2 text-xs'>
                <input
                  type='checkbox'
                  checked={picked}
                  onChange={() => toggle(b.key)}
                  className='mt-0.5 h-4 w-4 accent-studio-danger'
                  aria-label={label}
                />
                <span className='min-w-0 flex-1 space-y-0.5'>
                  <span className='block font-semibold text-studio-ink'>
                    {label}
                    {b.untranslated && (
                      <span className='ml-1.5 font-normal text-studio-danger'>
                        {t('production.translationsTab.balloonFix.untranslated')}
                      </span>
                    )}
                  </span>
                  {b.sourceText && (
                    <span className='block truncate text-studio-ink-subtle'>{b.sourceText}</span>
                  )}
                  {!b.untranslated && (
                    <span className='block truncate text-studio-ink'>{b.targetText}</span>
                  )}
                </span>
              </label>
              {picked && (
                <Textarea
                  rows={2}
                  value={picks[b.key]}
                  onChange={(e) => onPicksChange({ ...picks, [b.key]: e.target.value })}
                  placeholder={t('production.translationsTab.balloonFix.commentPlaceholder')}
                  aria-label={t('production.translationsTab.balloonFix.commentFor', {
                    n: b.number,
                  })}
                  aria-invalid={!picks[b.key].trim()}
                  className='mt-2 text-xs'
                />
              )}
            </li>
          );
        })}
      </ul>
      <Field label={t('production.translationsTab.balloonFix.overallLabel')}>
        <Textarea
          rows={2}
          value={overallComment}
          onChange={(e) => onOverallCommentChange(e.target.value)}
          placeholder={t('production.translationsTab.balloonFix.overallPlaceholder')}
          className='text-xs'
        />
      </Field>
      {blocker && (
        <p id={blockerId} className='text-xs text-studio-warning'>
          {blocker}
        </p>
      )}
      <Button
        size='sm'
        variant='danger'
        className='w-full'
        disabled={busy || blocker !== null}
        aria-describedby={blocker ? blockerId : undefined}
        onClick={() => onSend(balloonRequestItems(page, picks))}
      >
        {pickedCount > 0
          ? t('production.translationsTab.balloonFix.sendWithCount', { count: pickedCount })
          : t('production.translationsTab.sendFix')}
      </Button>
    </div>
  );
};
