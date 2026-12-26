import React, { useEffect, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import {
  ImageViewerLightbox,
  type ImageViewerSlide,
} from '@/shared/components/image-viewer/ImageViewerLightbox';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';
import { cropPanelFromPage } from '../../utils/cropPanelArtwork';

export interface ArtworkPreview {
  imageUrl: string;
  title: string;
  /** Phiên bản artwork đang mở; ← → chỉ qua các phiên bản khác của đúng khung (hoặc cả trang) đó. */
  artworkId?: string;
  /** imageUrl là ảnh cả trang nhưng chỉ xem phần của khung này. */
  cropPanelId?: string;
}

interface ArtworkPreviewDialogProps {
  preview: ArtworkPreview;
  chapterId: string | null;
  pageNumber?: number | null;
  pageWidth: number;
  pageHeight: number;
  stageLabel?: string;
  /** Mọi phiên bản artwork của trang ở công đoạn đang xem. */
  versions: AssetReferenceDto[];
  panels: PanelDto[];
  onClose: () => void;
  /** Không cắt được ảnh khung để xem. */
  onCropFailed: () => void;
}

/** Xem ảnh toàn màn hình trên bàn vẽ: phóng to, tiêu đề dễ đọc, ← → qua các phiên bản của đúng khung hoặc trang đang xem. */
export const ArtworkPreviewDialog: React.FC<ArtworkPreviewDialogProps> = ({
  preview,
  chapterId,
  pageNumber,
  pageWidth,
  pageHeight,
  stageLabel,
  versions,
  panels,
  onClose,
  onCropFailed,
}) => {
  const { t, lang } = useTranslation('artist');
  const [gallery, setGallery] = useState<{ slides: ImageViewerSlide[]; index: number } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    const opened = versions.find((v) => v.id === preview.artworkId);
    const panelNumberOf = (panelId?: string | null) => {
      const index = panels.findIndex((p) => p.id === panelId);
      return index < 0
        ? null
        : panels[index].panelNumber || panels[index].readingOrder || index + 1;
    };

    const captionOf = (
      version: AssetReferenceDto,
      panelNumber = panelNumberOf(version.panelId),
    ) => {
      const created = Date.parse(version.createdAt);
      const title = [
        pageNumber != null && t('artworkLightbox.page', { page: pageNumber }),
        stageLabel,
        panelNumber != null
          ? t('artworkVersions.scopePanel', { panelNum: panelNumber })
          : t('artworkVersions.scopePage'),
        `v${version.versionNumber}`,
      ]
        .filter(Boolean)
        .join(' · ');
      const description = [
        (version.sourceAiImageDraftId || version.sourceAiSuggestionId) &&
          t('artworkLightbox.aiDrawn'),
        Number.isFinite(created) &&
          new Date(created).toLocaleString(lang === 'en' ? 'en-GB' : 'vi-VN', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          }),
      ]
        .filter(Boolean)
        .join(' · ');
      return { title, description, alt: title };
    };

    const cropPanel = panels.find((p) => p.id === preview.cropPanelId);
    if (cropPanel) {
      const panelNumber = panelNumberOf(cropPanel.id);
      let croppedUrl: string | null = null;
      cropPanelFromPage(
        preview.imageUrl,
        cropPanel,
        pageWidth,
        pageHeight,
        `panel-${panelNumber}`,
      ).then(
        ({ url }) => {
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          croppedUrl = url;
          const caption = opened
            ? captionOf(opened, panelNumber)
            : { title: preview.title, alt: preview.title };
          setGallery({ slides: [{ src: url, ...caption }], index: 0 });
        },
        () => {
          if (!cancelled) onCropFailed();
        },
      );
      return () => {
        cancelled = true;
        if (croppedUrl) URL.revokeObjectURL(croppedUrl);
      };
    }

    if (!chapterId || !opened) {
      setGallery({
        slides: [{ src: preview.imageUrl, title: preview.title, alt: preview.title }],
        index: 0,
      });
      return;
    }

    // ponytail: xin link mọi phiên bản một lượt (artworkService có cache); có hàng chục bản thì tải dần theo slide.
    const sameScope = versions
      .filter((v) => (v.panelId ?? null) === (opened.panelId ?? null))
      .sort((a, b) => b.versionNumber - a.versionNumber);
    void Promise.all(
      sameScope.map(async (version) => {
        const link = await artworkService
          .getArtworkAccessLink(chapterId, version.id)
          .catch(() => null);
        const src = link?.url
          ? resolveArtworkUrl(link.url)
          : version.id === opened.id
            ? preview.imageUrl
            : null;
        return src ? { id: version.id, src, ...captionOf(version) } : null;
      }),
    ).then((items) => {
      if (cancelled) return;
      const loaded = items.filter((item) => item !== null);
      setGallery({
        slides: loaded.map(({ src, title, description, alt }) => ({
          src,
          title,
          description,
          alt,
        })),
        index: Math.max(
          0,
          loaded.findIndex((item) => item.id === opened.id),
        ),
      });
    });
    return () => {
      cancelled = true;
    };
    // Chỉ dựng lại khi mở ảnh khác: dữ liệu trang tải lại trong lúc xem không được làm nhảy ảnh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview]);

  if (!gallery) return null;
  return (
    <ImageViewerLightbox
      isOpen
      showCaptions
      onClose={onClose}
      slides={gallery.slides}
      index={gallery.index}
      onIndexChange={(index) =>
        setGallery((prev) => (prev && prev.index !== index ? { ...prev, index } : prev))
      }
    />
  );
};
