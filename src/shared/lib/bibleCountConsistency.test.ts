import { describe, expect, it } from 'vitest';
import { bibleCell } from '@/test/bibleCells';
import type { BibleWorkCellDto } from '@/types/pipeline';
import { isMyBibleTodoCell, todosFromMyWork } from '@/shared/lib/myTodos';
import {
  boardTaskFromBibleCell,
  isAssignable,
  isMine,
} from '@/shared/features/task-board/taskBoardModel';

/**
 * TASK-44.5: số việc Bible phải khớp giữa badge sidebar, Việc của tôi và bộ lọc "Của tôi"
 * trên Bảng việc, cho từng vai, qua cả vòng Writer nháp → Artist nộp → Editor trả sửa →
 * Artist nộp lại → Editor khoá. Ô theo đúng hình BE trả (isMine do BE tính theo vai Series).
 */
type Role = 'ARTIST' | 'EDITOR' | 'WRITER' | 'PRODUCER';
const series = { id: 's1', title: 'Kiếm Sĩ Mực', colorClass: '' };
const gate = (mine: boolean) =>
  bibleCell({
    kind: 'GateBlock',
    isMine: mine,
    entryId: null,
    revisionId: null,
    chapterId: 'c1',
    chapterNumber: 1,
    blockerCount: 1,
  });

/** Ô BE trả cho từng vai sau mỗi bước, và số việc đúng của vai đó. */
const cycle: {
  step: string;
  cells: Record<Role, BibleWorkCellDto[]>;
  expected: Record<Role, number>;
}[] = [
  {
    step: 'Writer tạo nháp (stub chưa định nghĩa)',
    cells: {
      WRITER: [bibleCell({ kind: 'WriterComplete', isMine: true, revisionId: null }), gate(false)],
      ARTIST: [bibleCell({ kind: 'WriterComplete', isMine: false, revisionId: null }), gate(false)],
      EDITOR: [bibleCell({ kind: 'WriterComplete', isMine: false, revisionId: null }), gate(false)],
      PRODUCER: [
        bibleCell({ kind: 'WriterComplete', isMine: false, revisionId: null }),
        gate(true),
      ],
    },
    expected: { WRITER: 1, ARTIST: 0, EDITOR: 0, PRODUCER: 0 },
  },
  {
    step: 'Artist cần vẽ',
    cells: {
      WRITER: [bibleCell({ isMine: false }), gate(false)],
      ARTIST: [bibleCell({ isMine: true }), gate(false)],
      EDITOR: [bibleCell({ isMine: false }), gate(false)],
      PRODUCER: [bibleCell({ isMine: false }), gate(true)],
    },
    expected: { WRITER: 0, ARTIST: 1, EDITOR: 0, PRODUCER: 0 },
  },
  {
    step: 'Artist nộp concept → Editor duyệt',
    cells: {
      WRITER: [bibleCell({ kind: 'EditorLock', status: 'ConceptSubmitted', isMine: false })],
      ARTIST: [bibleCell({ kind: 'EditorLock', status: 'ConceptSubmitted', isMine: false })],
      EDITOR: [bibleCell({ kind: 'EditorLock', status: 'ConceptSubmitted', isMine: true })],
      PRODUCER: [bibleCell({ kind: 'EditorLock', status: 'ConceptSubmitted', isMine: false })],
    },
    expected: { WRITER: 0, ARTIST: 0, EDITOR: 1, PRODUCER: 0 },
  },
  {
    step: 'Editor trả sửa → Artist vẽ lại',
    cells: {
      WRITER: [bibleCell({ status: 'ReworkRequired', isMine: false })],
      ARTIST: [bibleCell({ status: 'ReworkRequired', isMine: true, reworkFeedback: 'Áo sai màu' })],
      EDITOR: [bibleCell({ status: 'ReworkRequired', isMine: false })],
      PRODUCER: [bibleCell({ status: 'ReworkRequired', isMine: false })],
    },
    expected: { WRITER: 0, ARTIST: 1, EDITOR: 0, PRODUCER: 0 },
  },
  {
    step: 'Artist nộp lại → Editor (chính Editor vẽ concept thì không phải việc của Editor đó)',
    cells: {
      WRITER: [bibleCell({ kind: 'EditorLock', status: 'ConceptSubmitted', isMine: false })],
      ARTIST: [bibleCell({ kind: 'EditorLock', status: 'ConceptSubmitted', isMine: false })],
      EDITOR: [
        bibleCell({
          kind: 'EditorLock',
          status: 'ConceptSubmitted',
          isMine: false,
          conceptArtistUserId: 'editor-1',
        }),
      ],
      PRODUCER: [bibleCell({ kind: 'EditorLock', status: 'ConceptSubmitted', isMine: false })],
    },
    expected: { WRITER: 0, ARTIST: 0, EDITOR: 0, PRODUCER: 0 },
  },
  {
    step: 'Editor khoá Canon',
    cells: { WRITER: [], ARTIST: [], EDITOR: [], PRODUCER: [] },
    expected: { WRITER: 0, ARTIST: 0, EDITOR: 0, PRODUCER: 0 },
  },
];

const roles: Role[] = ['WRITER', 'ARTIST', 'EDITOR', 'PRODUCER'];

describe('Đối chiếu số việc Bible trên các bề mặt (TASK-44.5)', () => {
  for (const { step, cells, expected } of cycle) {
    for (const role of roles) {
      it(`${step} · ${role}`, () => {
        const all = cells[role];
        // Badge sidebar: GET work-cells?mine=true rồi lọc như AppShell.
        const badge = all.filter(isMyBibleTodoCell).length;
        // Việc của tôi xuyên studio / series: /api/me/work trả bibleCells đã lọc isMine.
        const todos = todosFromMyWork([
          {
            workspaceId: 'ws1',
            workspaceName: 'Studio',
            lots: [],
            reviewQueue: [],
            bibleCells: all.filter((c) => c.isMine),
          },
        ]).filter((t) => t.kind === 'bible');
        // Bảng việc: GET work-cells?mine=false, bộ lọc "Của tôi".
        const board = all.map((c) => boardTaskFromBibleCell(c, series));
        const boardMine = board.filter((t) => isMine(t, 'viewer'));

        expect(badge).toBe(expected[role]);
        expect(todos).toHaveLength(expected[role]);
        expect(boardMine).toHaveLength(expected[role]);
        // Bấm từ Việc của tôi hay Bảng việc đều mở cùng mục/thời kỳ.
        expect(todos.map((t) => t.href).sort()).toEqual(boardMine.map((t) => t.href).sort());
        // Producer chỉ xem: không gán được thẻ Bible nào.
        expect(board.some(isAssignable)).toBe(false);
      });
    }
  }

  it('đường dẫn mở đúng mục và thời kỳ; GateBlock mở tab Tiền kỳ của chương', () => {
    const [todo] = todosFromMyWork([
      {
        workspaceId: 'ws1',
        workspaceName: 'Studio',
        lots: [],
        reviewQueue: [],
        bibleCells: [bibleCell({ entryId: 'b9', revisionId: 'r9' })],
      },
    ]);
    expect(todo.href).toContain('workbench=b9');
    expect(todo.href).toContain('revisionId=r9');
    const gateTask = boardTaskFromBibleCell(gate(true), series);
    expect(gateTask.href).toContain('c1');
    expect(gateTask.href).toContain('tab=pre');
    expect(isMine(gateTask, 'viewer')).toBe(false);
  });
});
