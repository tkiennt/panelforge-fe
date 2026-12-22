import React, { useEffect, useState } from 'react';
import {
  Bold,
  Compass,
  Italic,
  Maximize2,
  Minus,
  Plus,
  ShieldAlert,
  TriangleAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ElementSnapshotDto, TextStyleDto } from '@/services/element.service';
import type { KeepOutZone } from '@/shared/lib/lettering/keepOutZones';
import { Button } from '@/shared/ui/Button';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import {
  BALLOON_SHAPES,
  appearanceFromStyle,
  fitFontSize,
  letteringCase,
  resolveAppearance,
} from '@/shared/utils/balloonRender';
import {
  MAX_TEXT_FONT_PX,
  MIN_LETTERING_FONT_PX,
  SFX_COLORS,
  SFX_OUTLINE,
  TEXT_FONTS,
  clampFontSize,
  resolveTextStyle,
  type SfxColorKey,
} from '@/shared/utils/textStyle';
import { BalloonTextEditor } from '@/shared/features/lettering/BalloonTextEditor';
import { LetteringAiShorten } from '@/shared/features/lettering/LetteringAiShorten';
import { SfxInput } from '@/shared/features/lettering/SfxInput';
import { SfxShapeControls } from '@/shared/features/lettering/SfxShapeControls';
import { SFX_EDGE_GAP_PX } from '@/shared/lib/lettering/sfxEdge';
import type { ScriptLineItem } from '@/shared/features/lettering/types';

export type PanelSide = 'left' | 'right';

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
  onClose: () => void;
  onCommitText: (text: string) => void;
  onSyncScriptText: () => Promise<void> | void;
  onChangeStyle: (patch: Partial<TextStyleDto>) => void;
  onRotate: (degrees: number) => void;
  onPlaceInPanel: (side: PanelSide) => void;
  onFitBalloon: () => void;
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
const SPEECH_SHAPES = ['oval', 'cloud', 'box'] as const;
/** AI rút gọn chỉ hiện cho câu dài hơn ngưỡng này (LETTERER_SPEC §4.2). */
const AI_SHORTEN_MIN_CHARS = 20;
const shortenTarget = (len: number) => Math.round(len * 0.7);

const OPTION_BTN = (active: boolean) =>
  cn(
    'h-8 min-w-8 px-2.5 inline-flex items-center justify-center rounded-lg border text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
    active
      ? 'bg-studio-accent-soft border-studio-accent-border text-studio-accent-text'
      : 'bg-studio-paper-pure border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover',
  );

const FIELD_LABEL = 'block text-xs font-semibold text-studio-ink-muted';

const sfxColorKey = (color: string | undefined): SfxColorKey | null => {
  const hit = (Object.keys(SFX_COLORS) as SfxColorKey[]).find(
    (key) => SFX_COLORS[key].toLowerCase() === (color ?? '').toLowerCase(),
  );
  return hit ?? null;
};

/** Tab "Thuộc tính" của bàn chữ (L09, mock `lProps`): liên kết kịch bản, loại bóng, kiểu chữ, vị trí, AI rút gọn. */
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
  onClose,
  onCommitText,
  onSyncScriptText,
  onChangeStyle,
  onRotate,
  onPlaceInPanel,
  onFitBalloon,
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
  const fittedFontSize = fitFontSize(
    letteringCase(bubbleText, originalLang),
    text,
    appearance.shape,
    element.width,
    element.height,
  );
  const speaker =
    scriptLine?.characterName || t('artist.letteringProperty.narratorFallback', 'Dẫn truyện');

  const shapeOptions = [
    ...SPEECH_SHAPES.map((value) => ({
      value,
      label: t(`production.lettererProps.shapes.${value}`),
    })),
    ...BALLOON_SHAPES.filter(
      (s) =>
        s.value === appearance.shape &&
        !(SPEECH_SHAPES as readonly string[]).includes(appearance.shape),
    ),
  ];

  const syncScript = async () => {
    setIsSyncing(true);
    try {
      await onSyncScriptText();
    } finally {
      setIsSyncing(false);
    }
  };

  const sizeControls = (
    <div className='flex items-center gap-1.5'>
      <button
        type='button'
        aria-label={t('production.lettererProps.sizeDown', 'Giảm cỡ chữ')}
        disabled={readOnly || text.fontSize <= MIN_LETTERING_FONT_PX}
        onClick={() => onChangeStyle({ fontSize: clampFontSize(text.fontSize - 2) })}
        className={OPTION_BTN(false)}
      >
        <Minus className='h-3.5 w-3.5' aria-hidden='true' />
      </button>
      <span className='min-w-12 text-center text-xs font-semibold tabular-nums text-studio-ink'>
        {t('production.lettererProps.sizePx', { size: text.fontSize }, `${text.fontSize}px`)}
      </span>
      <button
        type='button'
        aria-label={t('production.lettererProps.sizeUp', 'Tăng cỡ chữ')}
        disabled={readOnly || text.fontSize >= MAX_TEXT_FONT_PX}
        onClick={() => onChangeStyle({ fontSize: clampFontSize(text.fontSize + 2) })}
        className={OPTION_BTN(false)}
      >
        <Plus className='h-3.5 w-3.5' aria-hidden='true' />
      </button>
    </div>
  );

  return (
    <section
      data-testid='lettering-property-panel'
      aria-label={t('production.lettererProps.title', 'Thuộc tính thoại')}
      className='space-y-4 p-3'
    >
      <header className='flex items-center justify-between gap-2'>
        <h3 className='text-sm font-bold text-studio-ink'>
          {t('production.lettererProps.title', 'Thuộc tính thoại')}
        </h3>
        <button
          type='button'
          aria-label={t('production.lettererProps.close', 'Đóng thuộc tính')}
          onClick={onClose}
          className='cursor-pointer rounded-md p-1 text-studio-ink-subtle hover:bg-studio-hover hover:text-studio-ink'
        >
          <X className='h-4 w-4' aria-hidden='true' />
        </button>
      </header>

      <div
        data-testid='lettering-property-script'
        className='rounded-lg border border-studio-line-soft/80 bg-studio-hover px-3 py-2 text-xs'
      >
        {element.scriptLineId ? (
          <>
            <p className='text-studio-ink-subtle'>
              {scriptLine?.panelNumber != null
                ? t(
                    'production.lettererProps.linkedPanel',
                    { panel: scriptLine.panelNumber },
                    `K${scriptLine.panelNumber} · liên kết kịch bản`,
                  )
                : t('production.lettererProps.linked', 'Liên kết kịch bản')}
            </p>
            <p className='mt-0.5 text-studio-ink'>
              {isSfx ? (
                <span className='mr-1 rounded border border-studio-line-soft px-1 text-xs font-semibold text-studio-ink-muted'>
                  {t('shared.lettering.scriptKinds.sfx')}
                </span>
              ) : (
                <span className='font-semibold text-studio-ink'>{speaker}: </span>
              )}
              {scriptText ?? '…'}
            </p>
          </>
        ) : (
          <p className='text-studio-ink-subtle'>
            {t('production.lettererProps.unlinked', 'Bóng chưa liên kết dòng kịch bản')}
          </p>
        )}
      </div>

      {element.isStale && (
        <div
          data-testid='lettering-stale-diff'
          className='space-y-1.5 border-l-4 border-studio-warning-line bg-studio-warning-soft px-3 py-2 text-xs text-studio-ink'
        >
          <p className='font-semibold'>
            {t('production.lettererProps.staleTitle', 'Writer đã sửa thoại — cần cập nhật chữ')}
          </p>
          <p className='text-studio-ink-muted'>
            {t(
              'production.lettererProps.staleNew',
              { text: scriptText ?? '—' },
              `Kịch bản mới: ${scriptText ?? '—'}`,
            )}
          </p>
          {!readOnly && (
            <Button
              size='sm'
              variant='primary'
              data-testid='lettering-sync-script-btn'
              loading={isSyncing}
              onClick={() => void syncScript()}
            >
              {t('production.lettererProps.sync', 'Cập nhật theo kịch bản')}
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

      {diverges && !isSfx && (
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
            {sizeControls}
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
        <div className='space-y-3'>
          <label className='block space-y-1'>
            <span className={FIELD_LABEL}>{t('production.lettererProps.type', 'Loại bóng')}</span>
            <select
              data-testid='lettering-property-shape'
              disabled={readOnly}
              value={appearance.shape}
              onChange={(e) =>
                onChangeStyle({ balloonShape: e.target.value as TextStyleDto['balloonShape'] })
              }
              className='h-9 w-full cursor-pointer rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 text-xs focus:border-studio-accent focus:outline-none disabled:cursor-not-allowed disabled:opacity-50'
            >
              {shapeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <div className='space-y-1'>
            <p className={FIELD_LABEL}>{t('production.lettererProps.textLabel', 'Chữ')}</p>
            <div className='flex flex-wrap items-center gap-1.5'>
              {sizeControls}
              <button
                type='button'
                aria-label={t('production.lettererProps.bold', 'Đậm')}
                aria-pressed={Boolean(text.bold)}
                disabled={readOnly}
                onClick={() => onChangeStyle({ bold: !text.bold })}
                className={OPTION_BTN(Boolean(text.bold))}
              >
                <Bold className='h-3.5 w-3.5' aria-hidden='true' />
              </button>
              <button
                type='button'
                aria-label={t('production.lettererProps.italic', 'Nghiêng')}
                aria-pressed={Boolean(text.italic)}
                disabled={readOnly}
                onClick={() => onChangeStyle({ italic: !text.italic })}
                className={OPTION_BTN(Boolean(text.italic))}
              >
                <Italic className='h-3.5 w-3.5' aria-hidden='true' />
              </button>
              {!readOnly && (
                <button
                  type='button'
                  data-testid='lettering-fit-font'
                  aria-pressed={text.fontSize === fittedFontSize}
                  disabled={text.fontSize === fittedFontSize}
                  onClick={() => onChangeStyle({ fontSize: fittedFontSize })}
                  className={OPTION_BTN(false)}
                >
                  {t('production.lettererProps.fitText', 'Vừa bóng')}
                </button>
              )}
              {!readOnly && (
                <button
                  type='button'
                  data-testid='lettering-fit-balloon'
                  aria-label={t('production.lettererProps.fit', 'Nới bóng vừa chữ')}
                  title={t('production.lettererProps.fit', 'Nới bóng vừa chữ')}
                  onClick={onFitBalloon}
                  className={OPTION_BTN(false)}
                >
                  <Maximize2 className='h-3.5 w-3.5' aria-hidden='true' />
                </button>
              )}
            </div>
          </div>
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
          className='flex flex-wrap gap-1.5'
        >
          {(['left', 'right'] as const).map((side) => (
            <button
              key={side}
              type='button'
              disabled={readOnly}
              onClick={() => onPlaceInPanel(side)}
              className={OPTION_BTN(false)}
            >
              {t(`production.lettererProps.sides.${side}`)}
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

      {!readOnly && (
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
