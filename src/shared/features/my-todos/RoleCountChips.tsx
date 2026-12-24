import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { Badge } from '@/shared/ui';
import { workRoleLabel } from '@/shared/lib/workDisplay';
import type { RoleCount } from './mySeriesSummary';

/** Chip vai gộp: "Artist ×2" (hai series), "Letterer" (một series). */
export const RoleCountChips: React.FC<{ roles: readonly RoleCount[]; testId?: string }> = ({
  roles,
  testId,
}) => {
  const { lang } = useTranslation();
  if (roles.length === 0) return null;
  return (
    <span className='flex flex-wrap items-center gap-1' data-testid={testId}>
      {roles.map((r) => (
        <Badge
          key={r.role}
          tone='neutral'
          size='sm'
          title={`${workRoleLabel(r.role, lang)}: ${r.count} series`}
        >
          {workRoleLabel(r.role, lang)}
          {r.count > 1 && ` ×${r.count}`}
        </Badge>
      ))}
    </span>
  );
};
