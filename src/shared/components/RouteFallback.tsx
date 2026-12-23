import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { SkeletonBone } from '@/shared/ui/dashboard/Skeleton';

const ContentSkeleton: React.FC = () => (
  <div className='flex w-full flex-col gap-6 p-6 md:p-8' data-testid='route-fallback-content'>
    <div className='flex flex-col gap-2'>
      <SkeletonBone className='h-7 w-64 max-w-[70%]' />
      <SkeletonBone className='h-4 w-96 max-w-[90%]' />
    </div>
    <SkeletonBone className='h-20 w-full rounded-xl' />
    <div className='grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]'>
      <SkeletonBone className='h-80 w-full rounded-xl' />
      <div className='hidden lg:block'>
        <SkeletonBone className='h-64 w-full rounded-xl' />
      </div>
    </div>
  </div>
);

/**
 * Chờ tải route hoặc chờ biết vai. `content` nằm trong khung app đã có sidebar và header.
 * `page` dùng khi khung app chưa vẽ được (chưa biết là độc giả hay người làm Studio): vẽ một
 * khung trung tính, không có mục điều hướng nào, để không lộ khu Studio cho độc giả.
 */
export const RouteFallback: React.FC<{ variant?: 'content' | 'page' }> = ({
  variant = 'content',
}) => {
  const { t } = useTranslation();
  const label = t('common.components.routeFallback.loading');
  if (variant === 'content') {
    return (
      <div className='h-full w-full' role='status' aria-label={label} aria-busy='true'>
        <ContentSkeleton />
      </div>
    );
  }
  return (
    <div
      className='flex h-dvh w-full overflow-hidden bg-studio-canvas'
      role='status'
      aria-label={label}
      aria-busy='true'
      data-testid='route-fallback-page'
    >
      <div
        aria-hidden='true'
        className='pf-fallback-sidebar hidden w-64 shrink-0 bg-studio-ink md:block'
      />
      <div className='flex min-w-0 flex-1 flex-col'>
        <div
          aria-hidden='true'
          className='h-16 shrink-0 border-b border-studio-line-soft bg-studio-paper-pure'
        />
        <ContentSkeleton />
      </div>
    </div>
  );
};
