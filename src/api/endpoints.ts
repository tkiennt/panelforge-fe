/**
 * Tập trung toàn bộ URL endpoints của hệ thống PanelForge.
 * Tránh việc hardcode các chuỗi URL rải rác trong các services.
 */
export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: '/Auth/login',
    REGISTER: '/Auth/register',
    REFRESH: '/Auth/refresh',
    LOGOUT: '/Auth/logout',
    VERIFY_EMAIL: '/Auth/verify-email',
    RESEND_VERIFICATION: '/Auth/resend-verification',
    FORGOT_PASSWORD: '/Auth/forgot-password',
    RESET_PASSWORD: '/Auth/reset-password',
    SETUP_2FA: '/Auth/2fa/setup',
    VERIFY_2FA: '/Auth/2fa/verify',
    DISABLE_2FA: '/Auth/2fa/disable',
    EXTERNAL_LOGIN: '/Auth/external-login',
  },
  WORKSPACES: {
    BASE: '/Workspaces',
    MY_WORKSPACES: '/Workspaces/my-workspaces',
    BY_ID: (id: string) => `/Workspaces/${id}`,
    MEMBERS: (id: string) => `/Workspaces/${id}/members`,
    MEMBER_ROLE: (id: string, userId: string) => `/Workspaces/${id}/members/${userId}/role`,
    USAGE: (id: string) => `/Workspaces/${id}/usage`,
    AUDIT_LOGS: (id: string) => `/Workspaces/${id}/audit-logs`,
    SESSIONS: (id: string) => `/Workspaces/${id}/sessions`,
    REVOKE_SESSION: (id: string, sessionId: string) => `/Workspaces/${id}/sessions/${sessionId}`,
    INVITE: (id: string) => `/Workspaces/${id}/invitations`,
  },
  SERIES: {
    BASE: '/Series',
    BY_WORKSPACE: (workspaceId: string) => `/Workspaces/${workspaceId}/series`,
    BY_ID: (id: string) => `/Series/${id}`,
    COVER: (id: string) => `/Series/${id}/cover`,
    PIPELINE: (id: string) => `/Series/${id}/pipeline`,
    PRESETS: (id: string) => `/Series/${id}/presets`,
  },
  SERIES_WORK: {
    ASSIGNABLE_MEMBERS: (seriesId: string) => `/series/${seriesId}/assignable-members`,
    SLOTS: (seriesId: string) => `/series/${seriesId}/work-slots`,
    SLOT: (seriesId: string, workType: string) => `/series/${seriesId}/work-slots/${workType}`,
    OPEN_WORK: (seriesId: string, userId: string) =>
      `/series/${seriesId}/members/${userId}/open-work`,
  },
  STORY: {
    FACTS: (id: string) => `/series/${id}/story/facts`,
    FACT: (id: string, factId: string) => `/series/${id}/story/facts/${factId}`,
    END_FACT: (id: string, factId: string) => `/series/${id}/story/facts/${factId}/end`,
    OUTLINE: (id: string) => `/series/${id}/story/outline`,
    LINK_GRAPH: (id: string) => `/series/${id}/story/link-graph`,
    ARCS: (id: string) => `/series/${id}/story/arcs`,
    ORDER: (id: string) => `/series/${id}/story/arcs/order`,
    ARC: (id: string, arcId: string) => `/series/${id}/story/arcs/${arcId}`,
    CLOSE: (id: string, arcId: string) => `/series/${id}/story/arcs/${arcId}/close`,
    REOPEN: (id: string, arcId: string) => `/series/${id}/story/arcs/${arcId}/reopen`,
    SUMMARY: (id: string, chapterId: string) => `/series/${id}/story/chapters/${chapterId}/summary`,
    CHAPTER_ARCS: (id: string, chapterId: string) =>
      `/series/${id}/story/chapters/${chapterId}/arcs`,
    STORY_TIME: (id: string, chapterId: string) =>
      `/series/${id}/story/chapters/${chapterId}/story-time`,
    THREADS: (id: string) => `/series/${id}/story/threads`,
    THREAD: (id: string, threadId: string, action = '') =>
      `/series/${id}/story/threads/${threadId}${action && `/${action}`}`,
    REVISIONS: (id: string) => `/series/${id}/story/revisions`,
    REVERT_REVISION: (id: string, revisionId: string) =>
      `/series/${id}/story/revisions/${revisionId}/revert`,
    COMMENTS: (id: string) => `/series/${id}/story/comments`,
    COMMENT_REPLIES: (id: string, commentId: string) =>
      `/series/${id}/story/comments/${commentId}/replies`,
    COMMENT_RESOLVE: (id: string, commentId: string) =>
      `/series/${id}/story/comments/${commentId}/resolve`,
  },
  SCRIPT_POOL: {
    BASE: (seriesId: string) => `/series/${seriesId}/script-pool`,
    REMINDER_DAYS: (seriesId: string) => `/series/${seriesId}/script-pool/reminder-days`,
  },
  CHAPTERS: {
    BY_SERIES: (seriesId: string) => `/Series/${seriesId}/chapters`,
    BY_ID: (id: string) => `/Chapters/${id}`,
    PAGES: (id: string) => `/Chapters/${id}/pages`,
    PUBLISH: (id: string) => `/Chapters/${id}/publish`,
    STORYBOARD: (id: string) => `/chapters/${id}/storyboard`,
  },
  LANGUAGES: '/languages',
  FONTS: '/fonts',
  ADMIN: {
    USERS: '/Admin/users',
    SYSTEM_CONFIG: '/Admin/config',
  },
} as const;
