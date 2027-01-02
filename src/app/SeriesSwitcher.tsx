import React, { useId, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Check, ChevronDown } from 'lucide-react';
import { seriesService } from '@/services/series.service';
import { useTranslation } from '@/lib/i18n';
import { buildSeriesOverviewUrl } from './routePaths';
import { seriesSwitchPath } from './navSwitchTargets';

interface SeriesSwitcherProps {
  workspaceId: string;
  seriesId: string;
  title?: string;
  /** Mắt xích đang là trang hiện tại (tổng quan series) thì không đậm nhạt như link. */
  muted?: boolean;
}

/**
 * Mắt xích `[Series ▾]` của Writer / Artist / Letterer (plan 17 §3.4): tên series mở tổng quan series,
 * mũi tên mở danh sách series của tôi trong studio, mỗi series kèm vai của tôi ở đó (D10).
 */
export const SeriesSwitcher: React.FC<SeriesSwitcherProps> = ({
  workspaceId,
  seriesId,
  title,
  muted = false,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const popoverId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { data: mySeries = [], isSuccess } = useQuery({
    queryKey: ['me', 'series', workspaceId],
    queryFn: () => seriesService.getMySeries(workspaceId),
    staleTime: 60 * 1000,
  });

  const choose = (targetSeriesId: string, role: string) => {
    document.getElementById(popoverId)?.hidePopover?.();
    navigate(
      seriesSwitchPath(location.pathname, location.search, workspaceId, targetSeriesId, role),
    );
  };

  // Trình duyệt chưa có CSS Anchor Positioning: đặt menu ngay dưới mũi tên (menu là position: fixed).
  const placeFallback = (e: React.ToggleEvent<HTMLDivElement>) => {
    if (e.newState !== 'open' || CSS.supports?.('position-area', 'block-end')) return;
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) return;
    const menu = e.currentTarget;
    menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${r.bottom + 6}px`;
  };

  return (
    <div className='flex items-center min-w-0' data-testid='series-switcher'>
      <button
        type='button'
        onClick={() => navigate(buildSeriesOverviewUrl(workspaceId, seriesId))}
        className={`font-semibold min-w-0 flex items-center gap-1.5 pl-2.5 pr-1 py-1.5 rounded-lg hover:bg-studio-hover transition-colors cursor-pointer ${
          muted ? 'text-studio-ink-muted hover:text-studio-ink' : 'text-studio-ink'
        }`}
        title={t('navigation.header.goToSeries')}
      >
        <BookOpen className='w-4 h-4 text-studio-accent-text shrink-0' aria-hidden='true' />
        <span className='truncate'>{title || t('navigation.breadcrumbs.activeSeries')}</span>
      </button>
      <button
        type='button'
        ref={triggerRef}
        popoverTarget={popoverId}
        data-testid='series-switcher-trigger'
        aria-label={t('navigation.header.switchSeries')}
        title={t('navigation.header.switchSeries')}
        className='shrink-0 p-1 rounded-md hover:bg-studio-hover transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-studio-accent-border'
      >
        <ChevronDown className='w-4 h-4 text-studio-ink-faint' aria-hidden='true' />
      </button>
      <div
        id={popoverId}
        popover='auto'
        onToggle={placeFallback}
        data-testid='series-switcher-menu'
        className='pf-sb-popover-menu w-72 rounded-xl bg-studio-paper-pure border border-studio-line-soft shadow-lg py-2 text-xs'
      >
        <p className='px-3.5 pb-2 mb-1 border-b border-studio-line-soft font-semibold text-studio-ink-subtle uppercase tracking-wider'>
          {t('navigation.header.mySeriesInStudio')}
        </p>
        {isSuccess && mySeries.length === 0 ? (
          <p className='px-3.5 py-3 text-studio-ink-subtle'>
            {t('navigation.header.noSeriesInStudio')}
          </p>
        ) : (
          <ul className='max-h-72 overflow-y-auto px-1'>
            {mySeries.map((s) => {
              const current = s.seriesId === seriesId;
              const roleKey = `workspace.shelf.role.${s.myRole.toLowerCase()}`;
              return (
                <li key={s.seriesId}>
                  <button
                    type='button'
                    data-testid={`series-option-${s.seriesId}`}
                    aria-current={current ? 'true' : undefined}
                    onClick={() => choose(s.seriesId, s.myRole)}
                    className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      current
                        ? 'bg-studio-accent-soft/80 font-medium'
                        : 'hover:bg-studio-paper-warm'
                    }`}
                  >
                    <span className='min-w-0 flex items-center gap-1.5'>
                      <span className='truncate text-studio-ink'>{s.title}</span>
                      <span
                        className={`ws-role-badge ws-role-${s.myRole.toLowerCase()} px-1.5 py-0.5 rounded font-bold shrink-0`}
                      >
                        {t(roleKey)}
                      </span>
                    </span>
                    {current && (
                      <Check className='w-4 h-4 text-studio-accent-text shrink-0' aria-hidden='true' />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
