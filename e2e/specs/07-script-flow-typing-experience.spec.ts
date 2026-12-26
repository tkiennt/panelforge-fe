import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('E2E: Kịch Bản Phân Cảnh & Trải Nghiệm Soạn Thảo (Script Flow Typing Experience)', () => {
  const seriesId = 'series-one-piece-live';
  const chapterId = 'chap-test-01';
  const sceneId = 'scene-01';

  const mockSeries = [
    {
      id: seriesId,
      title: 'Tokyo Cyberpunk 2088',
      synopsis: 'Manga Production Scripting Test',
      chaptersCount: 1,
      format: 'B5 Tankōbon',
      genre: 'Action, Sci-Fi',
      createdAt: '2026-10-01T00:00:00Z',
    },
  ];

  const mockChapters = [
    {
      id: chapterId,
      seriesId: seriesId,
      chapterNumber: 1,
      title: 'Chương 1: Khởi Đầu Trong Mưa',
      targetReleaseDate: '2026-12-01',
      versionVector: 1,
      createdAt: '2026-10-01T00:00:00Z',
      scenesCount: 1,
      pagesCount: 1,
      status: 'InProduction',
      isScriptFrozen: false,
      outline: 'Cuộc gặp gỡ định mệnh trong con hẻm Tokyo.',
    },
  ];

  const mockSceneDetail = {
    id: sceneId,
    chapterId: chapterId,
    sceneNumber: 1,
    heading: 'CON HẺM SHINJUKU - ĐÊM MƯA',
    summary: 'Minh gặp gỡ người liên lạc bí ẩn.',
    createdAt: '2026-10-01T00:00:00Z',
    scriptLinesCount: 0,
    pagesCount: 1,
    scriptLines: [],
  };

  const mockBible = {
    id: 'bible-01',
    seriesId: seriesId,
    entries: [
      {
        id: 'chr-minh',
        seriesBibleId: 'bible-01',
        category: 0,
        code: 'CHR-MINH',
        name: 'Minh',
        subtitle: 'Nhân vật chính',
        description: 'Chiến binh cyberpunk với cánh tay cơ khí.',
        detailsJson: '{}',
        referenceImageUrl: '',
        isActive: true,
        priority: 1,
      },
    ],
  };

  const setupMocks = async (page: any) => {
    await page.route(
      (url: URL) => url.pathname.toLowerCase().startsWith('/api/'),
      async (route: any) => {
        const req = route.request();
        const headers = {
          'access-control-allow-origin': req.headers().origin ?? 'http://localhost:3000',
          'access-control-allow-credentials': 'true',
          'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*',
          'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        };
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        const p = new URL(req.url()).pathname.toLowerCase();
        const respond = (data: unknown, status = 200) =>
          route.fulfill({
            status,
            headers,
            contentType: 'application/json',
            body: JSON.stringify(data),
          });

        if (p.endsWith('/notifications')) {
          return respond({ items: [], unreadCount: 0, totalCount: 0 });
        }
        if (p.endsWith('/me/series')) {
          return respond([]);
        }
        if (p.endsWith('/auth/me')) {
          return respond({
            id: 'writer-id',
            email: 'writer@panelforge.com',
            fullName: 'Nguyễn Kịch Bản (Writer)',
            role: 'User',
            canCreateStudio: true,
          });
        }
        if (p.endsWith('/workspaces') || p.endsWith('/workspaces/my-workspaces')) {
          return respond([
            {
              id: 'ws-test-01',
              name: 'Studio Cyber Manga',
              slug: 'studio-cyber',
              isOwner: false,
              currentUserRole: 'WRITER',
              memberCount: 3,
              seriesCount: 1,
              createdAt: '2026-10-01T00:00:00Z',
            },
          ]);
        }
        if (p.endsWith('/workspaces/ws-test-01')) {
          return respond({
            id: 'ws-test-01',
            name: 'Studio Cyber Manga',
            slug: 'studio-cyber',
            isOwner: false,
            currentUserRole: 'WRITER',
            memberCount: 3,
            seriesCount: 1,
            createdAt: '2026-10-01T00:00:00Z',
          });
        }
        if (p.endsWith('/workspaces/ws-test-01/series') || p.endsWith('/series')) {
          return respond(mockSeries);
        }
        if (p.endsWith(`/series/${seriesId}`)) {
          return respond({ ...mockSeries[0], currentUserRole: 'WRITER' });
        }
        if (p.includes(`/series/${seriesId}/chapters`)) {
          return respond({
            items: mockChapters,
            totalCount: 1,
            pageIndex: 1,
            pageSize: 50,
            totalPages: 1,
          });
        }
        if (p.endsWith(`/chapters/${chapterId}`)) {
          return respond(mockChapters[0]);
        }
        if (p.includes('/bible-gate')) {
          return respond({ isEligible: true, warnings: [] });
        }
        if (p.includes(`/chapters/${chapterId}/scenes`)) {
          return respond([mockSceneDetail]);
        }
        if (p.endsWith(`/scenes/${sceneId}`)) {
          return respond(mockSceneDetail);
        }
        if (p.endsWith(`/series/${seriesId}/bible`)) {
          return respond(mockBible);
        }
        if (p.includes('/lines/batch')) {
          return respond({ success: true, count: 5 });
        }
        if (p.includes('/working-copy')) {
          return respond(null);
        }
        if (p.endsWith('/story/outline')) {
          return respond({ seriesId, arcs: [], chapters: [] });
        }
        if (p.includes('/cast')) {
          return respond({ chapterId, items: [] });
        }
        return respond([]);
      },
    );
  };

  test('Soạn thảo thử kịch bản, kiểm tra Lời dẫn chuyện xuống dòng không in nghiêng & xóa Panel/Page bằng Backspace', async ({
    page,
  }) => {
    // 1. Cài đặt mock state và điều hướng vào trình soạn thảo
    await page.addInitScript(() => {
      localStorage.setItem(
        'user',
        JSON.stringify({
          id: 'writer-id',
          email: 'writer@panelforge.com',
          fullName: 'Nguyễn Kịch Bản (Writer)',
          role: 'User',
          canCreateStudio: true,
        }),
      );
      localStorage.setItem('userRole', 'USER');
      localStorage.setItem('workspaceRole', 'WRITER');
      localStorage.setItem('token', 'mock-writer-token');
      localStorage.setItem('pf_app_session_started', 'true');
      sessionStorage.setItem('pf_app_session_started', 'true');
      localStorage.setItem('pf_remember_device', 'true');
      localStorage.setItem(
        'activeWorkspace',
        JSON.stringify({
          id: 'ws-test-01',
          name: 'Studio Cyber Manga',
          currentUserRole: 'WRITER',
        }),
      );
    });

    await setupMocks(page);

    const targetUrl = `/workspaces/ws-test-01/series/${seriesId}/script/editor?chapterId=${chapterId}`;
    await page.goto(targetUrl, { waitUntil: 'networkidle' });

    // 2. Chờ trình soạn thảo Tiptap sẵn sàng
    const editor = page.locator('.paper-editor-sheet .ProseMirror');
    await expect(editor).toBeVisible({ timeout: 15000 });

    // Tiêu đề trang đầu tiên phải xuất hiện (data-el="page")
    const pageBlocks = editor.locator('[data-el="page"]');
    const firstPageHeading = pageBlocks.first();
    await expect(firstPageHeading).toBeVisible();

    // Đảm bảo thanh công cụ không còn nút "Chỉ dẫn" và có nút Lời dẫn (data-element="action")
    await expect(
      page.locator('#script-flow-editor-toolbar button:has-text("Chỉ dẫn")'),
    ).toHaveCount(0);
    await expect(
      page.locator('#script-flow-editor-toolbar button[data-element="action"]'),
    ).toBeVisible();
    await expect(editor.locator('[data-el="stage_direction"]')).toHaveCount(0);

    // 3. SOẠN THẢO THỬ 1 ĐOẠN KỊCH BẢN CHUẨN:
    // Từ dòng Trang 1 -> Enter tạo Panel -> Enter tạo Lời dẫn (action)
    await firstPageHeading.click();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    const actionBlock = editor.locator('[data-el="action"]').first();
    await expect(actionBlock).toBeVisible();
    await page.keyboard.type('Đêm đã về khuya, những ngọn đèn neon le lói.');
    await page.keyboard.press('Enter');

    // 4. KIỂM TRA ĐIỀU KIỆN 1: Sau khi Lời dẫn Enter xuống dòng, dòng mới vẫn là khối lời dẫn, cùng kiểu chữ với dòng trước
    const actionBlocks = editor.locator('[data-el="action"]');
    await expect(actionBlocks.first()).toContainText('Đêm đã về khuya');
    const nextAction = actionBlocks.last();
    await expect(nextAction).toBeVisible();
    const fontStyle = (el: Element) => getComputedStyle(el).fontStyle;
    await expect(actionBlocks).toHaveCount(2);
    expect(await nextAction.evaluate(fontStyle)).toBe(
      await actionBlocks.first().evaluate(fontStyle),
    );

    await page.keyboard.type('Gió lạnh thổi qua từng con hẻm vắng.');
    // Tab từ dòng có chữ -> chèn dòng Nhân vật, gõ tên -> Enter -> dòng Thoại
    await page.keyboard.press('Tab');
    await page.keyboard.type('Minh');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Chúng ta phải nhanh lên!');
    await expect(editor.locator('[data-el="character"]').last()).toContainText('Minh');
    await expect(editor.locator('[data-el="dialogue"]').last()).toContainText(
      'Chúng ta phải nhanh lên!',
    );

    // 5. KIỂM TRA ĐIỀU KIỆN 2: XÓA PANEL VÀ PAGE BẰNG BACKSPACE
    // 5.1 Thêm Trang 2 bằng nút loại dòng Trang trên thanh công cụ
    await page.keyboard.press('Enter');
    await page.locator('#script-flow-editor-toolbar button[data-element="page"]').click();
    await expect(pageBlocks).toHaveCount(2);

    // Nhấn Backspace tại dòng Trang 2 trống -> Trang 2 bị xóa hoàn toàn
    await page.keyboard.press('Backspace');
    await expect(pageBlocks).toHaveCount(1);

    // 5.2 Thêm Panel bằng nút Panel trên thanh công cụ rồi xóa bằng Backspace
    const panelBlocks = editor.locator('[data-el="panel"]');
    const panelCountBefore = await panelBlocks.count();
    await page.keyboard.press('Enter');
    await page.locator('#script-flow-editor-toolbar button[data-element="panel"]').click();
    await expect(panelBlocks).toHaveCount(panelCountBefore + 1);
    await page.keyboard.press('Backspace');
    await expect(panelBlocks).toHaveCount(panelCountBefore);

    // 5.3 KIỂM TRA KHÔNG THỂ XÓA TIÊU ĐỀ TRANG ĐẦU TIÊN (TRANG 1)
    await firstPageHeading.click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await expect(pageBlocks.first()).toBeVisible();

    // 6. Chụp ảnh màn hình bằng chứng trải nghiệm soạn kịch bản mượt mà
    const screenshotsDir = path.join(process.cwd(), 'e2e/screenshots');
    if (!fs.existsSync(screenshotsDir)) {
      fs.mkdirSync(screenshotsDir, { recursive: true });
    }
    await page.screenshot({
      path: path.join(screenshotsDir, 'script-editor-typing-experience.png'),
      fullPage: true,
    });
  });
});
