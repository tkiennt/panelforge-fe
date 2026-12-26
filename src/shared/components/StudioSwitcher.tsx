import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, ChevronDown, Plus, Check, Grid, Building2, Users, PenLine } from 'lucide-react';
import { workspaceService } from '@/services/workspace.service';
import {
  WorkspaceDto,
  isPersonalWorkspace,
  isWriterSomewhere,
  normalizeWorkspaceRole,
} from '@/types';
import { useTranslation } from '@/lib/i18n';
import { Spinner } from '@/shared/ui';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { StudioToneThumb } from '@/shared/views/studio-overview/ScreentoneCover';
import { studioToneMap } from '@/shared/views/studio-overview/studioTones';

export interface StudioSwitcherProps {
  activeWorkspaceId?: string;
  activeWorkspaceName?: string;
  triggerLabel?: React.ReactNode;
  className?: string;
  onCreateNewStudio?: () => void;
  onSelectStudio?: (workspace: WorkspaceDto) => void;
  /**
   * Khi có: tên studio là link về trang tổng quan studio, mũi tên riêng mở menu đổi studio.
   * Bỏ trống ở chính trang tổng quan (mắt xích hiện tại không là link).
   */
  overviewHref?: string;
}

export const StudioSwitcher: React.FC<StudioSwitcherProps> = ({
  activeWorkspaceId,
  activeWorkspaceName,
  triggerLabel,
  className = '',
  onCreateNewStudio,
  onSelectStudio,
  overviewHref,
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [loading, setLoading] = useState(false);
  // Plan 40 A+: Writer (có không gian riêng hoặc vai Writer ở Studio) đi sang Bàn viết từ đây.
  const [writes, setWrites] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // Load user's studios when dropdown opens
  const fetchWorkspaces = React.useCallback(async () => {
    try {
      setLoading(true);
      const list = await workspaceService.getMyWorkspaces();
      setWrites(isWriterSomewhere(list || []));
      const mapped: WorkspaceDto[] = (list || [])
        .filter((ws) => !isPersonalWorkspace(ws))
        .map((ws) => ({
          ...ws,
          currentUserRole: normalizeWorkspaceRole(ws.currentUserRole),
        }));
      setWorkspaces(mapped);
    } catch {
      setWorkspaces([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void fetchWorkspaces();
    }
  }, [isOpen, fetchWorkspaces]);

  // Synchronize when a workspace is updated elsewhere (e.g. StudioSettingsView)
  useEffect(() => {
    const handleWorkspaceUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<WorkspaceDto>;
      if (customEvent.detail) {
        setWorkspaces((prev) =>
          prev.map((ws) =>
            ws.id === customEvent.detail.id ? { ...ws, ...customEvent.detail } : ws,
          ),
        );
      }
      void fetchWorkspaces();
    };
    window.addEventListener('workspace-updated', handleWorkspaceUpdated);
    return () => {
      window.removeEventListener('workspace-updated', handleWorkspaceUpdated);
    };
  }, [fetchWorkspaces]);

  const currentWorkspace = workspaces.find((w) => w.id === activeWorkspaceId);
  // Cùng cách chia tông với màn chọn studio để ô màu khớp thẻ
  const tones = useMemo(() => studioToneMap(workspaces.map((w) => w.id)), [workspaces]);
  const displayName = activeWorkspaceName || currentWorkspace?.name || 'Studio Workspace';

  const handleSelect = (ws: WorkspaceDto) => {
    setIsOpen(false);
    localStorage.setItem('activeWorkspaceId', ws.id);
    if (onSelectStudio) {
      onSelectStudio(ws);
    } else {
      navigate(`/workspaces/${ws.id}`);
    }
  };

  const handleCreateNew = () => {
    setIsOpen(false);
    if (onCreateNewStudio) {
      onCreateNewStudio();
    } else {
      navigate('/workspaces?create=true');
    }
  };

  const toggleOpen = () => {
    if (!isOpen) {
      void fetchWorkspaces();
    }
    setIsOpen(!isOpen);
  };

  const handleViewAll = () => {
    setIsOpen(false);
    navigate('/workspaces');
  };

  return (
    <div ref={dropdownRef} className={`relative inline-block text-left ${className}`}>
      {/* Trigger Button */}
      {overviewHref ? (
        <div className='flex items-center max-w-[280px] sm:max-w-[340px]'>
          <button
            type='button'
            data-testid='studio-switcher-overview-link'
            onClick={() => navigate(overviewHref)}
            className='min-w-0 px-2.5 py-1 rounded-md hover:bg-studio-hover transition-colors text-studio-ink-subtle hover:text-studio-ink font-medium text-xs cursor-pointer select-none'
            title={t('navigation.header.openStudioOverview', 'Mở tổng quan studio')}
          >
            <span className='block truncate'>{triggerLabel ?? displayName}</span>
          </button>
          <button
            type='button'
            data-testid='studio-switcher-trigger'
            aria-haspopup='true'
            aria-expanded={isOpen}
            aria-label={t('navigation.header.switchStudio', 'Chuyển đổi Studio làm việc')}
            onClick={toggleOpen}
            className='shrink-0 p-1 rounded-md hover:bg-studio-hover transition-colors cursor-pointer border border-transparent hover:border-studio-line-soft'
            title={t('navigation.header.switchStudio', 'Chuyển đổi Studio làm việc')}
          >
            <ChevronDown
              className={`w-4 h-4 text-studio-ink-subtle transition-transform duration-200 ${
                isOpen ? 'rotate-180 text-studio-accent-text' : ''
              }`}
            />
          </button>
        </div>
      ) : (
        <button
          type='button'
          data-testid='studio-switcher-trigger'
          aria-haspopup='true'
          aria-expanded={isOpen}
          onClick={toggleOpen}
          className='flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-studio-hover transition-colors text-studio-ink font-semibold text-xs cursor-pointer border border-transparent hover:border-studio-line-soft select-none max-w-[280px] sm:max-w-[340px]'
          title={t('navigation.header.switchStudio', 'Chuyển đổi Studio làm việc')}
        >
          <span className='font-semibold text-studio-ink truncate'>
            {triggerLabel ?? displayName}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-studio-ink-subtle shrink-0 transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-studio-accent-text' : ''
            }`}
          />
        </button>
      )}

      {/* Flyout Popover */}
      {isOpen && (
        <div
          data-testid='studio-switcher-dropdown'
          className='absolute left-0 mt-2 w-80 sm:w-88 rounded-xl bg-studio-paper-pure border border-studio-line-soft shadow-2xl py-2 z-50 text-xs animate-in fade-in zoom-in-95 duration-150 origin-top-left'
        >
          {/* Header */}
          <div className='px-3.5 py-1.5 text-xs font-semibold text-studio-ink-subtle uppercase tracking-wider flex items-center justify-between border-b border-studio-line-soft pb-2 mb-1'>
            <span>{t('workspace.studioHub.switcher.title')}</span>
            <span className='text-xs text-studio-ink-subtle font-normal'>
              {t('workspace.studioHub.switcher.countStudios', { count: workspaces.length })}
            </span>
          </div>

          {/* Studio List */}
          <div className='max-h-72 overflow-y-auto custom-scrollbar flex flex-col gap-0.5 px-1 py-1'>
            {loading && workspaces.length === 0 ? (
              <div className='py-6 flex flex-col items-center justify-center gap-2 text-studio-ink-subtle text-xs'>
                <Spinner size='sm' tone='brand' />
                <span>{t('workspace.studioHub.switcher.loading')}</span>
              </div>
            ) : workspaces.length === 0 ? (
              <div className='py-6 px-4 text-center text-xs text-studio-ink-subtle'>
                {t('workspace.studioHub.switcher.empty')}
              </div>
            ) : (
              workspaces.map((ws) => {
                const isActive = ws.id === activeWorkspaceId;
                const rawRole =
                  normalizeWorkspaceRole(ws.currentUserRole) ||
                  (ws.isOwner ? 'PRODUCER' : 'MEMBER');
                const roleKey = ws.isOwner ? 'PRODUCER' : String(rawRole).toUpperCase();
                const roleI18nKey = `workspace.shelf.role.${roleKey.toLowerCase()}`;
                const roleTranslated = t(roleI18nKey);
                const roleBadgeText = roleTranslated !== roleI18nKey ? roleTranslated : rawRole;

                return (
                  <button
                    key={ws.id}
                    type='button'
                    data-testid={`studio-option-${ws.id}`}
                    onClick={() => handleSelect(ws)}
                    className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-studio-accent-soft/80 text-studio-ink font-medium'
                        : 'text-studio-ink hover:bg-studio-hover'
                    }`}
                  >
                    <div className='flex items-center gap-2.5 min-w-0'>
                      {/* Ảnh bìa studio; chưa có/ảnh lỗi thì ô screentone cùng tông với màn chọn studio */}
                      <div
                        className={`size-10 shrink-0 overflow-hidden rounded-lg ring-1 ring-inset ring-black/10 ${
                          isActive ? 'ring-2 ring-studio-accent' : ''
                        }`}
                      >
                        {ws.coverUrl ? (
                          <AuthenticatedImage
                            src={ws.coverUrl}
                            alt=''
                            width={40}
                            height={40}
                            loading='lazy'
                            className='h-full w-full object-cover'
                            fallback={
                              <StudioToneThumb id={ws.id} name={ws.name} tone={tones.get(ws.id)} />
                            }
                          />
                        ) : (
                          <StudioToneThumb id={ws.id} name={ws.name} tone={tones.get(ws.id)} />
                        )}
                      </div>
                      <div className='min-w-0'>
                        <div className='flex items-center gap-1.5'>
                          <span className='font-semibold text-studio-ink truncate'>{ws.name}</span>
                          <span
                            className={`ws-role-badge ws-role-${roleKey.toLowerCase()} px-1.5 py-0.5 rounded text-xs font-bold shrink-0`}
                          >
                            {roleBadgeText}
                          </span>
                        </div>
                        <p className='text-xs text-studio-ink-subtle mt-0.5 truncate'>
                          {t('workspace.studioHub.switcher.seriesAndMembers', {
                            seriesCount: ws.seriesCount ?? 0,
                            memberCount: ws.memberCount ?? 1,
                          })}
                        </p>
                      </div>
                    </div>
                    {isActive && (
                      <Check className='w-4 h-4 text-studio-accent-text shrink-0 ml-2 stroke-[2.5]' />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Actions */}
          <div className='my-1.5 border-t border-studio-line-soft' />
          <div className='px-2 flex flex-col gap-1'>
            <button
              type='button'
              data-testid='studio-switcher-create-btn'
              onClick={handleCreateNew}
              className='w-full px-2.5 py-2 text-left flex items-center gap-2 text-studio-accent-text hover:bg-studio-accent-soft font-medium rounded-lg cursor-pointer transition-colors'
            >
              <Plus className='w-4 h-4' />
              <span>{t('workspace.studioHub.switcher.createNew')}</span>
            </button>
            <button
              type='button'
              data-testid='studio-switcher-view-all-btn'
              onClick={handleViewAll}
              className='w-full px-2.5 py-2 text-left flex items-center gap-2 text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink font-medium rounded-lg cursor-pointer transition-colors'
            >
              <Grid className='w-4 h-4 text-studio-ink-subtle' />
              <span>{t('workspace.studioHub.switcher.viewAll')}</span>
            </button>
            <button
              type='button'
              data-testid='studio-switcher-my-work-btn'
              onClick={() => {
                setIsOpen(false);
                navigate('/my-work');
              }}
              className='w-full px-2.5 py-2 text-left flex items-center gap-2 text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink font-medium rounded-lg cursor-pointer transition-colors'
            >
              <Briefcase className='w-4 h-4 text-studio-ink-subtle' />
              <span>{t('workspace.myWorkHub.openMyWork')}</span>
            </button>
            {writes && (
              <button
                type='button'
                data-testid='studio-switcher-writing-desk-btn'
                onClick={() => {
                  setIsOpen(false);
                  navigate('/writer');
                }}
                className='w-full px-2.5 py-2 text-left flex items-center gap-2 text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink font-medium rounded-lg cursor-pointer transition-colors'
              >
                <PenLine className='w-4 h-4 text-studio-ink-subtle' />
                <span>{t('workspace.personal.desk')}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
