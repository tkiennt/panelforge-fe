import { request, type APIRequestContext, type Page } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';

export const CTR07 = {
  workspaces: {
    toei: '437d4b54-9415-4330-b9d2-379af895896f',
    komaForge: 'b1000000-0000-0000-0000-000000000001',
  },
  series: {
    dragonball: 'ee7b76c5-5608-412e-92d6-2067f297bd61',
    onePiece: 'c5f7f25d-048a-4512-9208-60e577e2b881',
    naruto: '6d7bbf78-fce0-4870-9fa7-427eba501e81',
    twoStudios: '1149835f-70ea-4a80-aa73-d15aecd779ef',
  },
  chapters: {
    dragonball1: '7b636bb0-a02e-4ea4-9807-2579a32b9f0b',
    dragonball7: '02f3a61b-87e0-44fa-be59-ffc842b531ff',
    onePiece1: 'a1b2c3d4-1111-2222-3333-444455556666',
    twoStudios1: '67a5346a-a135-4c5a-bf50-20c6536e8213',
  },
  accounts: {
    writer: 'writer@panelforge.com',
    artist: 'artist@panelforge.com',
    letterer: 'letterer@panelforge.com',
  },
} as const;

export type Ctr07Account = keyof typeof CTR07.accounts;
export type TodoKind = 'lot' | 'script' | 'review' | 'edition';

export interface ExpectedTodo {
  workspaceId: string;
  seriesId: string;
  chapterId: string;
  kind: TodoKind;
  stageName: string;
  assignedRole: string;
}

export interface Ctr07Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  chapterId?: string | null;
  readAt?: string | null;
}

type WorkCell = { status: string };
type WorkLot = {
  status: string;
  seriesId: string;
  chapterId: string;
  stageName: string;
  assignedRole: string;
  tasks: WorkCell[];
};
type WorkStudio = {
  workspaceId: string;
  lots?: WorkLot[];
  scriptChapters?: Array<{ seriesId: string; chapterId: string }> | null;
  reviewQueue?: Array<{ seriesId: string; chapterId: string; stageName: string }>;
};
type EditionTask = { workspaceId: string; seriesId: string; chapterId: string };

const API = process.env.E2E_API_URL ?? 'http://localhost:5077/api';
const XHR_HEADERS = { 'X-Requested-With': 'XMLHttpRequest' } as const;

export function seedPassword(): string {
  const password = process.env.E2E_SEED_PASSWORD;
  if (!password && process.env.CTR07_E2E) {
    throw new Error('CTR07_E2E is set but E2E_SEED_PASSWORD is missing');
  }
  return password ?? '';
}

export async function loginAs(page: Page, email: string): Promise<void> {
  const login = new LoginPage(page);
  await login.goto();
  await login.login(email, seedPassword());
  await page.waitForURL(/\/my-work(?:\?|$)/, { timeout: 15_000 });
}

async function authorizedContext(email: string): Promise<APIRequestContext> {
  const context = await request.newContext({ extraHTTPHeaders: XHR_HEADERS });
  const response = await context.post(`${API}/auth/login`, {
    data: { email, password: seedPassword() },
  });
  if (!response.ok()) {
    const body = await response.text();
    await context.dispose();
    throw new Error(`CTR-07 API login failed for ${email}: ${response.status()} ${body}`);
  }
  const payload = (await response.json()) as { token?: string };
  if (!payload.token) {
    await context.dispose();
    throw new Error(`CTR-07 API login for ${email} returned no token`);
  }
  await context.dispose();
  return request.newContext({
    extraHTTPHeaders: { ...XHR_HEADERS, Authorization: `Bearer ${payload.token}` },
  });
}

/**
 * CASES.md preparation snapshot only (never asserted): writer 6, artist 19, letterer 12.
 * Live expectations always come from /me/work plus /me/edition-tasks.
 */
export async function expectedTodos(email: string): Promise<ExpectedTodo[]> {
  const context = await authorizedContext(email);
  try {
    const [workResponse, editionResponse] = await Promise.all([
      context.get(`${API}/me/work`),
      context.get(`${API}/me/edition-tasks`),
    ]);
    if (!workResponse.ok() || !editionResponse.ok()) {
      throw new Error(
        `CTR-07 count API failed for ${email}: work=${workResponse.status()}, editions=${editionResponse.status()}`,
      );
    }

    const studios = (await workResponse.json()) as WorkStudio[];
    const editions = (await editionResponse.json()) as EditionTask[];
    const todos: ExpectedTodo[] = [];

    for (const studio of studios) {
      for (const lot of studio.lots ?? []) {
        const isOpen =
          lot.status === 'Active' &&
          lot.tasks.some((task) => !['Approved', 'Cancelled'].includes(task.status));
        if (isOpen) {
          todos.push({
            workspaceId: studio.workspaceId,
            seriesId: lot.seriesId,
            chapterId: lot.chapterId,
            kind: 'lot',
            stageName: lot.stageName,
            assignedRole: lot.assignedRole,
          });
        }
      }
      for (const chapter of studio.scriptChapters ?? []) {
        todos.push({
          workspaceId: studio.workspaceId,
          seriesId: chapter.seriesId,
          chapterId: chapter.chapterId,
          kind: 'script',
          stageName: 'Script',
          assignedRole: 'WRITER',
        });
      }
      for (const item of studio.reviewQueue ?? []) {
        todos.push({
          workspaceId: studio.workspaceId,
          seriesId: item.seriesId,
          chapterId: item.chapterId,
          kind: 'review',
          stageName: item.stageName,
          assignedRole: 'EDITOR',
        });
      }
    }
    for (const edition of editions) {
      todos.push({
        workspaceId: edition.workspaceId,
        seriesId: edition.seriesId,
        chapterId: edition.chapterId,
        kind: 'edition',
        stageName: 'Translate',
        assignedRole: 'LETTERER',
      });
    }
    return todos;
  } finally {
    await context.dispose();
  }
}

export async function getNotifications(
  email: string,
  pageSize = 100,
): Promise<Ctr07Notification[]> {
  const context = await authorizedContext(email);
  try {
    const response = await context.get(`${API}/notifications`, {
      params: { unreadOnly: false, pageIndex: 1, pageSize },
    });
    if (!response.ok()) {
      throw new Error(`CTR-07 notifications API failed for ${email}: ${response.status()}`);
    }
    const payload = (await response.json()) as { items?: Ctr07Notification[] };
    return payload.items ?? [];
  } finally {
    await context.dispose();
  }
}

export async function ctr07Screenshot(
  page: Page,
  role: Ctr07Account,
  level: 1 | 2 | 3 | 4,
): Promise<void> {
  await page.screenshot({ path: `e2e/screenshots/ctr-07/${role}-c${level}.png`, fullPage: true });
}
