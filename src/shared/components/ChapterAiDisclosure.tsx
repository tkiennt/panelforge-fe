import React from 'react';
import { Info } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { PublicChapterReadDto } from '@/services/catalog.service';

const TRANSLATED_AI_STAGE_SLUGS = new Set(['pencil', 'ink', 'color']);

// eslint-disable-next-line react-refresh/only-export-components
export function formatChapterAiDisclosure(
  chapter: Pick<PublicChapterReadDto, 'aiStages' | 'translationAiAssisted'> | null | undefined,
  t: (key: string, params?: Record<string, string | number>) => string,
): string | null {
  if (!chapter) return null;
  const parts: string[] = [];

  if (Array.isArray(chapter.aiStages) && chapter.aiStages.length > 0) {
    const stageLabels = chapter.aiStages
      .map((stage) => {
        const slug = stage?.slug?.trim().toLowerCase() ?? '';
        if (TRANSLATED_AI_STAGE_SLUGS.has(slug)) {
          return t(`common.stageNames.${slug}`);
        }
        return stage?.name?.trim() || stage?.slug?.trim() || '';
      })
      .filter(Boolean);

    if (stageLabels.length > 0) {
      parts.push(
        t('workspace.reader.readerPage.aiAssistedStages', { stages: stageLabels.join(', ') }),
      );
    }
  }

  if (chapter.translationAiAssisted === true) {
    parts.push(t('workspace.reader.readerPage.translationAiAssisted'));
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}

export interface ChapterAiDisclosureProps {
  chapter: Pick<PublicChapterReadDto, 'aiStages' | 'translationAiAssisted'> | null | undefined;
  variant?: 'reader' | 'modal';
  className?: string;
}

/**
 * Nhãn minh bạch AI cấp chương cho độc giả — đặt ở khu thông tin chương, không phủ lên tranh.
 */
export const ChapterAiDisclosure: React.FC<ChapterAiDisclosureProps> = ({
  chapter,
  variant = 'reader',
  className,
}) => {
  const { t } = useTranslation();
  const text = formatChapterAiDisclosure(chapter, t);
  if (!text) return null;

  if (variant === 'modal') {
    return (
      <div
        data-testid='reader-ai-disclosure'
        className={cn(
          'flex shrink-0 items-center gap-2 pf-band-dark border-b border-studio-line bg-studio-paper-pure px-3 py-1.5 text-xs text-studio-ink-muted sm:px-4',
          className,
        )}
      >
        <Info className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
        <span>{text}</span>
      </div>
    );
  }

  return (
    <p
      data-testid='reader-ai-disclosure'
      className={cn('pf-chapter-notice pf-chapter-ai-disclosure', className)}
    >
      <Info className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
      <span>{text}</span>
    </p>
  );
};
