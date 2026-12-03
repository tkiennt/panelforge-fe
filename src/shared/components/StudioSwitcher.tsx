import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, ChevronDown, Plus, Check, Grid, Building2, Users, Loader2 } from 'lucide-react';
import { workspaceService } from '@/services/workspace.service';
import { WorkspaceDto, normalizeWorkspaceRole } from '@/types';
import { useTranslation } from '@/lib/i18n';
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
}

export const StudioSwitcher: React.FC<StudioSwitcherProps> = ({
  activeWorkspaceId,
  activeWorkspaceName,
  triggerLabel,
  className = '',
  onCreateNewStudio,
  onSelectStudio,
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [loading, setLoading] = useState(false);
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
      const mapped: WorkspaceDto[] = (list || []).map((ws) => ({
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

  const handleViewAll = () => {
    setIsOpen(false);
    navigate('/workspaces');
  };

  return (
    <div ref={dropdownRef} className={`relative inline-block text-left ${className}`}>
      {/* Trigger Button */}
      <button
        type='button'
        data-testid='studio-switcher-trigger'
        aria-haspopup='true'
        aria-expanded={isOpen}
        onClick={() => {
          if (!isOpen) {
            void fetchWorkspaces();
          }
          setIsOpen(!isOpen);
        }}
        className='flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-stone-100 transition-colors text-stone-900 font-semibold text-xs cursor-pointer border border-transparent hover:border-stone-200 select-none max-w-[280px] sm:max-w-[340px]'
        title={t('navigation.header.switchStudio', 'Chuyển đổi Studio làm việc')}
      >
        <span className='font-semibold text-stone-900 truncate'>{triggerLabel ?? displayName}</span>
        <ChevronDown
          className={`w-4 h-4 text-stone-400 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-orange-600' : ''
          }`}
        />
      </button>

      {/* Flyout Popover */}
      {isOpen && (
        <div
          data-testid='studio-switcher-dropdown'
          className='absolute left-0 mt-2 w-80 sm:w-88 rounded-xl bg-white border border-stone-200 shadow-2xl py-2 z-50 text-xs animate-in fade-in zoom-in-95 duration-150 origin-top-left'
        >
          {/* Header */}
          <div className='px-3.5 py-1.5 text-xs font-semibold text-stone-400 uppercase tracking-wider flex items-center justify-between border-b border-stone-100 pb-2 mb-1'>
            <span>{t('workspace.studioHub.switcher.title')}</span>
            <span className='text-xs text-stone-500 font-normal'>
              {t('workspace.studioHub.switcher.countStudios', { count: workspaces.length })}
            </span>
          </div>

          {/* Studio List */}
          <div className='max-h-72 overflow-y-auto custom-scrollbar flex flex-col gap-0.5 px-1 py-1'>
            {loading && workspaces.length === 0 ? (
              <div className='py-6 flex flex-col items-center justify-center gap-2 text-stone-500 text-xs'>
                <Loader2 className='w-4 h-4 animate-spin text-orange-600' />
                <span>{t('workspace.studioHub.switcher.loading')}</span>
              </div>
            ) : workspaces.length === 0 ? (
              <div className='py-6 px-4 text-center text-xs text-stone-500'>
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
                        ? 'bg-orange-50/80 text-stone-900 font-medium'
                        : 'text-stone-800 hover:bg-stone-50'
                    }`}
                  >
                    <div className='flex items-center gap-2.5 min-w-0'>
                      {/* Ảnh bìa studio; chưa có/ảnh lỗi thì ô screentone cùng tông với màn chọn studio */}
                      <div
                        className={`size-10 shrink-0 overflow-hidden rounded-lg ring-1 ring-inset ring-black/10 ${
                          isActive ? 'ring-2 ring-orange-400' : ''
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
                          <span className='font-semibold text-stone-900 truncate'>{ws.name}</span>
                          <span
                            className={`ws-role-badge ws-role-${roleKey.toLowerCase()} px-1.5 py-0.5 rounded text-xs font-bold shrink-0`}
                          >
                            {roleBadgeText}
                          </span>
                        </div>
                        <p className='text-xs text-stone-500 mt-0.5 truncate'>
                          {t('workspace.studioHub.switcher.seriesAndMembers', {
                            seriesCount: ws.seriesCount ?? 0,
                            memberCount: ws.memberCount ?? 1,
                          })}
                        </p>
                      </div>
                    </div>
                    {isActive && (
                      <Check className='w-4 h-4 text-orange-600 shrink-0 ml-2 stroke-[2.5]' />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Actions */}
          <div className='my-1.5 border-t border-stone-100' />
          <div className='px-2 flex flex-col gap-1'>
            <button
              type='button'
              data-testid='studio-switcher-create-btn'
              onClick={handleCreateNew}
              className='w-full px-2.5 py-2 text-left flex items-center gap-2 text-orange-600 hover:bg-orange-50 font-medium rounded-lg cursor-pointer transition-colors'
            >
              <Plus className='w-4 h-4' />
              <span>{t('workspace.studioHub.switcher.createNew')}</span>
            </button>
            <button
              type='button'
              data-testid='studio-switcher-view-all-btn'
              onClick={handleViewAll}
              className='w-full px-2.5 py-2 text-left flex items-center gap-2 text-stone-600 hover:bg-stone-50 hover:text-stone-900 font-medium rounded-lg cursor-pointer transition-colors'
            >
              <Grid className='w-4 h-4 text-stone-400' />
              <span>{t('workspace.studioHub.switcher.viewAll')}</span>
            </button>
            <button
              type='button'
              data-testid='studio-switcher-my-work-btn'
              onClick={() => {
                setIsOpen(false);
                navigate('/my-work');
              }}
              className='w-full px-2.5 py-2 text-left flex items-center gap-2 text-stone-600 hover:bg-stone-50 hover:text-stone-900 font-medium rounded-lg cursor-pointer transition-colors'
            >
              <Briefcase className='w-4 h-4 text-stone-400' />
              <span>{t('workspace.myWorkHub.openMyWork')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
