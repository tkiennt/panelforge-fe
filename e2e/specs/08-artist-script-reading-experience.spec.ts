import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('E2E: Bàn Vẽ Artist & Trải Nghiệm Đọc Kịch Bản (Artist Desk Script Reading)', () => {
  const workspaceId = 'ws-test-01';
  const seriesId = 'series-tokyo-cyberpunk';
  const chapterId = 'c1111111-1111-1111-1111-111111111111';
  const pageId = 'p1111111-1111-1111-1111-111111111111';
  const page2Id = 'p2222222-2222-2222-2222-222222222222';
  const scene1Id = 'scene-01';
  const scene2Id = 'scene-02';

  const mockSeries = {
    id: seriesId,
    workspaceId: workspaceId,
    currentUserRole: 'ARTIST',
    title: 'Tokyo Cyberpunk 2088',
    synopsis: 'Manga Production Platform Test Project',
    chaptersCount: 1,
    format: 'B5 Tankōbon',
    genre: 'Action, Cyberpunk',
    readingDirection: 'RightToLeft',
    createdAt: '2026-10-01T00:00:00Z',
  };

  const mockChapters = [
    {
      id: chapterId,
      seriesId: seriesId,
      chapterNumber: 1,
      title: 'Chương 1: Đêm Mưa Shinjuku',
      targetReleaseDate: '2026-12-01',
      versionVector: 1,
      createdAt: '2026-10-01T00:00:00Z',
      scenesCount: 2,
      pagesCount: 2,
      status: 'InProduction',
      scriptStatus: 'Frozen',
      isScriptFrozen: true,
      outline:
        'Minh thâm nhập vào khu ổ chuột Shinjuku dưới cơn mưa axit để gặp người môi giới thông tin.',
    },
  ];

  const mockBible = {
    id: 'bible-01',
    seriesId: seriesId,
    entries: [
      {
        id: 'chr-minh',
        seriesBibleId: 'bible-01',
        category: 'Character',
        code: 'CHR-MINH',
        name: 'Minh',
        subtitle: 'Cựu đặc nhiệm Cyber',
        description:
          'Chiến binh tóc đen ngắn, áo khoác dạ đen chống nước, cánh tay phải cơ khí phát sáng đèn LED xanh dương.',
        referenceImageUrl: '',
        isActive: true,
      },
      {
        id: 'chr-hacker',
        seriesBibleId: 'bible-01',
        category: 'Character',
        code: 'CHR-KAYLA',
        name: 'Kayla',
        subtitle: 'Chuyên gia giải mã',
        description: 'Cô gái trẻ tóc hồng ánh neon, mắt kính thực tế ảo nhiều tròng.',
        referenceImageUrl: '',
        isActive: true,
      },
    ],
  };

  const mockScenes = [
    {
      id: scene1Id,
      chapterId: chapterId,
      sceneNumber: 1,
      heading: 'NGOẠI. CON HẺM SHINJUKU - ĐÊM MƯA',
      sceneName: 'Cuộc gặp trong hẻm',
      summary: 'Minh bước đi dưới mưa axit, ánh đèn neon phản chiếu trên vũng nước.',
      slugline: 'EXT. SHINJUKU ALLEY - NIGHT',
      scriptLinesCount: 3,
      pagesCount: 1,
    },
    {
      id: scene2Id,
      chapterId: chapterId,
      sceneNumber: 2,
      heading: 'NỘI. TẦNG HẦM QUÁN BAR CYBER - ĐÊM',
      sceneName: 'Cuộc đối thoại bí mật',
      summary: 'Minh bước vào quán bar ngầm và ngồi đối diện Kayla.',
      slugline: 'INT. UNDERGROUND BAR - NIGHT',
      scriptLinesCount: 2,
      pagesCount: 1,
    },
  ];

  const mockScene1Detail = {
    ...mockScenes[0],
    scriptLines: [
      {
        id: 'line-01',
        sceneId: scene1Id,
        lineOrder: 1,
        panelId: 'panel-01',
        speakerCharacterId: null,
        dialogueText: null,
        stageDirection:
          'Góc máy toàn cảnh nhìn từ trên cao xuống: Những tòa nhà chọc trời bảng biển neon nhấp nháy tím và xanh lơ. Mưa axit xối xả xuống con hẻm hẹp tăm tối, khói bốc lên từ các miệng cống ngầm.',
      },
      {
        id: 'line-02',
        sceneId: scene1Id,
        lineOrder: 2,
        panelId: 'panel-02',
        speakerCharacterId: 'chr-minh',
        dialogueText: 'Tín hiệu định vị dừng lại ở đây. Tầng hầm ngay phía trước.',
        stageDirection:
          'Cận cảnh khuôn mặt góc cạnh của Minh. Nước mưa chảy dài trên sống mũi, ánh mắt sắc lạnh nhìn chằm chằm cánh cửa sắt gỉ sét.',
      },
      {
        id: 'line-03',
        sceneId: scene1Id,
        lineOrder: 3,
        panelId: null,
        speakerCharacterId: null,
        dialogueText: null,
        stageDirection:
          'Tiếng bước chân lội bì bõm trong vũng nước. Minh đưa bàn tay cơ khí lên nắm chặt cán thanh đoản đao gài bên hông.',
      },
    ],
  };

  const mockScene2Detail = {
    ...mockScenes[1],
    scriptLines: [
      {
        id: 'line-04',
        sceneId: scene2Id,
        lineOrder: 1,
        panelId: 'panel-03',
        speakerCharacterId: 'chr-hacker',
        dialogueText: 'Anh đến muộn ba phút đấy, Minh.',
        stageDirection: 'Kayla gõ nhẹ ngón tay lên bàn kim loại mạ crom, không ngẩng đầu lên.',
      },
      {
        id: 'line-05',
        sceneId: scene2Id,
        lineOrder: 2,
        panelId: 'panel-04',
        speakerCharacterId: 'chr-minh',
        dialogueText: 'Có đuôi bám theo từ khu phố 4. Nhưng đã cắt được rồi.',
        stageDirection: 'Minh kéo ghế ngồi xuống đối diện, hơi thở lạnh tỏa ra khói mờ.',
      },
    ],
  };

  const mockPages = [
    {
      id: pageId,
      chapterId: chapterId,
      pageNumber: 1,
      layoutFormat: 'StandardPage',
      widthPx: 1200,
      heightPx: 1800,
      dpi: 600,
      elementsCount: 0,
    },
    {
      id: page2Id,
      chapterId: chapterId,
      pageNumber: 2,
      layoutFormat: 'StandardPage',
      widthPx: 1200,
      heightPx: 1800,
      dpi: 600,
      elementsCount: 0,
    },
  ];

  const mockPage1Detail = {
    ...mockPages[0],
    panelsCount: 2,
  };

  const mockPage2Detail = {
    ...mockPages[1],
    panelsCount: 2,
  };

  const mockPanelsPage1 = [
    {
      id: 'panel-01',
      pageId: pageId,
      panelNumber: 1,
      readingOrder: 1,
      boundingBox: '0.05,0.05,0.9,0.4',
      borderless: false,
      sceneId: scene1Id,
      scriptLineIds: ['line-01'],
    },
    {
      id: 'panel-02',
      pageId: pageId,
      panelNumber: 2,
      readingOrder: 2,
      boundingBox: '0.05,0.5,0.9,0.45',
      borderless: false,
      sceneId: scene1Id,
      scriptLineIds: ['line-02'],
    },
  ];

  const mockPanelsPage2 = [
    {
      id: 'panel-03',
      pageId: page2Id,
      panelNumber: 1,
      readingOrder: 1,
      boundingBox: '0.05,0.05,0.9,0.45',
      borderless: false,
      sceneId: scene2Id,
      scriptLineIds: ['line-04'],
    },
    {
      id: 'panel-04',
      pageId: page2Id,
      panelNumber: 2,
      readingOrder: 2,
      boundingBox: '0.05,0.55,0.9,0.4',
      borderless: false,
      sceneId: scene2Id,
      scriptLineIds: ['line-05'],
    },
  ];

  // GET /chapters/{id}/script-lines: mọi dòng của chương kèm trang và khung đã neo
  const mockPanels = [...mockPanelsPage1, ...mockPanelsPage2];
  const mockChapterLines = [...mockScene1Detail.scriptLines, ...mockScene2Detail.scriptLines].map(
    (line, index) => {
      const panel = mockPanels.find((p) => p.id === line.panelId);
      return {
        ...line,
        lineOrder: index + 1,
        pageId: panel?.pageId ?? null,
        pageNumber: panel ? (panel.pageId === page2Id ? 2 : 1) : null,
        panelNumber: panel?.panelNumber ?? null,
      };
    },
  );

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
            id: 'artist-user-id',
            email: 'artist@panelforge.com',
            fullName: 'Trần Họa Sĩ (Artist)',
            role: 'User',
          });
        }
        if (p.endsWith('/workspaces') || p.endsWith('/workspaces/my-workspaces')) {
          return respond([
            {
              id: workspaceId,
              name: 'Studio Manga Alpha',
              currentUserRole: 'ARTIST',
            },
          ]);
        }
        if (p.endsWith(`/workspaces/${workspaceId}`)) {
          return respond({
            id: workspaceId,
            name: 'Studio Manga Alpha',
            currentUserRole: 'ARTIST',
          });
        }
        if (p.includes(`/series/${seriesId}/chapters`)) {
          return respond({
            items: mockChapters,
            totalCount: mockChapters.length,
            pageIndex: 1,
            pageSize: 50,
          });
        }
        if (p.endsWith(`/series/${seriesId}/bible`)) {
          return respond(mockBible);
        }
        if (p.endsWith(`/series/${seriesId}`) || p.endsWith('/series')) {
          return respond(p.endsWith('/series') ? [mockSeries] : mockSeries);
        }
        if (p.endsWith(`/chapters/${chapterId}`)) {
          return respond(mockChapters[0]);
        }
        if (p.endsWith(`/chapters/${chapterId}/script-lines`)) {
          return respond(mockChapterLines);
        }
        if (p.includes(`/chapters/${chapterId}/scenes`)) {
          return respond(mockScenes);
        }
        if (p.endsWith(`/scenes/${scene1Id}`)) {
          return respond(mockScene1Detail);
        }
        if (p.endsWith(`/scenes/${scene2Id}`)) {
          return respond(mockScene2Detail);
        }
        if (p.includes(`/chapters/${chapterId}/pages`) && !p.includes('/artworks')) {
          return respond(mockPages);
        }
        const panelsMatch = p.match(/\/api\/pages\/([^/]+)\/panels/);
        if (panelsMatch) {
          return respond(panelsMatch[1] === page2Id ? mockPanelsPage2 : mockPanelsPage1);
        }
        if (/\/api\/pages\/[^/]+\/snapshot/.test(p)) {
          return respond({ elements: [] });
        }
        const pageMatch = p.match(/\/api\/pages\/([^/]+)$/);
        if (pageMatch) {
          return respond(pageMatch[1] === page2Id ? mockPage2Detail : mockPage1Detail);
        }
        return respond([]);
      },
    );
  };

  test('Mở bàn vẽ Artist, kiểm tra màn hình Chọn Chương, Kịch bản rõ ràng, Đồng bộ trang và Focus Mode', async ({
    page,
  }) => {
    // Đảm bảo thư mục lưu ảnh tồn tại (dùng relative path để tương thích CI/CD Linux)
    const screenshotsDir = path.join(process.cwd(), 'e2e/screenshots');
    if (!fs.existsSync(screenshotsDir)) {
      fs.mkdirSync(screenshotsDir, { recursive: true });
    }

    await page.addInitScript(() => {
      localStorage.setItem(
        'user',
        JSON.stringify({
          id: 'artist-user-id',
          email: 'artist@panelforge.com',
          fullName: 'Trần Họa Sĩ (Artist)',
          role: 'USER',
        }),
      );
      localStorage.setItem('userRole', 'USER');
      localStorage.setItem('workspaceRole', 'ARTIST');
      localStorage.setItem('token', 'mock-artist-token');
      localStorage.setItem('pf_app_session_started', 'true');
      sessionStorage.setItem('pf_app_session_started', 'true');
      localStorage.setItem('pf_remember_device', 'true');
      localStorage.setItem(
        'activeWorkspace',
        JSON.stringify({
          id: 'ws-test-01',
          name: 'Studio Manga Alpha',
          currentUserRole: 'ARTIST',
        }),
      );
    });

    await setupMocks(page);

    // 1. Điều hướng vào /artist chưa có query chapterId -> tự chuyển tới trang sản xuất Chương 1
    await page.goto(`/workspaces/${workspaceId}/series/${seriesId}/artist`);
    await page.waitForLoadState('networkidle');

    // Kiểm tra màn hình chương của Artist hiển thị đúng Chương 1 và không còn cảnh báo chưa đóng băng
    await expect(page.getByRole('heading', { name: /Chương 1.*Đêm Mưa Shinjuku/i })).toBeVisible({
      timeout: 10000,
    });
    await expect(page.getByText('Kịch bản chưa được đóng băng')).toHaveCount(0);

    // Chụp ảnh màn hình Chương cho Artist
    await page.screenshot({
      path: path.join(screenshotsDir, '01-artist-chapter-selection.png'),
      fullPage: true,
    });

    // 2. Mở bàn vẽ Chương 1 (/artist/desk?chapterId=...)
    await page.goto(
      `/workspaces/${workspaceId}/series/${seriesId}/artist/desk?chapterId=${chapterId}`,
    );
    await page.waitForLoadState('networkidle');

    // 3. Chờ bàn vẽ xuất hiện
    await expect(page.getByTestId('artist-desk')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('artist-desk-sidebar')).toBeVisible();

    // Mở Kịch bản trong menu "Công cụ khác" và xác nhận dòng kịch bản hiển thị
    const openScript = async () => {
      await page.getByTestId('canva-more-tools').click();
      await page.getByTestId('canva-tab-script').click();
    };
    await openScript();
    await expect(page.getByTestId('canva-drawer-script')).toBeVisible();
    await expect(page.getByTestId('script-line-line-01')).toBeVisible();
    await expect(page.getByTestId('script-line-line-02')).toBeVisible();

    await page.screenshot({
      path: path.join(screenshotsDir, '02-artist-desk-script-view.png'),
      fullPage: true,
    });

    // 4. Kiểm tra Tìm kiếm dòng kịch bản
    await page.getByTestId('canva-script-search-toggle').click();
    const searchInput = page.getByTestId('canva-input-search-script');
    await expect(searchInput).toBeVisible();
    await searchInput.fill('tín hiệu định vị');
    await expect(page.getByTestId('script-line-line-02')).toBeVisible();
    await expect(page.getByTestId('script-line-line-01')).not.toBeVisible();

    // Xóa tìm kiếm để hiển thị lại đầy đủ
    await searchInput.fill('');
    await expect(page.getByTestId('script-line-line-01')).toBeVisible();
    await expect(page.getByTestId('script-line-line-02')).toBeVisible();

    // 5. Kiểm tra bộ chỉnh cỡ chữ trong menu tùy chọn
    await page.getByTestId('canva-script-more').click();
    const fontControls = page
      .getByTestId('canva-drawer-script')
      .locator('button:has(svg.lucide-plus)');
    await expect(fontControls.first()).toBeVisible();
    await fontControls.first().click();

    // 6. Kiểm tra đồng bộ Kịch bản theo Trang khi chuyển sang Trang 2
    const page2Card = page.getByTestId('canva-page-card-2');
    await expect(page2Card).toBeVisible();
    await page2Card.click();

    // Chuyển lại tab Kịch bản và bật chế độ "Trang này"
    await openScript();
    await page.getByTestId('canva-script-mode-current-page').click();
    await expect(page.getByTestId('canva-script-mode-current-page')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByTestId('script-line-line-04')).toBeVisible();
    await expect(page.getByTestId('script-line-line-01')).not.toBeVisible();

    // Chuyển lại chế độ Toàn chương (tương đương đọc toàn văn)
    await page.getByTestId('canva-script-mode-all').click();
    await expect(page.getByTestId('script-line-line-01')).toBeVisible();
    await expect(page.getByTestId('script-line-line-04')).toBeVisible();

    await page.screenshot({
      path: path.join(screenshotsDir, '04-artist-desk-page-sync.png'),
      fullPage: true,
    });
  });
});
