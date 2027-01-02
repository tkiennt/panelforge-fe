import type React from 'react';
import { Brush, Briefcase, CheckCheck, PenLine, Type } from 'lucide-react';

export type StudioRoleId = 'producer' | 'writer' | 'artist' | 'letterer' | 'editor';

/**
 * 5 vai trò sản xuất trong Studio (Master Spec V2.6). Chữ hiển thị ở
 * `workspace.reader.studioRoles.<id>.{summary,duty1..3,firstStep1..3}`; tên vai trò dùng `workspace.shelf.role.<id>`.
 */
export const STUDIO_ROLES: { id: StudioRoleId; Icon: React.ElementType; tone: string }[] = [
  {
    id: 'producer',
    Icon: Briefcase,
    tone: 'bg-studio-accent-soft text-studio-accent-hover ring-studio-accent-border',
  },
  { id: 'writer', Icon: PenLine, tone: 'bg-studio-ai-soft text-studio-ai ring-studio-ai-line' },
  { id: 'artist', Icon: Brush, tone: 'bg-studio-info-soft text-studio-info ring-studio-info-line' },
  { id: 'letterer', Icon: Type, tone: 'bg-studio-warning-soft text-studio-warning ring-studio-warning-line' },
  { id: 'editor', Icon: CheckCheck, tone: 'bg-studio-mint-soft text-studio-success ring-studio-success/30' },
];

/** Vai trò từ BE (`ARTIST`, `Artist`...) → id hiển thị; vai trò lạ trả về null. */
export function toStudioRoleId(raw?: string | null): StudioRoleId | null {
  const id = (raw ?? '').trim().toLowerCase();
  return STUDIO_ROLES.some((r) => r.id === id) ? (id as StudioRoleId) : null;
}

export const studioRoleMeta = (id: StudioRoleId) => STUDIO_ROLES.find((r) => r.id === id)!;
