import type { SurfaceTone } from '@/shared/ui';
import { translate } from '@/lib/i18n';

/**
 * Chuyển đổi mã action kỹ thuật (LOGIN, LOGOUT, SESSIONS_REVOKED, CREATE_SERIES...)
 * sang nhãn tiếng Việt thân thiện với người dùng.
 */
export const formatActionLabel = (action?: string | null): string => {
  if (!action) return '—';
  const upper = action.trim().toUpperCase();

  // Nhóm phiên đăng nhập & bảo mật (mới theo HANDOFF.md 2026-11-03)
  if (upper === 'LOGIN') return translate('shared.auditLog.actions.login');
  if (upper === 'LOGOUT') return translate('shared.auditLog.actions.logout');
  if (upper === 'SESSIONS_REVOKED') return translate('shared.auditLog.actions.sessionsRevoked');
  if (upper === 'REVOKE_SESSION') return translate('shared.auditLog.actions.revokeSession');

  // Nhóm bản ghi kỹ thuật cũ (legacy)
  if (upper === 'CREATE_REFRESHTOKEN')
    return translate('shared.auditLog.actions.createRefreshToken');
  if (upper === 'UPDATE_REFRESHTOKEN')
    return translate('shared.auditLog.actions.updateRefreshToken');

  // Quản trị viên
  if (upper === 'ASSIGN_PRODUCER') return translate('shared.auditLog.actions.assignProducer');
  if (upper === 'ASSIGN_ROLE') return translate('shared.auditLog.actions.assignRole');

  // Thao tác cơ bản
  if (upper === 'CREATE') return translate('shared.auditLog.actions.create');
  if (upper === 'UPDATE') return translate('shared.auditLog.actions.update');
  if (upper === 'DELETE') return translate('shared.auditLog.actions.delete');
  if (upper === 'SUBMIT') return translate('shared.auditLog.actions.submit');
  if (upper === 'APPROVE') return translate('shared.auditLog.actions.approve');
  if (upper === 'REJECT') return translate('shared.auditLog.actions.reject');
  if (upper === 'RESOLVE') return translate('shared.auditLog.actions.resolve');
  if (upper === 'PUBLISH') return translate('shared.auditLog.actions.publish');
  if (upper === 'EXPORT') return translate('shared.auditLog.actions.export');

  // Ghép tiền tố CREATE_/UPDATE_/DELETE_
  if (upper.startsWith('CREATE_')) {
    const entity = upper.slice(7);
    return translate('shared.auditLog.actions.createEntity', {
      entity: formatEntityLabel(entity),
    });
  }
  if (upper.startsWith('UPDATE_')) {
    const entity = upper.slice(7);
    return translate('shared.auditLog.actions.updateEntity', {
      entity: formatEntityLabel(entity),
    });
  }
  if (upper.startsWith('DELETE_')) {
    const entity = upper.slice(7);
    return translate('shared.auditLog.actions.deleteEntity', {
      entity: formatEntityLabel(entity),
    });
  }

  return action;
};

const ENTITY_TRANSLATION_KEYS: Record<string, string> = {
  SESSION: 'shared.auditLog.entities.session',
  USER: 'shared.auditLog.entities.user',
  SERIES: 'shared.auditLog.entities.series',
  PIPELINESTAGE: 'shared.auditLog.entities.pipelineStage',
  STAGE: 'shared.auditLog.entities.pipelineStage',
  CHAPTER: 'shared.auditLog.entities.chapter',
  PAGE: 'shared.auditLog.entities.page',
  PANEL: 'shared.auditLog.entities.panel',
  REFRESHTOKEN: 'shared.auditLog.entities.refreshToken',
  ASSETACCESSLOG: 'shared.auditLog.entities.assetAccessLog',
  NOTIFICATION: 'shared.auditLog.entities.notification',
  WORKSPACEAICONFIG: 'shared.auditLog.entities.workspaceAiConfig',
  PAYMENTTRANSACTION: 'shared.auditLog.entities.paymentTransaction',
  SCRIPTLINE: 'shared.auditLog.entities.scriptLine',
  STAGETASK: 'shared.auditLog.entities.stageTask',
  ASSETREFERENCE: 'shared.auditLog.entities.assetReference',
  ASSET: 'shared.auditLog.entities.asset',
  STAGETRANSITION: 'shared.auditLog.entities.stageTransition',
  SFXVARIANT: 'shared.auditLog.entities.sfxVariant',
  SFXENTRY: 'shared.auditLog.entities.sfxEntry',
  CHAPTEREDITION: 'shared.auditLog.entities.chapterEdition',
  CONSISTENCYFINDING: 'shared.auditLog.entities.consistencyFinding',
  STAGETASKLOT: 'shared.auditLog.entities.stageTaskLot',
  BIBLEREVISIONEVENT: 'shared.auditLog.entities.bibleRevisionEvent',
  BIBLEENTRYREVISION: 'shared.auditLog.entities.bibleEntryRevision',
  STAGETASKSUBMISSION: 'shared.auditLog.entities.stageTaskSubmission',
  CONTENTREVISION: 'shared.auditLog.entities.contentRevision',
  SCRIPTVERSION: 'shared.auditLog.entities.scriptVersion',
  CHAPTERBIBLEBINDING: 'shared.auditLog.entities.chapterBibleBinding',
  SCENE: 'shared.auditLog.entities.scene',
  TRANSLATIONUSAGEENTRY: 'shared.auditLog.entities.translationUsageEntry',
  WORKSPACEMEMBER: 'shared.auditLog.entities.workspaceMember',
  STUDIOPLAN: 'shared.auditLog.entities.studioPlan',
  READERWALLET: 'shared.auditLog.entities.readerWallet',
  CHAPTERENTITLEMENT: 'shared.auditLog.entities.chapterEntitlement',
};

/**
 * Chuyển đổi tên thực thể kỹ thuật (Session, User, Series, PipelineStage...)
 * sang tiếng Việt dễ hiểu.
 */
export const formatEntityLabel = (entity?: string | null): string => {
  if (!entity) return '—';
  const upper = entity.trim().toUpperCase();

  if (upper === 'BIBLEENTRY') return 'Series Bible';
  if (upper === 'WORKSPACE' || upper === 'STUDIOWORKSPACE') return 'Studio';

  const key = ENTITY_TRANSLATION_KEYS[upper];
  return key ? translate(key) : entity;
};

/**
 * Trả về tone màu phù hợp cho AdminBadge
 */
export const getActionTone = (act?: string | null): SurfaceTone => {
  if (!act) return 'neutral';
  const upper = act.trim().toUpperCase();

  // Phiên đăng nhập & bảo mật
  if (upper === 'LOGIN') return 'success';
  if (upper === 'LOGOUT') return 'neutral';
  if (upper === 'SESSIONS_REVOKED' || upper === 'REVOKE_SESSION') return 'danger';

  // Bản ghi mã phiên cũ
  if (upper.includes('REFRESHTOKEN')) return 'neutral';

  // CRUD & workflow
  if (upper.includes('CREATE') || upper.includes('ADD')) return 'success';
  if (upper.includes('DELETE') || upper.includes('REMOVE') || upper.includes('REJECT'))
    return 'danger';
  if (upper.includes('UPDATE') || upper.includes('EDIT')) return 'info';
  if (upper.includes('ASSIGN')) return 'brand';
  if (upper.includes('APPROVE') || upper.includes('RESOLVE')) return 'success';

  return 'neutral';
};

/**
 * Trả về class Tailwind tương ứng cho badge trong AuditLogModal
 */
export const getAuditStatusBadgeClass = (action?: string | null): string => {
  if (!action) return 'bg-studio-hover text-studio-ink-muted border border-studio-line-soft';
  const upper = action.trim().toUpperCase();

  if (upper === 'LOGIN') {
    return 'bg-studio-mint-soft text-studio-success border border-studio-success/30';
  }
  if (upper === 'LOGOUT') {
    return 'bg-studio-hover text-studio-ink-muted border border-studio-line-soft';
  }
  if (upper === 'SESSIONS_REVOKED' || upper === 'REVOKE_SESSION' || upper.includes('REVOKE')) {
    return 'bg-studio-danger-soft text-studio-danger border border-studio-danger/30';
  }
  if (upper.includes('REFRESHTOKEN')) {
    return 'bg-studio-hover text-studio-ink-muted border border-studio-line-soft';
  }
  if (upper.includes('CREATE') || upper.includes('ADD')) {
    return 'bg-studio-mint-soft text-studio-success border border-studio-success/30';
  }
  if (upper.includes('DELETE') || upper.includes('REJECT') || upper.includes('REMOVE')) {
    return 'bg-studio-danger-soft text-studio-danger border border-studio-danger/30';
  }
  if (upper.includes('APPROVE') || upper.includes('RESOLVE')) {
    return 'bg-studio-published-soft text-studio-published border border-studio-published-line';
  }
  if (upper.includes('PUBLISH') || upper.includes('EXPORT')) {
    return 'bg-studio-ai-soft text-studio-ai border border-studio-ai-line';
  }
  if (upper.includes('SUBMIT')) {
    return 'bg-studio-warning-soft text-studio-warning border border-studio-warning-line';
  }

  return 'bg-studio-hover text-studio-ink-muted border border-studio-line-soft';
};
