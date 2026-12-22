import { test, expect } from '@playwright/test';

test.describe('E2E: Series Bible Multi-Role Collaboration (Writer & Artist)', () => {
  const seriesId = 'series-one-piece-live';
  const entityId = 'ent-nami-test';

  const mockSeries = [
    {
      id: seriesId,
      title: 'One Piece Live',
      synopsis: 'Manga Production Serial Test',
      chaptersCount: 15,
      format: 'B5 Tankōbon',
      genre: 'Action, Adventure',
      createdAt: '2026-10-01T00:00:00Z',
    },
  ];

  let currentRevisions: any[] = [];

  test.beforeEach(() => {
    currentRevisions = [
      {
        id: 'rev-1',
        bibleEntryId: entityId,
        versionNumber: 1,
        summary: 'Khởi tạo nhân vật Nami',
        stageName: 'Lúc nhỏ',
        effectiveFromChapterNumber: 1,
        effectiveToChapterNumber: 14,
        referenceImageUrl: '',
        reviewStatus: 'Draft',
        isLocked: false,
        isInitialVersion: true,
        contentHash: 'a1b2c3d4e5f678901234567890abcdef1234567890abcdef1234567890abcdef',
        createdAt: '2026-10-15T00:00:00Z',
        events: [],
      },
    ];
  });

  const getMockBible = () => ({
    id: 'bible-01',
    seriesId: seriesId,
    entries: [
      {
        id: entityId,
        seriesBibleId: 'bible-01',
        category: 'Character',
        code: 'CHR-NAMI',
        name: 'Nami',
        subtitle: 'Hoa Tiêu',
        description: 'Mặc áo cam, tóc cam ngắn.',
        detailsJson: JSON.stringify({
          Attributes: {
            age: '10 tuổi',
            height: '140 cm',
            traits: 'Tóc cam ngắn, thích quýt và tiền vàng.',
          },
        }),
        referenceImageUrl: currentRevisions[currentRevisions.length - 1].referenceImageUrl || '',
        effectiveRevision: currentRevisions[currentRevisions.length - 1],
        isActive: true,
        priority: 1,
      },
    ],
  });

  const setupMockRoutes = async (page: any, role: 'Writer' | 'Artist') => {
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
            id: role === 'Writer' ? 'writer-id' : 'artist-id',
            email: role === 'Writer' ? 'writer@panelforge.com' : 'artist@panelforge.com',
            fullName: role === 'Writer' ? 'Kịch Bản Viên (Writer)' : 'Họa Sĩ (Artist)',
            role: 'User',
            canCreateStudio: true,
          });
        }
        if (p.endsWith('/workspaces') || p.endsWith('/workspaces/my-workspaces')) {
          return respond([
            {
              id: 'ws-test-01',
              name: 'Studio Test Workspace',
              slug: 'studio-test',
              isOwner: false,
              currentUserRole: role === 'Writer' ? 'WRITER' : 'ARTIST',
              memberCount: 5,
              seriesCount: 1,
              createdAt: '2026-10-01T00:00:00Z',
            },
          ]);
        }
        if (p.endsWith('/workspaces/ws-test-01')) {
          return respond({
            id: 'ws-test-01',
            name: 'Studio Test Workspace',
            slug: 'studio-test',
            isOwner: false,
            currentUserRole: role === 'Writer' ? 'WRITER' : 'ARTIST',
            memberCount: 5,
            seriesCount: 1,
            createdAt: '2026-10-01T00:00:00Z',
          });
        }
        if (p.endsWith('/workspaces/ws-test-01/series') || p.endsWith('/series')) {
          return respond(mockSeries);
        }
        if (p.endsWith('/series/series-one-piece-live')) {
          return respond(mockSeries[0]);
        }
        if (/\/api\/series\/[^/]+\/chapters/.test(p)) {
          return respond({
            items: [
              { id: 'ch-1', chapterNumber: 1, title: 'Chương 1' },
              { id: 'ch-15', chapterNumber: 15, title: 'Chương 15' },
            ],
            totalCount: 2,
          });
        }
        if (/\/api\/series\/[^/]+\/bible$/.test(p) && req.method() === 'GET') {
          return respond(getMockBible());
        }
        if (/\/api\/series\/[^/]+\/bible\/entries\/[^/]+\/history/.test(p)) {
          return respond(currentRevisions);
        }
        if (
          /\/api\/series\/[^/]+\/bible\/entries\/[^/]+\/(revisions|variants)$/.test(p) &&
          req.method() === 'POST'
        ) {
          const payload = JSON.parse(req.postData() || '{}');
          const newRev = {
            id: `rev-${currentRevisions.length + 1}`,
            bibleEntryId: entityId,
            versionNumber: currentRevisions.length + 1,
            summary: payload.summary || 'Thêm thời kỳ mới',
            stageName: payload.variantLabel || payload.stageName || 'Timeskip',
            variantLabel: payload.variantLabel || payload.stageName || 'Timeskip',
            effectiveFromChapterNumber: payload.effectiveFromChapterNumber || 15,
            effectiveToChapterNumber: payload.effectiveToChapterNumber || null,
            referenceImageUrl: payload.referenceImageUrl || '',
            reviewStatus: 'Draft',
            isLocked: false,
            isInitialVersion: false,
            contentHash: 'b2c3d4e5f678901234567890abcdef1234567890abcdef1234567890abcdef12',
            createdAt: new Date().toISOString(),
          };
          currentRevisions.push(newRev);
          return respond(newRev);
        }
        if (/\/api\/series\/[^/]+\/bible\/entries\/[^/]+\/concept/.test(p)) {
          const payload = JSON.parse(req.postData() || '{}');
          const active = currentRevisions[currentRevisions.length - 1];
          active.reviewStatus = 'ConceptSubmitted';
          active.referenceImageUrl =
            payload.referenceImageUrl || 'https://images.unsplash.com/photo-test-nami.png';
          active.summary = payload.summary || 'Artist nộp concept';
          return respond(active);
        }
        if (/\/api\/series\/[^/]+\/bible\/(entries\/[^/]+\/)?revisions\/[^/]+\/endorse/.test(p)) {
          const active = currentRevisions[currentRevisions.length - 1];
          active.reviewStatus = 'WriterEndorsed';
          return respond(active);
        }
        if (
          /\/api\/series\/[^/]+\/bible\/entries\/[^/]+\/revisions\/[^/]+\/(request-rework|rework)/.test(
            p,
          )
        ) {
          const payload = JSON.parse(req.postData() || '{}');
          const reason = payload.reworkReason || payload.reason || 'Chỉnh lại nét vẽ';
          const active = currentRevisions[currentRevisions.length - 1];
          active.reviewStatus = 'ReworkRequired';
          active.reworkFeedback = reason;
          active.events = [
            ...(active.events || []),
            {
              id: `evt-rework-${Date.now()}`,
              type: 'ReworkRequested',
              actorName: 'PanelForge Writer',
              note: reason,
              createdAt: new Date().toISOString(),
            },
          ];
          return respond(active);
        }
        return respond([]);
      },
    );
  };

  test('Kịch bản 1: Writer mở nhân vật, tạo thời kỳ mới "Timeskip (Ch.15+)" và màn hình không bị out', async ({
    page,
  }) => {
    test.slow();
    await setupMockRoutes(page, 'Writer');

    // Thiết lập local storage giả lập đã login
    await page.addInitScript(() => {
      localStorage.setItem('token', 'mock-writer-token');
      localStorage.setItem('userRole', 'USER');
      localStorage.setItem('pf_remember_device', 'true');
      sessionStorage.setItem('pf_app_session_started', 'true');
      localStorage.setItem(
        'activeWorkspace',
        JSON.stringify({
          id: 'ws-test-01',
          name: 'Studio Test Workspace',
          currentUserRole: 'WRITER',
        }),
      );
      localStorage.setItem(
        'user',
        JSON.stringify({
          id: 'writer-id',
          email: 'writer@panelforge.com',
          fullName: 'PanelForge Writer',
          role: 'User',
        }),
      );
    });

    await page.goto('/workspaces', { waitUntil: 'domcontentloaded' });

    // Click vào studio workspace để vào dự án
    const enterStudioBtn = page.getByTestId('ws-card-enter-ws-test-01').first();
    await expect(enterStudioBtn).toBeVisible({ timeout: 10000 });
    await enterStudioBtn.click();

    // Chuyển tới Series Bible
    await page.goto('/workspaces/ws-test-01/series/series-one-piece-live/bible', {
      waitUntil: 'domcontentloaded',
    });

    // 1. Nhấp vào mục nhân vật Nami rồi bấm "Mở hồ sơ" để mở Workbench
    const characterCard = page.getByRole('button', { name: /Nami/i }).first();
    await expect(characterCard).toBeVisible({ timeout: 10000 });
    await characterCard.click();
    await page.getByRole('button', { name: 'Mở hồ sơ' }).click();

    // Kiểm tra Workbench đã hiển thị
    await expect(page.locator('#bible-entity-title')).toContainText('Nami');

    // 2. Writer thấy bước 'Họa sĩ · Bản vẽ' đang chờ bản vẽ
    await expect(page.getByText('Chờ bản vẽ').first()).toBeVisible();

    // 3. Nhấp nút "Tạo biến thể mới"
    const addEraBtn = page.getByTestId('add-new-variant-btn');
    await expect(addEraBtn).toBeVisible();
    await addEraBtn.click();

    // Modal xuất hiện, nhập liệu mượt mà không khựng
    const stageInput = page.getByTestId('revision-variant-label-input');
    await expect(stageInput).toBeVisible();
    await stageInput.fill('Timeskip 2 năm');

    const summaryInput = page.getByTestId('revision-summary-input');
    await summaryInput.fill('Nami sau timeskip 2 năm, tóc dài, vũ khí gậy thời tiết mới');

    // 4. Nhấp Lưu phiên bản / Gửi bản nháp
    const submitBtn = page.locator('[data-testid="save-revision-submit-btn"]');
    await submitBtn.click();

    // 5. Xác nhận không bị văng ra ngoài Series Bible tổng, Workbench vẫn mở và hiển thị Tab Era mới
    await expect(page.locator('#bible-entity-title')).toContainText('Nami');
    await expect(
      page.locator('[data-testid^="variant-tab-"]').filter({ hasText: 'Timeskip 2 năm' }),
    ).toBeVisible();
  });

  test('Kịch bản 2: Artist nộp Concept Art và Writer duyệt / yêu cầu vẽ lại', async ({ page }) => {
    // Đã có bản Timeskip từ bước 1
    currentRevisions.push({
      id: 'rev-2',
      bibleEntryId: entityId,
      versionNumber: 2,
      summary: 'Timeskip 2 năm',
      stageName: 'Timeskip 2 năm',
      effectiveFromChapterNumber: 15,
      effectiveToChapterNumber: null,
      referenceImageUrl: 'https://images.unsplash.com/photo-nami-submitted.png',
      reviewStatus: 'ConceptSubmitted',
      isLocked: false,
      isInitialVersion: false,
      contentHash: 'c3d4e5f678901234567890abcdef1234567890abcdef1234567890abcdef1234',
      createdAt: new Date().toISOString(),
    });

    test.slow();
    await setupMockRoutes(page, 'Writer');

    await page.addInitScript(() => {
      localStorage.setItem('token', 'mock-writer-token');
      localStorage.setItem('userRole', 'USER');
      localStorage.setItem('pf_remember_device', 'true');
      sessionStorage.setItem('pf_app_session_started', 'true');
      localStorage.setItem(
        'activeWorkspace',
        JSON.stringify({
          id: 'ws-test-01',
          name: 'Studio Test Workspace',
          currentUserRole: 'WRITER',
        }),
      );
      localStorage.setItem(
        'user',
        JSON.stringify({
          id: 'writer-id',
          email: 'writer@panelforge.com',
          fullName: 'PanelForge Writer',
          role: 'User',
        }),
      );
    });

    await page.goto('/workspaces', { waitUntil: 'domcontentloaded' });

    const enterStudioBtn = page.getByTestId('ws-card-enter-ws-test-01').first();
    await expect(enterStudioBtn).toBeVisible({ timeout: 10000 });
    await enterStudioBtn.click();

    await page.goto('/workspaces/ws-test-01/series/series-one-piece-live/bible', {
      waitUntil: 'domcontentloaded',
    });

    // Mở Workbench qua "Mở hồ sơ"
    const namiBtn = page.getByRole('button', { name: /Nami/i }).first();
    await expect(namiBtn).toBeVisible({ timeout: 10000 });
    await namiBtn.click();
    await page.getByRole('button', { name: 'Mở hồ sơ' }).click();

    // Thấy nút Duyệt và Yêu cầu vẽ lại khi đã có ảnh Concept nộp
    const reworkBtn = page.locator('[data-testid="detail-rework-btn"]');
    await expect(reworkBtn).toBeVisible();

    // Thử tính năng Yêu cầu vẽ lại
    await reworkBtn.click();

    // Modal Rework xuất hiện, gõ lý do không bị khựng
    const reworkTextarea = page.locator('textarea[placeholder*="Kiểu tóc"]');
    await expect(reworkTextarea).toBeVisible();
    await reworkTextarea.fill('Màu tóc cần ánh cam sáng hơn, biểu cảm tự tin hơn');

    const sendReworkBtn = page.locator('button:has-text("Gửi yêu cầu vẽ lại")');
    await sendReworkBtn.click();

    // Sau khi gửi Rework, Workbench không bị out, trạng thái cập nhật ReworkRequired và không bị khoá Canon
    await expect(page.locator('#bible-entity-title')).toContainText('Nami');
    await expect(page.getByText(/Cần vẽ lại|Yêu cầu chỉnh sửa bản vẽ/i).first()).toBeVisible();
    await expect(
      page.getByText('Màu tóc cần ánh cam sáng hơn, biểu cảm tự tin hơn').first(),
    ).toBeVisible();
    await expect(page.getByText('Đã khoá Canon')).toHaveCount(1); // Chỉ ở bước 3 thanh tiến trình, không phải badge trạng thái hiện tại
  });
});
