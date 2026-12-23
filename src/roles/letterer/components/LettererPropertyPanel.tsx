import React, { useEffect, useState } from 'react';
import { Compass, ShieldAlert, TriangleAlert, Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ElementSnapshotDto, TextStyleDto } from '@/services/element.service';
import type { KeepOutZone } from '@/shared/lib/lettering/keepOutZones';
import { Button } from '@/shared/ui/Button';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import {
  BALLOON_SHAPES,
  appearanceFromStyle,
  resolveAppearance,
} from '@/shared/utils/balloonRender';
import {
  SFX_COLORS,
  SFX_OUTLINE,
  TEXT_FONTS,
  resolveTextStyle,
  type SfxColorKey,
} from '@/shared/utils/textStyle';
import { BALLOON_TYPE_LABELS } from '@/shared/features/lettering/letteringScript';
import { BalloonTextEditor } from '@/shared/features/lettering/BalloonTextEditor';
import { LetteringAiShorten } from '@/shared/features/lettering/LetteringAiShorten';
import { SfxInput } from '@/shared/features/lettering/SfxInput';
import { SfxShapeControls } from '@/shared/features/lettering/SfxShapeControls';
import { SFX_EDGE_GAP_PX } from '@/shared/lib/lettering/sfxEdge';
import type { ScriptLineItem } from '@/shared/features/lettering/types';
import { FontSizeStepper, optionButton as OPTION_BTN } from './letteringControls';

export type PanelSide = 'left' | 'center' | 'right';
export type PanelEdge = 'top' | 'bottom';

const PANEL_SPOTS: ReadonlyArray<{ key: string; side: PanelSide; edge: PanelEdge }> = [
  { key: 'topLeft', side: 'left', edge: 'top' },
  { key: 'topCenter', side: 'center', edge: 'top' },
  { key: 'topRight', side: 'right', edge: 'top' },
  { key: 'bottomLeft', side: 'left', edge: 'bottom' },
  { key: 'bottomCenter', side: 'center', edge: 'bottom' },
  { key: 'bottomRight', side: 'right', edge: 'bottom' },
];

export interface LettererPropertyPanelProps {
  element: ElementSnapshotDto;
  scriptLine?: ScriptLineItem;
  originalLang: string;
  readOnly: boolean;
  canUseAiShorten: boolean;
  seriesId: string;
  pageId: string;
  /** Chiều cao trang (px), để quy bậc cỡ SFX S/M/L/XL ra px. */
  pageHeight?: number;
  keepOutCollision: KeepOutZone | null;
  /** SFX cách mép khung 0 < d < 6px (px), null = không cảnh báo. Chỉ nhắc, không chặn nộp. */
  sfxEdgeGap?: number | null;
  onCommitText: (text: string) => void;
  onSyncScriptText: () => Promise<void> | void;
  onChangeStyle: (patch: Partial<TextStyleDto>) => void;
  onRotate: (degrees: number) => void;
  onPlaceInPanel: (side: PanelSide, edge: PanelEdge) => void;
  onDelete: () => void;
  onSuggestPosition: () => void;
  onReloadPage: () => Promise<void> | void;
  /** Áp font (hoặc cả kiểu) của SFX này cho mọi SFX khác trên trang; trả số đã áp. */
  onApplySfxToPage?: (scope: 'font' | 'style') => Promise<SfxBulkResult>;
}

export interface SfxBulkResult {
  applied: number;
  total: number;
  stopped: 'conflict' | 'error' | null;
}

const SFX_MAX_TILT = 45;
const SFX_TILT_STEP = 5;
/** AI rút gọn chỉ hiện cho câu dài hơn ngưỡng này (LETTERER_SPEC §4.2). */
const AI_SHORTEN_MIN_CHARS = 20;
const shortenTarget = (len: number) => Math.round(len * 0.7);

const FIELD_LABEL = 'block text-xs font-semibold text-studio-ink-muted';

const sfxColorKey = (color: string | undefined): SfxColorKey | null => {
  const hit = (Object.keys(SFX_COLORS) as SfxColorKey[]).find(
    (key) => SFX_COLORS[key].toLowerCase() === (color ?? '').toLowerCase(),
  );
  return hit ?? null;
};

/**
 * Thuộc tính của bóng đang chọn. Loại bóng, cỡ chữ, đậm và nghiêng của bóng thoại nằm ở
 * `BalloonFloatingToolbar` cạnh bóng; SFX chỉnh hết ở đây.
 */
export const LettererPropertyPanel: React.FC<LettererPropertyPanelProps> = ({
  element,
  scriptLine,
  originalLang,
  readOnly,
  canUseAiShorten,
  seriesId,
  pageId,
  pageHeight = 1800,
  keepOutCollision,
  sfxEdgeGap = null,
  onCommitText,
  onSyncScriptText,
  onChangeStyle,
  onRotate,
  onPlaceInPanel,
  onDelete,
  onSuggestPosition,
  onReloadPage,
  onApplySfxToPage,
}) => {
  const { t } = useTranslation();
  const [isSyncing, setIsSyncing] = useState(false);
  const [bulk, setBulk] = useState<{ busy: boolean; result: SfxBulkResult | null }>({
    busy: false,
    result: null,
  });
  useEffect(() => setBulk({ busy: false, result: null }), [element.elementId]);
  const applyToPage = async (scope: 'font' | 'style') => {
    if (!onApplySfxToPage) return;
    setBulk({ busy: true, result: null });
    const result = await onApplySfxToPage(scope);
    setBulk({ busy: false, result });
  };
  const savedTilt = Math.round(element.rotation ?? 0);
  const [tiltDraft, setTiltDraft] = useState(savedTilt);
  useEffect(() => setTiltDraft(savedTilt), [savedTilt, element.elementId]);
  const commitTilt = () => {
    if (tiltDraft !== savedTilt) onRotate(tiltDraft);
  };
  const isSfx = element.elementType.toUpperCase().includes('SOUND');
  const appearance = resolveAppearance(element.elementType, appearanceFromStyle(element.style));
  const text = resolveTextStyle(element);
  const align = text.align ?? 'center';
  const scriptText = element.currentLineText ?? scriptLine?.dialogueText ?? null;
  const bubbleText = (element.renderedText || element.content || '').trim();
  const diverges = !element.scriptLineId || scriptText == null || bubbleText !== scriptText.trim();
  const hasOutline = Boolean(text.strokeColor && text.strokeWidth);
  const title = isSfx
    ? t('shared.lettering.scriptKinds.sfx')
    : element.scriptLineId
      ? scriptLine?.characterName || t('artist.letteringProperty.narratorFallback', 'Dẫn truyện')
      : (BALLOON_TYPE_LABELS[element.elementType] ?? t('production.lettererProps.title'));

  const syncScript = async () => {
    setIsSyncing(true);
    try {
      await onSyncScriptText();
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <section
      data-testid='lettering-property-panel'
      aria-label={t('production.lettererProps.title', 'Thuộc tính thoại')}
      className='space-y-4 p-4'
    >
      <header
        data-testid='lettering-property-script'
        className='flex flex-wrap items-center justify-between gap-2'
      >
        <h3 className='min-w-0 text-sm font-bold break-words text-studio-ink'>
          {scriptLine?.panelNumber != null
            ? t('production.lettererProps.inPanel', {
                name: title,
                panel: scriptLine.panelNumber,
              })
            : title}
        </h3>
        {!element.scriptLineId ? (
          <span className='text-xs text-studio-ink-subtle'>
            {t('production.lettererProps.unlinked')}
          </span>
        ) : (
          !diverges &&
          !element.isStale && (
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 text-xs font-medium',
                toneTokens.ok.chip,
              )}
            >
              {t('production.lettererProps.matched')}
            </span>
          )
        )}
      </header>

      {element.isStale && (
        <div
          data-testid='lettering-stale-diff'
          className='space-y-2 rounded-xl border border-studio-warning-line bg-studio-warning-soft p-3 text-xs text-studio-ink'
        >
          <p className='text-sm font-semibold'>{t('production.lettererProps.staleTitle')}</p>
          <div>
            <p className='text-studio-ink-muted'>{t('production.lettererProps.staleOldLabel')}</p>
            <p className={cn('line-through', toneTokens.bad.text)}>{bubbleText || '—'}</p>
          </div>
          <div>
            <p className='text-studio-ink-muted'>{t('production.lettererProps.staleNewLabel')}</p>
            <p className={toneTokens.ok.text}>{scriptText ?? '—'}</p>
          </div>
          {!readOnly && (
            <Button
              size='sm'
              variant='primary'
              data-testid='lettering-sync-script-btn'
              loading={isSyncing}
              onClick={() => void syncScript()}
            >
              {t('production.lettererProps.sync')}
            </Button>
          )}
        </div>
      )}

      {keepOutCollision && (
        <div
          data-testid='keepout-callout'
          className={cn('space-y-2 rounded-lg border px-3 py-2 text-xs', toneTokens.bad.chip)}
        >
          <p className='flex items-center gap-1.5 font-semibold'>
            <ShieldAlert className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
            {t(
              'production.lettererProps.keepOut',
              {
                label:
                  keepOutCollision.label ||
                  t('artist.letteringProperty.keepOut.defaultTarget', 'vùng cấm'),
              },
              `Bóng đè vùng cấm: ${keepOutCollision.label ?? ''}`,
            )}
          </p>
          {!readOnly && (
            <Button
              size='sm'
              variant='secondary'
              data-testid='suggest-position-btn-collision'
              leadingIcon={<Compass className='h-3.5 w-3.5' aria-hidden='true' />}
              onClick={onSuggestPosition}
            >
              {t('production.lettererDesk.suggestPosition', 'Gợi ý vị trí thoáng')}
            </Button>
          )}
        </div>
      )}

      {sfxEdgeGap != null && (
        <p
          data-testid='sfx-edge-callout'
          role='status'
          className={cn(
            'flex items-start gap-1.5 rounded-lg border px-3 py-2 text-xs',
            toneTokens.warn.chip,
          )}
        >
          <TriangleAlert className='mt-0.5 h-3.5 w-3.5 shrink-0' aria-hidden='true' />
          {t('production.lettererProps.sfxNearEdge', {
            gap: Math.round(sfxEdgeGap * 10) / 10,
            min: SFX_EDGE_GAP_PX,
          })}
        </p>
      )}

      {!element.isStale && !isSfx && (
        <BalloonTextEditor
          key={`${element.elementId}-${element.version}`}
          element={element}
          isOriginal
          langLabel={originalLang.toUpperCase()}
          readOnly={readOnly}
          onCommit={onCommitText}
        />
      )}

      {isSfx ? (
        <div className='space-y-3'>
          <p className={FIELD_LABEL}>
            {t('production.lettererProps.sfxTitle', 'Hiệu ứng âm thanh')}
          </p>
          <SfxInput
            key={element.elementId}
            value={bubbleText}
            language={originalLang}
            fontFamily={text.fontFamily}
            fontSize={text.fontSize}
            pageHeight={pageHeight}
            readOnly={readOnly}
            textLocked={Boolean(element.scriptLineId)}
            onCommitText={onCommitText}
            onChangeStyle={onChangeStyle}
          />
          <div className='flex flex-wrap items-center gap-1.5'>
            <FontSizeStepper
              size={text.fontSize}
              readOnly={readOnly}
              onChange={(fontSize) => onChangeStyle({ fontSize })}
            />
            <button
              type='button'
              aria-pressed={hasOutline}
              disabled={readOnly}
              onClick={() =>
                onChangeStyle(
                  hasOutline ? { strokeColor: null, strokeWidth: 0 } : { ...SFX_OUTLINE },
                )
              }
              className={OPTION_BTN(hasOutline)}
            >
              {t('production.lettererProps.outline', 'Viền nền')}
            </button>
          </div>
          <div className='flex items-center gap-2 text-xs text-studio-ink-muted'>
            <span className='font-semibold'>
              {t('production.lettererProps.tilt', 'Góc nghiêng')}
            </span>
            <input
              type='range'
              aria-label={t('production.lettererProps.tilt', 'Góc nghiêng')}
              data-testid='lettering-sfx-rotation'
              min={-SFX_MAX_TILT}
              max={SFX_MAX_TILT}
              step={SFX_TILT_STEP}
              disabled={readOnly}
              value={tiltDraft}
              onChange={(e) => setTiltDraft(Number(e.target.value))}
              onPointerUp={commitTilt}
              onKeyUp={commitTilt}
              onBlur={commitTilt}
              className='min-w-0 flex-1 accent-studio-accent'
            />
            <span className='w-10 text-right tabular-nums'>
              {t('production.lettererProps.degrees', { deg: tiltDraft }, `${tiltDraft}°`)}
            </span>
            <button
              type='button'
              data-testid='lettering-sfx-rotation-reset'
              disabled={readOnly || savedTilt === 0}
              onClick={() => {
                setTiltDraft(0);
                onRotate(0);
              }}
              className={OPTION_BTN(false)}
            >
              {t('production.lettererProps.tiltReset', 'Về 0°')}
            </button>
          </div>
          <div
            role='group'
            aria-label={t('production.lettererProps.sfxColor', 'Màu SFX')}
            className='flex flex-wrap items-center gap-1.5'
          >
            {(Object.keys(SFX_COLORS) as SfxColorKey[]).map((key) => (
              <button
                key={key}
                type='button'
                aria-pressed={sfxColorKey(text.color) === key}
                disabled={readOnly}
                onClick={() => onChangeStyle({ color: SFX_COLORS[key] })}
                className={OPTION_BTN(sfxColorKey(text.color) === key)}
              >
                {t(`production.lettererProps.sfxColors.${key}`)}
              </button>
            ))}
            <input
              type='color'
              data-testid='lettering-sfx-color-picker'
              aria-label={t('production.lettererProps.sfxColor', 'Màu SFX')}
              title={t('production.lettererProps.sfxColor', 'Màu SFX')}
              disabled={readOnly}
              value={text.color ?? SFX_COLORS.ink}
              onChange={(e) => onChangeStyle({ color: e.target.value.toUpperCase() })}
              className='h-8 w-8 p-0.5 rounded-lg border border-studio-line-soft bg-studio-paper-pure cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'
            />
          </div>
          <SfxShapeControls style={text} disabled={readOnly} onChangeStyle={onChangeStyle} />
          <label className='block space-y-1'>
            <span className={FIELD_LABEL}>{t('production.lettererProps.type', 'Loại bóng')}</span>
            <select
              data-testid='lettering-sfx-balloon-shape'
              disabled={readOnly}
              value={appearance.shape}
              onChange={(e) =>
                onChangeStyle({ balloonShape: e.target.value as TextStyleDto['balloonShape'] })
              }
              className='h-9 w-full cursor-pointer rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 text-xs focus:border-studio-accent focus:outline-none disabled:cursor-not-allowed disabled:opacity-50'
            >
              {BALLOON_SHAPES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          {onApplySfxToPage && !readOnly && (
            <div className='space-y-1.5 border-t border-studio-line-soft/80 pt-2'>
              <p className={FIELD_LABEL}>{t('production.lettererProps.sfxBulkTitle')}</p>
              <div className='flex flex-wrap gap-1.5'>
                <Button
                  size='sm'
                  variant='secondary'
                  data-testid='lettering-sfx-apply-font-page'
                  disabled={bulk.busy}
                  onClick={() => void applyToPage('font')}
                >
                  {t('production.lettererProps.sfxBulkFont')}
                </Button>
                <Button
                  size='sm'
                  variant='secondary'
                  data-testid='lettering-sfx-apply-style-page'
                  loading={bulk.busy}
                  onClick={() => void applyToPage('style')}
                >
                  {t('production.lettererProps.sfxBulkStyle')}
                </Button>
              </div>
              {bulk.result && (
                <p
                  role='status'
                  className={cn(
                    'text-xs',
                    bulk.result.stopped ? 'text-studio-danger' : 'text-studio-success',
                  )}
                >
                  {bulk.result.stopped === 'conflict'
                    ? t('production.lettererProps.sfxBulkConflict', { n: bulk.result.applied })
                    : bulk.result.stopped === 'error'
                      ? t('production.lettererProps.sfxBulkError', { n: bulk.result.applied })
                      : bulk.result.total === 0
                        ? t('production.lettererProps.sfxBulkNone')
                        : t('production.lettererProps.sfxBulkDone', {
                            n: bulk.result.applied,
                            total: bulk.result.total,
                          })}
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className='space-y-1.5'>
          <p className={FIELD_LABEL}>{t('production.lettererProps.align')}</p>
          <div
            role='group'
            aria-label={t('production.lettererProps.align', 'Căn chữ')}
            className='flex flex-wrap gap-1.5'
          >
            {(['left', 'center', 'right'] as const).map((value) => (
              <button
                key={value}
                type='button'
                data-testid={`lettering-align-${value}`}
                aria-pressed={align === value}
                disabled={readOnly}
                onClick={() => onChangeStyle({ align: value })}
                className={OPTION_BTN(align === value)}
              >
                {t(`production.lettererProps.alignOptions.${value}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className='space-y-1'>
        <p className={FIELD_LABEL}>
          {t('production.lettererProps.position', 'Vị trí trong khung')}
        </p>
        <div
          role='group'
          aria-label={t('production.lettererProps.position', 'Vị trí trong khung')}
          className='grid grid-cols-3 gap-1.5'
        >
          {PANEL_SPOTS.map(({ key, side, edge }) => (
            <button
              key={key}
              type='button'
              disabled={readOnly}
              onClick={() => onPlaceInPanel(side, edge)}
              className={OPTION_BTN(false)}
            >
              {t(`production.lettererProps.spots.${key}`)}
            </button>
          ))}
        </div>
      </div>

      {canUseAiShorten && !readOnly && !isSfx && bubbleText.length > AI_SHORTEN_MIN_CHARS && (
        <LetteringAiShorten
          element={element}
          seriesId={seriesId}
          pageId={pageId}
          onReloadPage={onReloadPage}
          defaultMaxChars={shortenTarget}
        />
      )}

      <details className='rounded-lg border border-studio-line-soft/80 bg-studio-paper-pure px-3 py-2 text-xs'>
        <summary className='cursor-pointer font-semibold text-studio-ink-muted'>
          {t('production.lettererProps.advanced', 'Kiểu nâng cao')}
        </summary>
        <fieldset disabled={readOnly} className='m-0 mt-2 min-w-0 space-y-2 border-0 p-0'>
          <label className='block space-y-1'>
            <span className={FIELD_LABEL}>{t('production.lettererProps.font', 'Phông chữ')}</span>
            <select
              data-testid='lettering-font-family'
              value={text.fontFamily}
              onChange={(e) => onChangeStyle({ fontFamily: e.target.value })}
              className='h-9 w-full cursor-pointer rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 text-xs focus:border-studio-accent focus:outline-none'
            >
              {TEXT_FONTS.map((f) => (
                <option key={f.family} value={f.family}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <div className='grid grid-cols-3 gap-2'>
            {(
              [
                ['fill', appearance.fillColor, 'fillColor'],
                ['border', appearance.borderColor, 'borderColor'],
                ['textColor', text.color ?? SFX_COLORS.ink, 'color'],
              ] as const
            ).map(([key, value, field]) => (
              <label
                key={key}
                className='flex items-center justify-between gap-1 rounded-lg border border-studio-line-soft px-2 py-1 text-xs text-studio-ink-muted'
              >
                {t(`production.lettererProps.colors.${key}`)}
                <input
                  type='color'
                  value={value}
                  onChange={(e) => onChangeStyle({ [field]: e.target.value.toUpperCase() })}
                  className='h-6 w-6 cursor-pointer border-0 bg-transparent p-0'
                />
              </label>
            ))}
          </div>
        </fieldset>
      </details>

      {!readOnly && isSfx && (
        <Button
          size='sm'
          variant='danger'
          data-testid='lettering-property-delete'
          leadingIcon={<Trash2 className='h-3.5 w-3.5' aria-hidden='true' />}
          onClick={onDelete}
        >
          {t('production.lettererProps.remove', 'Gỡ bóng khỏi trang')}
        </Button>
      )}
    </section>
  );
};
