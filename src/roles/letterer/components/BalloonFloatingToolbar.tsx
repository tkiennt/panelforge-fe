import React from 'react';
import { Bold, Italic, Maximize2, Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ElementSnapshotDto, TextStyleDto } from '@/services/element.service';
import {
  BALLOON_SHAPES,
  appearanceFromStyle,
  fitFontSize,
  letteringCase,
  resolveAppearance,
} from '@/shared/utils/balloonRender';
import { resolveTextStyle } from '@/shared/utils/textStyle';
import { FontSizeStepper, optionButton } from './letteringControls';
import { Select } from '@/shared/ui/Field';
import { Pressable } from '@/shared/ui/Pressable';

const SPEECH_SHAPES: readonly string[] = ['oval', 'cloud', 'box'];
const TOOLBAR_WIDTH = 432;
/** Chỗ trống tối thiểu (px màn hình) phía trên bóng để thanh nằm trên; ít hơn thì lật xuống dưới. */
const MIN_SPACE_ABOVE = 60;
const GAP = 14;

export interface BalloonFloatingToolbarProps {
  element: ElementSnapshotDto;
  originalLang: string;
  pageWidth: number;
  pageHeight: number;
  /** Bề rộng trang đang hiển thị trên màn hình. */
  displayWidth: number;
  onChangeStyle: (patch: Partial<TextStyleDto>) => void;
  onFitBalloon: () => void;
  onDelete: () => void;
}

/** Thanh chỉnh nhanh cạnh bóng thoại đang chọn. Nằm ngoài lớp trang nên không bị cắt ở mép. */
export const BalloonFloatingToolbar: React.FC<BalloonFloatingToolbarProps> = ({
  element,
  originalLang,
  pageWidth,
  pageHeight,
  displayWidth,
  onChangeStyle,
  onFitBalloon,
  onDelete,
}) => {
  const { t } = useTranslation();
  const appearance = resolveAppearance(element.elementType, appearanceFromStyle(element.style));
  const text = resolveTextStyle(element);
  const fittedFontSize = fitFontSize(
    letteringCase((element.renderedText || element.content || '').trim(), originalLang),
    text,
    appearance.shape,
    element.width,
    element.height,
  );
  const shapeOptions = [
    ...SPEECH_SHAPES.map((value) => ({
      value,
      label: t(`production.lettererProps.shapes.${value}`),
    })),
    ...BALLOON_SHAPES.filter(
      (shape) => shape.value === appearance.shape && !SPEECH_SHAPES.includes(appearance.shape),
    ),
  ];

  const scale = displayWidth / pageWidth;
  const above = element.y * scale >= MIN_SPACE_ABOVE;
  const center = ((element.x + element.width / 2) / pageWidth) * 100;

  return (
    <div
      role='toolbar'
      aria-label={t('production.lettererProps.toolbarAria')}
      data-testid='letterer-floating-toolbar'
      data-side={above ? 'top' : 'bottom'}
      className={cn(
        'absolute z-40 flex max-w-full overflow-x-auto items-center gap-1 rounded-none border border-studio-ink bg-studio-paper-pure p-1.5 whitespace-nowrap text-studio-ink shadow-lg',
        above && '-translate-y-full',
      )}
      style={{
        width: TOOLBAR_WIDTH,
        left: `clamp(0px, calc(${center}% - ${TOOLBAR_WIDTH / 2}px), calc(100% - ${TOOLBAR_WIDTH}px))`,
        top: above
          ? `calc(${(element.y / pageHeight) * 100}% - ${GAP}px)`
          : `calc(${((element.y + element.height) / pageHeight) * 100}% + ${GAP}px)`,
      }}
    >
      <Select
        aria-label={t('production.lettererProps.type')}
        data-testid='lettering-property-shape'
        value={appearance.shape}
        onChange={(e) =>
          onChangeStyle({ balloonShape: e.target.value as TextStyleDto['balloonShape'] })
        }
        className='h-8 min-h-0 w-auto min-w-16 flex-1 cursor-pointer rounded-none border-studio-line-soft px-2 py-0 text-xs font-medium'
      >
        {shapeOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
      <FontSizeStepper
        size={text.fontSize}
        readOnly={false}
        onChange={(fontSize) => onChangeStyle({ fontSize })}
      />
      <Pressable
        type='button'
        aria-label={t('production.lettererProps.bold')}
        aria-pressed={Boolean(text.bold)}
        onClick={() => onChangeStyle({ bold: !text.bold })}
        className={cn(optionButton(Boolean(text.bold)), 'px-0')}
      >
        <Bold className='h-3.5 w-3.5' aria-hidden='true' />
      </Pressable>
      <Pressable
        type='button'
        aria-label={t('production.lettererProps.italic')}
        aria-pressed={Boolean(text.italic)}
        onClick={() => onChangeStyle({ italic: !text.italic })}
        className={cn(optionButton(Boolean(text.italic)), 'px-0')}
      >
        <Italic className='h-3.5 w-3.5' aria-hidden='true' />
      </Pressable>
      <Pressable
        type='button'
        data-testid='lettering-fit-font'
        disabled={text.fontSize === fittedFontSize}
        onClick={() => onChangeStyle({ fontSize: fittedFontSize })}
        className={optionButton(false)}
      >
        {t('production.lettererProps.fitText')}
      </Pressable>
      <Pressable
        type='button'
        data-testid='lettering-fit-balloon'
        aria-label={t('production.lettererProps.fit')}
        title={t('production.lettererProps.fit')}
        onClick={onFitBalloon}
        className={cn(optionButton(false), 'px-0')}
      >
        <Maximize2 className='h-3.5 w-3.5' aria-hidden='true' />
      </Pressable>
      <Pressable
        type='button'
        data-testid='lettering-property-delete'
        aria-label={t('production.lettererProps.remove')}
        title={t('production.lettererProps.remove')}
        onClick={onDelete}
        className={cn(optionButton(false), 'px-0 text-studio-danger hover:bg-studio-danger-soft')}
      >
        <Trash2 className='h-3.5 w-3.5' aria-hidden='true' />
      </Pressable>
    </div>
  );
};
