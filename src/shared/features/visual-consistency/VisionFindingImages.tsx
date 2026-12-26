import type React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import { Spinner } from '@/shared/ui';
import type { VisualDeviationDto } from '@/types/pipeline';
import { Pressable } from '@/shared/ui/Pressable';

export interface VisionFindingImagesProps {
  finding: VisualDeviationDto;
  /** false = do not request the image yet (collapsed finding). Default true. */
  enabled?: boolean;
  sheetLabel: string;
  artworkLabel: string;
  onPreview?: (preview: { imageUrl: string; title: string }) => void;
}

export const VisionFindingImages: React.FC<VisionFindingImagesProps> = ({
  finding: d,
  enabled = true,
  sheetLabel,
  artworkLabel,
  onPreview,
}) => {
  const { t } = useTranslation('common');
  const artwork = useQuery({
    queryKey: ['vision-finding-artwork', d.chapterId, d.assetReferenceId],
    queryFn: async () => {
      const link = await artworkService.getArtworkAccessLink(d.chapterId, d.assetReferenceId!);
      return resolveArtworkUrl(link.url);
    },
    enabled: enabled && !d.artworkUrl && Boolean(d.assetReferenceId),
    staleTime: 0,
    retry: false,
  });

  if (!enabled) return null;
  const images = [
    { url: d.characterSheetImageUrl, label: sheetLabel },
    { url: d.artworkUrl || artwork.data, label: artworkLabel },
  ].filter((img): img is { url: string; label: string } => Boolean(img.url));
  return (
    <>
      {artwork.isLoading && <Spinner size='xs' label={t('loading')} />}
      {artwork.isError && (
        <p role='alert' className='text-xs text-studio-danger'>
          {t('visualConsistency.artworkLoadError')}
        </p>
      )}
      {images.length > 0 && (
        <div className='grid grid-cols-2 gap-2'>
          {images.map((img) => (
            <figure key={img.label} className='text-center space-y-1'>
              <Pressable
                onClick={() =>
                  onPreview?.({
                    imageUrl: img.url,
                    title: `${d.characterName || ''} — ${img.label}`,
                  })
                }
                disabled={!onPreview}
                className='group relative block w-full overflow-hidden rounded-none border border-studio-line-soft bg-studio-paper-pure disabled:cursor-default disabled:opacity-100'
              >
                <img
                  src={img.url}
                  alt={img.label}
                  width={160}
                  height={96}
                  loading='lazy'
                  className='h-24 w-full object-contain'
                />
                {onPreview && (
                  <span className='absolute bottom-1 right-1 rounded-none bg-studio-ink/70 p-0.5 text-studio-paper-pure opacity-0 group-hover:opacity-100 transition-opacity'>
                    <Eye className='h-3 w-3' aria-hidden='true' />
                  </span>
                )}
              </Pressable>
              <figcaption className='text-xs text-studio-ink-subtle'>{img.label}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </>
  );
};
