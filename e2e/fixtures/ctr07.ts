import { expect, request, type BrowserContext, type Page } from '@playwright/test';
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
    dragonball9: '79b35787-8b69-49a0-8558-cc698b497d31',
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
export type TodoKind = 'lot' | 'script' | 'review' | 'edition' | 'bible';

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
  bibleCells?: Array<{ seriesId: string; kind: string; entryId: string | null; isMine: boolean }>;
};
type EditionTask = { workspaceId: string; seriesId: string; chapterId: string };

const API = process.env.E2E_API_URL ?? 'http://localhost:5077/api';
const XHR_HEADERS = { 'X-Requested-With': 'XMLHttpRequest' } as const;
type SessionCookies = Awaited<ReturnType<BrowserContext['cookies']>>;
const sessions = new Map<string, SessionCookies>();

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
  await expect(page).toHaveURL(/\/my-work(?:\?|$)/, { timeout: 15_000 });
  sessions.set(email, await page.context().cookies());
}

async function sessionCookies(email: string): Promise<SessionCookies> {
  const existing = sessions.get(email);
  if (existing?.length) return existing;

  const context = await request.newContext({ extraHTTPHeaders: XHR_HEADERS });
  try {
    const response = await context.post(`${API}/auth/login`, {
      data: { email, password: seedPassword() },
    });
    if (!response.ok()) {
      throw new Error(`CTR-07 API login failed for ${email}: HTTP ${response.status()}`);
    }
    const { requiresTwoFactor } = (await response.json()) as { requiresTwoFactor?: boolean };
    if (requiresTwoFactor) {
      throw new Error(`CTR-07 seed account ${email} requires two-factor authentication`);
    }
    const { cookies } = await context.storageState();
    sessions.set(email, cookies);
    return cookies;
  } finally {
    await context.dispose();
  }
}

export async function openMyWork(page: Page, email: string): Promise<void> {
  await page.context().addCookies(await sessionCookies(email));
  await page.goto('/workspaces', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('app-shell-sidebar').locator('a[href="#/my-work"]').click();
  await expect(page).toHaveURL(/\/my-work(?:\?|$)/, { timeout: 15_000 });
}

/**
 * CASES.md preparation snapshot only (never asserted): writer 6, artist 19, letterer 12.
 * Live expectations always come from /me/work plus /me/edition-tasks.
 */
export async function expectedTodos(email: string): Promise<ExpectedTodo[]> {
  const context = await request.newContext({
    extraHTTPHeaders: XHR_HEADERS,
    storageState: { cookies: await sessionCookies(email), origins: [] },
  });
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
    const bibleRoles = new Map([
      ['ArtistDesign', 'ARTIST'],
      ['WriterComplete', 'WRITER'],
      ['EditorLock', 'EDITOR'],
    ]);

    for (const studio of studios) {
      for (const cell of studio.bibleCells ?? []) {
        const assignedRole = bibleRoles.get(cell.kind);
        if (assignedRole && cell.isMine && cell.entryId) {
          todos.push({
            workspaceId: studio.workspaceId,
            seriesId: cell.seriesId,
            chapterId: '',
            kind: 'bible',
            stageName: 'Bible',
            assignedRole,
          });
        }
      }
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

export async function getNotifications(page: Page, pageSize = 50): Promise<Ctr07Notification[]> {
  const response = await page.request.get(`${API}/notifications`, {
    params: { unreadOnly: false, pageIndex: 1, pageSize },
  });
  if (!response.ok()) {
    throw new Error(`CTR-07 notifications API failed: HTTP ${response.status()}`);
  }
  const payload = (await response.json()) as { items?: Ctr07Notification[] };
  return payload.items ?? [];
}

export async function ctr07Screenshot(
  page: Page,
  role: Ctr07Account,
  level: 1 | 2 | 3 | 4,
): Promise<void> {
  await page.screenshot({ path: `e2e/screenshots/ctr-07/${role}-c${level}.png`, fullPage: true });
}
