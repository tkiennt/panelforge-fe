import { describe, expect, it } from 'vitest';
import type { MyWorkStudioDto, NotificationDto } from '@/types';
import {
  groupNotifications,
  daysUntil,
  buildNotificationWorkIndex,
  findNotificationWork,
  prioritizeNotifications,
} from './notificationDetails';

const n = (p: Partial<NotificationDto>): NotificationDto => ({
  id: 'n',
  type: 'AssignmentApproved',
  title: '',
  message: '',
  readAt: null,
  createdAt: '2026-12-01T00:00:00Z',
  ...p,
});

const studios = [
  {
    workspaceId: 'ws',
    workspaceName: 'Moon Studio',
    lots: [
      {
        id: 'lot-1',
        seriesId: 's',
        seriesTitle: 'Moon',
        chapterId: 'c1',
        chapterNumber: 3,
        chapterTitle: 'Rain',
        pipelineStageId: 'st-ink',
        stageName: 'Inking',
        stageOrder: 2,
        assignedRole: 'Artist',
        brief: 'Đậm nét',
        dueDate: '2026-12-10',
        status: 'InProgress',
        isOverdue: false,
        tasks: [
          {
            id: 't-5',
            pageNumber: 5,
            status: 'InProgress',
            isStartable: true,
            isInputOutdated: false,
          },
          {
            id: 't-6',
            pageNumber: 6,
            status: 'ReworkRequired',
            isStartable: true,
            isInputOutdated: false,
            lastDecisionComment: 'Sửa tay nhân vật',
          },
        ],
      },
    ],
    reviewQueue: [
      {
        taskId: 'r-1',
        seriesId: 's',
        seriesTitle: 'Moon',
        chapterId: 'c2',
        chapterNumber: 4,
        pipelineStageId: 'st-pen',
        stageName: 'Pencil',
        pageNumber: 2,
        status: 'Submitted',
      },
    ],
  },
] as unknown as MyWorkStudioDto[];

describe('notification details', () => {
  const index = buildNotificationWorkIndex(studios);

  it('matches a notification to its task, then chapter+stage, then chapter', () => {
    expect(findNotificationWork(n({ assignmentId: 't-6' }), index)).toMatchObject({
      workspaceName: 'Moon Studio',
      stageName: 'Inking',
      pageNumbers: [6],
      feedback: 'Sửa tay nhân vật',
      dueDate: '2026-12-10',
    });
    expect(
      findNotificationWork(n({ chapterId: 'c1', stageId: 'st-ink' }), index)?.pageNumbers,
    ).toEqual([5, 6]);
    expect(findNotificationWork(n({ assignmentId: 'r-1' }), index)?.stageName).toBe('Pencil');
    expect(findNotificationWork(n({ chapterId: 'zzz' }), index)).toBeUndefined();
  });

  it('sorts urgent before action before info, unread first, nearest due first', () => {
    const sorted = prioritizeNotifications(
      [
        n({ id: 'info', type: 'ChapterPublished', createdAt: '2026-12-05T00:00:00Z' }),
        n({ id: 'assigned-read', type: 'AssignmentAssigned', readAt: '2026-12-02T00:00:00Z' }),
        n({ id: 'assigned-nodue', type: 'AssignmentAssigned' }),
        n({ id: 'assigned-due', type: 'AssignmentAssigned', assignmentId: 't-5' }),
        n({ id: 'overdue', type: 'AssignmentOverdue' }),
      ],
      index,
    );
    expect(sorted.map((s) => s.notification.id)).toEqual([
      'overdue',
      'assigned-due',
      'assigned-nodue',
      'assigned-read',
      'info',
    ]);
    expect(sorted.map((s) => s.priority)).toEqual(['urgent', 'action', 'action', 'action', 'info']);
  });

  it('puts completed tasks after everything else, even urgent ones', () => {
    const sorted = prioritizeNotifications(
      [
        n({ id: 'done', type: 'AssignmentOverdue', isCompleted: true }),
        n({ id: 'info', type: 'ChapterPublished' }),
      ],
      index,
    );
    expect(sorted.map((s) => [s.notification.id, s.completed])).toEqual([
      ['info', false],
      ['done', true],
    ]);
  });

  it('treats any notification whose task is overdue as urgent', () => {
    const overdueIndex = buildNotificationWorkIndex([
      { ...studios[0], lots: [{ ...studios[0].lots[0], isOverdue: true }] },
    ] as MyWorkStudioDto[]);
    expect(
      prioritizeNotifications(
        [n({ type: 'AssignmentUpdated', assignmentId: 't-5' })],
        overdueIndex,
      )[0].priority,
    ).toBe('urgent');
  });
});

describe('daysUntil', () => {
  it('counts calendar days, negative when overdue', () => {
    const now = new Date(2026, 11, 8, 23, 0);
    expect(daysUntil('2026-12-08', now)).toBe(0);
    expect(daysUntil('2026-12-10', now)).toBe(2);
    expect(daysUntil('2026-12-05', now)).toBe(-3);
  });
});

describe('groupNotifications', () => {
  const group = (items: Partial<NotificationDto>[]) =>
    groupNotifications(
      prioritizeNotifications(
        items.map((p, i) => n({ id: String(i), type: 'PreProductionIdle', chapterId: 'c', ...p })),
        buildNotificationWorkIndex([]),
      ),
    );
  it('keeps the newest occurrence first even if already read and separates completed work and chapters', () => {
    const rows = group([
      {},
      { createdAt: '2026-12-02T00:00:00Z', readAt: 'now' },
      { chapterId: 'd' },
      { isCompleted: true },
    ]);
    expect(rows.map((r) => r.items.map((p) => p.notification.id))).toEqual([
      ['1', '0'],
      ['2'],
      ['3'],
    ]);
  });
  it('groups only matching system messages at the same place', () => {
    const ai = { type: 'AiRunCompleted', title: 'Workflow AI đã hoàn tất' };
    const canon = { type: 'ReviewQueueStale', chapterId: null, seriesId: 's' };
    const rows = group([
      ai,
      { ...ai, message: 'another run' },
      { ...ai, title: 'Image ready' },
      { ...canon, title: 'Concept X chờ khoá Canon quá 48 giờ', bibleEntryId: 'a' },
      { ...canon, title: 'Concept Y chờ khoá Canon quá 48 giờ', bibleEntryId: 'b' },
      { ...canon, title: 'Chờ duyệt' },
      { chapterId: null },
      { chapterId: null },
    ]);
    expect(rows.filter((r) => r.items.length === 2)).toHaveLength(2);
    expect(rows).toHaveLength(6);
  });
  it('groups repeated results with the same title even when their messages differ', () => {
    const approved = { type: 'AssignmentApproved', title: 'Ô việc của bạn đã được duyệt' };
    expect(
      group([
        { ...approved, message: 'Trang 1' },
        { ...approved, message: 'Trang 2' },
      ]),
    ).toHaveLength(1);
  });
  it.each([
    'AssignmentChangesRequested',
    'PaymentReceived',
    'WorkspaceInvitation',
    'ConceptCommentAdded',
    'BibleConceptReworkRequested',
    'OrderRejected',
  ])('never combines personal results: %s', (type) => {
    expect(group([{ type }, { type }])).toHaveLength(2);
  });
});
