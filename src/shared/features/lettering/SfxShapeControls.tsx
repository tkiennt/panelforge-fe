import React from 'react';
import { Waves } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { TextStyleDto } from '@/services/element.service';
import { SFX_WARPS } from '@/shared/lib/lettering/sfxWarp';

type NumKey = 'warpAmount' | 'skew' | 'taper' | 'letterSpacing' | 'outerStrokeWidth';

const SLIDERS: { key: NumKey; min: number; max: number; step: number }[] = [
  { key: 'warpAmount', min: -1, max: 1, step: 0.05 },
  { key: 'skew', min: -30, max: 30, step: 1 },
  { key: 'taper', min: -1, max: 1, step: 0.05 },
  { key: 'letterSpacing', min: -0.1, max: 0.5, step: 0.01 },
  { key: 'outerStrokeWidth', min: 0, max: 16, step: 1 },
];

/**
 * Dáng chữ SFX (plan 14 §3.1, TASK-14.5): dáng, độ cong, nghiêng, to dần, giãn chữ, viền ngoài, chữ rỗng ruột.
 * Thanh trượt chỉ lưu khi thả tay để không bắn một event mỗi bước kéo.
 */
export const SfxShapeControls: React.FC<{
  style: TextStyleDto;
  disabled?: boolean;
  onChangeStyle: (patch: Partial<TextStyleDto>) => void;
}> = ({ style, disabled = false, onChangeStyle }) => {
  const { t } = useTranslation('artist');
  const [draft, setDraft] = React.useState<Partial<Record<NumKey, number>>>({});
  const value = (k: NumKey) => draft[k] ?? style[k] ?? 0;
  const commit = (k: NumKey) => {
    if (draft[k] === undefined) return;
    const next = draft[k] || null;
    if (k === 'warpAmount' && next && (!style.warp || style.warp === 'none')) {
      onChangeStyle({ warp: 'arc', warpAmount: next });
    } else {
      onChangeStyle({ [k]: next });
    }
    setDraft((d) => ({ ...d, [k]: undefined }));
  };
  const hollow = style.textOpacity === 0;
  const hasStroke = !!(style.strokeWidth || style.outerStrokeWidth);

  return (
    <section className='space-y-2' data-testid='lettering-sfx-shape'>
      <h4 className='text-xs font-semibold text-studio-ink flex items-center gap-1.5'>
        <Waves className='w-3.5 h-3.5' aria-hidden='true' /> {t('letteringProperty.sfxShape.title')}
      </h4>
      <fieldset disabled={disabled} className='space-y-2 border-0 p-0 m-0 min-w-0'>
        <select
          aria-label={t('letteringProperty.sfxShape.warp')}
          data-testid='lettering-sfx-warp'
          value={style.warp ?? 'none'}
          onChange={(e) => {
            const warp = e.target.value as TextStyleDto['warp'];
            onChangeStyle(
              warp === 'none'
                ? { warp: null, warpAmount: null }
                : { warp, warpAmount: style.warpAmount || 0.5 },
            );
          }}
          className='w-full h-9 max-sm:min-h-10 px-2 rounded-none border border-studio-line-soft bg-studio-paper-pure text-xs focus:outline-none focus:border-studio-accent cursor-pointer disabled:opacity-50'
        >
          {SFX_WARPS.map((w) => (
            <option key={w} value={w}>
              {t(`letteringProperty.sfxShape.warps.${w}`)}
            </option>
          ))}
        </select>
        {SLIDERS.map((s) => (
          <label
            key={s.key}
            className='grid grid-cols-[6rem_1fr_2.5rem] items-center gap-2 text-xs text-studio-ink-muted'
          >
            {t(`letteringProperty.sfxShape.${s.key}`)}
            <input
              type='range'
              data-testid={`lettering-sfx-${s.key}`}
              min={s.min}
              max={s.max}
              step={s.step}
              value={value(s.key)}
              onChange={(e) => setDraft((d) => ({ ...d, [s.key]: Number(e.target.value) }))}
              onPointerUp={() => commit(s.key)}
              onKeyUp={() => commit(s.key)}
              onBlur={() => commit(s.key)}
              className='max-sm:min-h-10 accent-studio-accent cursor-pointer'
            />
            <span className='text-right tabular-nums text-studio-ink-subtle'>{value(s.key)}</span>
          </label>
        ))}
        <div className='flex items-center gap-2'>
          <label className='flex flex-1 items-center justify-between gap-1 rounded-none border border-studio-line-soft px-2 py-1 text-xs text-studio-ink-muted'>
            {t('letteringProperty.sfxShape.outerStrokeColor')}
            <input
              type='color'
              data-testid='lettering-sfx-outer-color'
              value={
                // Màu dữ liệu truyện, không thuộc bộ UI.
                style.outerStrokeColor ?? '#000000'
              }
              onChange={(e) =>
                onChangeStyle({
                  outerStrokeColor: e.target.value.toUpperCase(),
                  outerStrokeWidth: style.outerStrokeWidth || 4,
                })
              }
              className='w-6 h-6 max-sm:size-10 p-0 border-0 bg-transparent cursor-pointer'
            />
          </label>
          <label
            className='flex min-h-10 items-center gap-1.5 text-xs text-studio-ink-muted'
            title={hasStroke ? undefined : t('letteringProperty.sfxShape.hollowNeedsStroke')}
          >
            <input
              type='checkbox'
              data-testid='lettering-sfx-hollow'
              checked={hollow}
              disabled={disabled || (!hollow && !hasStroke)}
              onChange={(e) => onChangeStyle({ textOpacity: e.target.checked ? 0 : null })}
              className='accent-studio-accent'
            />
            {t('letteringProperty.sfxShape.hollow')}
          </label>
        </div>
      </fieldset>
    </section>
  );
};
