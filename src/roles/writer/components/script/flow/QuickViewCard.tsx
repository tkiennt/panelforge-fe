// src/roles/writer/components/script/flow/QuickViewCard.tsx
import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  Palette,
  Plus,
  Lock,
  AlertCircle,
  ImageOff,
  LayoutGrid,
} from 'lucide-react';
import axiosClient from '@/api/axiosClient';
import { Badge, Button } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';

// Bộ nhớ đệm ảnh trong phiên làm việc (Session In-Memory Image Cache)
const sessionImageCache = new Map<string, string>();

export type QuickViewItemType = 'bible' | 'panel' | 'stub';

export interface QuickViewCardData {
  type: QuickViewItemType;
  id: string;
  code: string;
  name: string;
  category?: string;
  description?: string | null;
  imageUrl?: string | null;
  // Panel fields
  pageNumber?: number;
  panelNumber?: number;
  panelId?: string;
  // Bible fields
  isLocked?: boolean;
  stageName?: string | null;
  // Actions
  onOpenInBible?: (codeOrId: string) => void;
  onOpenInArtistDesk?: (pageNumber?: number, panelId?: string) => void;
  onCreateInBible?: (tempCode: string, name?: string) => void;
}

interface QuickViewCardProps {
  data: QuickViewCardData;
  position?: { top: number; left: number };
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  className?: string;
  isInlinePreview?: boolean; // Khi render bên cạnh popup @
}

export const QuickViewCard: React.FC<QuickViewCardProps> = ({
  data,
  position,
  onMouseEnter,
  onMouseLeave,
  className = '',
  isInlinePreview = false,
}) => {
  const { t } = useTranslation('writer');
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [loadingImage, setLoadingImage] = useState(false);

  // Chỉ tải ảnh khi mở thẻ và cache trong phiên theo id / imageUrl
  useEffect(() => {
    if (!data.imageUrl) {
      setImageSrc(null);
      setLoadingImage(false);
      return;
    }

    const cacheKey = data.imageUrl;
    if (sessionImageCache.has(cacheKey)) {
      setImageSrc(sessionImageCache.get(cacheKey)!);
      setLoadingImage(false);
      return;
    }

    let isMounted = true;
    setLoadingImage(true);

    // Tải ảnh qua Blob nếu là link nội bộ cần Bearer auth
    if (data.imageUrl.startsWith('/api') || data.imageUrl.includes('/bible/assets/')) {
      axiosClient
        .get(data.imageUrl, { responseType: 'blob' })
        .then((res) => {
          if (!isMounted) return;
          const blobUrl = URL.createObjectURL(res.data);
          sessionImageCache.set(cacheKey, blobUrl);
          setImageSrc(blobUrl);
        })
        .catch(() => {
          if (!isMounted) return;
          setImageSrc(null);
        })
        .finally(() => {
          if (isMounted) setLoadingImage(false);
        });
    } else {
      // Ảnh tĩnh thông thường
      const img = new Image();
      img.src = data.imageUrl;
      img.onload = () => {
        if (!isMounted) return;
        sessionImageCache.set(cacheKey, data.imageUrl!);
        setImageSrc(data.imageUrl!);
        setLoadingImage(false);
      };
      img.onerror = () => {
        if (!isMounted) return;
        setImageSrc(null);
        setLoadingImage(false);
      };
    }

    return () => {
      isMounted = false;
    };
  }, [data.imageUrl]);

  const stylePosition: React.CSSProperties = isInlinePreview
    ? {}
    : position
      ? {
          position: 'fixed',
          top: `${position.top}px`,
          left: `${position.left}px`,
          zIndex: 60,
        }
      : {};

  return (
    <div
      role='tooltip'
      id='quick-view-card'
      data-testid='quick-view-card'
      style={stylePosition}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`w-72 bg-studio-paper-card border border-studio-line rounded-xl shadow-xl p-3.5 text-studio-ink font-sans text-xs select-none animate-in fade-in zoom-in-95 duration-150 ${className}`}
    >
      {/* 1. Header: Loại & Mã định danh */}
      <div className='flex items-center justify-between gap-1.5 pb-2 mb-2 border-b border-studio-line-soft'>
        <div className='flex items-center gap-1.5 min-w-0'>
          <Badge size='sm' radius='md'>
            {data.type === 'panel'
              ? t('quickView.panelCategory')
              : data.category || t('quickView.defaultCategory')}
          </Badge>
          <span className='font-mono font-bold text-xs text-studio-ink truncate' title={data.code}>
            {data.code}
          </span>
        </div>

        {data.type === 'bible' && data.isLocked && (
          <Badge
            tone='ai'
            size='sm'
            radius='md'
            icon={<Lock aria-hidden='true' />}
            title={t('quickView.canonLockedTooltip')}
          >
            {t('quickView.canonLockedBadge')}
          </Badge>
        )}

        {data.type === 'stub' && (
          <Badge tone='warning' size='sm' radius='md'>
            {t('quickView.stubBadge')}
          </Badge>
        )}
      </div>

      {/* 2. Body: Hình ảnh & Thông tin chi tiết */}
      <div className='space-y-2.5'>
        {/* VÙNG HÌNH ẢNH: Chỉ nạp khi mở thẻ */}
        {data.type === 'bible' && (
          <div className='flex items-start gap-2.5'>
            {loadingImage ? (
              <div className='w-14 h-14 rounded-lg bg-studio-track animate-pulse shrink-0 border border-studio-line' />
            ) : imageSrc ? (
              <img
                src={imageSrc}
                alt={data.name}
                className='w-14 h-14 rounded-lg object-cover shrink-0 border border-studio-line shadow-2xs'
              />
            ) : (
              <div className='w-14 h-14 rounded-lg bg-studio-accent-soft text-studio-accent-text text-lg font-bold flex items-center justify-center shrink-0 border border-studio-accent-border'>
                {data.name.charAt(0).toUpperCase()}
              </div>
            )}

            <div className='min-w-0 flex-1'>
              <h4 className='font-bold text-sm text-studio-ink truncate'>{data.name}</h4>
              {data.stageName && (
                <Badge size='sm' radius='md' className='mt-0.5'>
                  {data.stageName}
                </Badge>
              )}
              {data.description && (
                <p className='text-xs text-studio-ink-muted line-clamp-2 mt-1 italic'>
                  {data.description}
                </p>
              )}
            </div>
          </div>
        )}

        {/* VÙNG KHUNG TRANH / PANEL */}
        {data.type === 'panel' && (
          <div className='space-y-2'>
            <div className='flex items-center gap-1.5 text-studio-ink font-bold text-xs'>
              <LayoutGrid className='w-3.5 h-3.5 text-studio-ink-subtle' aria-hidden='true' />
              <span>
                {t('quickView.pagePanelTitle', {
                  page: data.pageNumber || 1,
                  panel: data.panelNumber || 1,
                })}
              </span>
            </div>

            {loadingImage ? (
              <div className='h-28 w-full rounded-lg bg-studio-track animate-pulse border border-studio-line' />
            ) : imageSrc ? (
              <img
                src={imageSrc}
                alt={t('quickView.pagePanelAlt', {
                  page: data.pageNumber || 1,
                  panel: data.panelNumber || 1,
                })}
                className='h-28 w-full rounded-lg object-contain bg-studio-ink border border-studio-line'
              />
            ) : (
              /* Ô trống ghi "Chưa có phác thảo" — Tuyệt đối không hiện ảnh lỗi */
              <div
                data-testid='panel-no-sketch-placeholder'
                className='h-24 w-full rounded-lg bg-studio-hover border border-dashed border-studio-line flex flex-col items-center justify-center text-studio-ink-faint gap-1'
              >
                <ImageOff className='w-5 h-5 text-studio-ink-faint' />
                <span className='text-xs font-medium'>{t('quickView.noSketch')}</span>
              </div>
            )}
          </div>
        )}

        {/* VÙNG MÃ TẠM (Chưa có trong Bible) */}
        {data.type === 'stub' && (
          <div className='p-2.5 rounded-lg bg-studio-amber-soft space-y-1.5'>
            <div className='flex items-center gap-1.5 text-studio-ink font-bold'>
              <AlertCircle className='w-3.5 h-3.5 text-studio-amber shrink-0' aria-hidden='true' />
              <span className='truncate'>{data.name}</span>
            </div>
            <p className='text-xs text-studio-ink-muted leading-snug'>
              {t('quickView.stubPrefix')}{' '}
              <code className='font-mono font-bold text-studio-ink'>@{data.code}</code>{' '}
              {t('quickView.stubSuffix')}
            </p>
          </div>
        )}
      </div>

      {/* 3. Footer: Nút hành động tương ứng */}
      <div className='mt-3 pt-2 border-t border-studio-line-soft flex items-center justify-between'>
        {data.type === 'bible' && (
          <Button
            variant='primary'
            size='sm'
            className='w-full'
            leadingIcon={<BookOpen aria-hidden='true' />}
            onClick={() => data.onOpenInBible?.(data.code || data.id)}
          >
            {t('quickView.openInBible')}
          </Button>
        )}

        {data.type === 'panel' && (
          <Button
            size='sm'
            className='w-full'
            leadingIcon={<Palette aria-hidden='true' />}
            onClick={() => data.onOpenInArtistDesk?.(data.pageNumber, data.panelId)}
          >
            {t('quickView.openInArtistDesk')}
          </Button>
        )}

        {data.type === 'stub' && (
          <Button
            variant='warning'
            size='sm'
            className='w-full'
            leadingIcon={<Plus aria-hidden='true' />}
            onClick={() => data.onCreateInBible?.(data.code, data.name)}
          >
            {t('quickView.createInBible')}
          </Button>
        )}
      </div>
    </div>
  );
};
