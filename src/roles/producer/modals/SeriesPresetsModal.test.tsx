import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SeriesPresetsModal } from './SeriesPresetsModal';
import { seriesService, type ConsistencyRuleDto } from '@/services/series.service';
import { bibleService, type BibleEntryDto } from '@/services/bible.service';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getTypographyPresets: vi.fn(),
    createTypographyPreset: vi.fn(),
    updateTypographyPreset: vi.fn(),
    deleteTypographyPreset: vi.fn(),
    getConsistencyRules: vi.fn(),
    createConsistencyRule: vi.fn(),
    updateConsistencyRule: vi.fn(),
    deleteConsistencyRule: vi.fn(),
  },
}));

vi.mock('@/services/bible.service', () => ({
  bibleService: {
    getSeriesBible: vi.fn(),
  },
}));

vi.mock('@/shared/context/ConfirmContext', () => ({
  useConfirm: () => vi.fn().mockResolvedValue(true),
}));

const mockBibleEntries: BibleEntryDto[] = [
  {
    id: 'char-1',
    seriesBibleId: 'bible-1',
    category: 'Character',
    code: 'CHAR-01',
    name: 'Kaito',
    description: 'Nhân vật chính',
    detailsJson: '{}',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'prop-1',
    seriesBibleId: 'bible-1',
    category: 'Prop',
    code: 'PROP-01',
    name: 'Kiếm Hắc Long',
    description: 'Bảo kiếm',
    detailsJson: '{}',
    createdAt: '2026-11-01T00:00:00Z',
  },
];

const openConsistencyTab = async (rules: ConsistencyRuleDto[] = []) => {
  vi.mocked(seriesService.getConsistencyRules).mockResolvedValue(rules);
  render(
    <SeriesPresetsModal
      isOpen={true}
      seriesId='series-1'
      seriesTitle='Võ Lâm'
      onClose={vi.fn()}
      onShowToast={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Consistency Rules/i }));
  await waitFor(() => {
    expect(seriesService.getConsistencyRules).toHaveBeenCalledWith('series-1');
    expect(bibleService.getSeriesBible).toHaveBeenCalledWith('series-1');
  });
};

describe('SeriesPresetsModal — Consistency Rules (TASK-415)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(seriesService.getTypographyPresets).mockResolvedValue([]);
    vi.mocked(seriesService.getConsistencyRules).mockResolvedValue([]);
    vi.mocked(seriesService.createConsistencyRule).mockResolvedValue({
      id: 'rule-new',
      seriesId: 'series-1',
      name: 'New rule',
      ruleType: 'BannedPattern',
      isEnabled: true,
      severity: 'Warning',
      createdAt: '2026-11-30T00:00:00Z',
    });
    vi.mocked(seriesService.updateConsistencyRule).mockResolvedValue({
      id: 'rule-1',
      seriesId: 'series-1',
      name: 'Updated',
      ruleType: 'DialogueOverflow',
      isEnabled: true,
      severity: 'Error',
      createdAt: '2026-11-30T00:00:00Z',
    });
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-1',
      workspaceId: 'ws-1',
      name: 'Bible',
      version: 1,
      entries: mockBibleEntries,
    });
  });

  it('tạo luật Chữ cấm (BannedPattern) với pattern và không gửi configurationJson', async () => {
    await openConsistencyTab();
    fireEvent.click(screen.getByRole('button', { name: /Thêm Consistency Rule/i }));

    fireEvent.change(screen.getByLabelText(/Tên Quy Tắc/i), {
      target: { value: 'Cấm từ thô tục' },
    });
    fireEvent.change(screen.getByLabelText(/Mẫu cấm/i), {
      target: { value: 'đồ ngốc|mẹ kiếp' },
    });
    fireEvent.change(screen.getByLabelText(/Mức Độ Cảnh Báo/i), {
      target: { value: 'Error' },
    });
    expect(screen.getByText(/chặn duyệt chương/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Lưu Quy Tắc/i }));

    await waitFor(() => {
      expect(seriesService.createConsistencyRule).toHaveBeenCalledWith(
        'series-1',
        expect.objectContaining({
          name: 'Cấm từ thô tục',
          ruleType: 'BannedPattern',
          pattern: 'đồ ngốc|mẹ kiếp',
          severity: 'Error',
          isEnabled: true,
        }),
      );
    });
    const payload = vi.mocked(seriesService.createConsistencyRule).mock.calls[0][1];
    expect(payload.configurationJson).toBeUndefined();
  });

  it('tạo luật Độ dài thoại (DialogueOverflow) gửi configurationJson và không gửi pattern', async () => {
    await openConsistencyTab();
    fireEvent.click(screen.getByRole('button', { name: /Thêm Consistency Rule/i }));

    fireEvent.change(screen.getByLabelText(/Tên Quy Tắc/i), {
      target: { value: 'Giới hạn thoại' },
    });
    fireEvent.change(screen.getByLabelText(/Loại Quy Tắc/i), {
      target: { value: 'DialogueOverflow' },
    });
    fireEvent.change(screen.getByLabelText(/Số ký tự tối đa/i), {
      target: { value: '120' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lưu Quy Tắc/i }));

    await waitFor(() => {
      expect(seriesService.createConsistencyRule).toHaveBeenCalledWith(
        'series-1',
        expect.objectContaining({
          name: 'Giới hạn thoại',
          ruleType: 'DialogueOverflow',
          configurationJson: JSON.stringify({ maxChars: 120 }),
        }),
      );
    });
    const payload = vi.mocked(seriesService.createConsistencyRule).mock.calls[0][1];
    expect(payload.pattern).toBeUndefined();
  });

  it('tạo luật Nhân vật đã chết (CharacterDeath) chỉ liệt kê nhân vật Character và không gửi pattern', async () => {
    await openConsistencyTab();
    fireEvent.click(screen.getByRole('button', { name: /Thêm Consistency Rule/i }));

    fireEvent.change(screen.getByLabelText(/Tên Quy Tắc/i), {
      target: { value: 'Kaito hy sinh' },
    });
    fireEvent.change(screen.getByLabelText(/Loại Quy Tắc/i), {
      target: { value: 'CharacterDeath' },
    });

    const charSelect = screen.getByLabelText(/Nhân vật \(Series Bible\)/i);
    expect(charSelect.textContent).toContain('Kaito');
    expect(charSelect.textContent).not.toContain('Kiếm Hắc Long');

    fireEvent.change(charSelect, { target: { value: 'char-1' } });
    fireEvent.change(screen.getByLabelText(/Chương chết/i), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText(/Chương hồi sinh/i), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /Lưu Quy Tắc/i }));

    await waitFor(() => {
      expect(seriesService.createConsistencyRule).toHaveBeenCalledWith(
        'series-1',
        expect.objectContaining({
          ruleType: 'CharacterDeath',
          configurationJson: JSON.stringify({
            characterId: 'char-1',
            diesAtChapter: 5,
            revivesAtChapter: 12,
          }),
        }),
      );
    });
    const payload = vi.mocked(seriesService.createConsistencyRule).mock.calls[0][1];
    expect(payload.pattern).toBeUndefined();
  });

  it('tạo luật Mục Bible theo chương (PropAvailability) gửi entryId và notBeforeChapter', async () => {
    await openConsistencyTab();
    fireEvent.click(screen.getByRole('button', { name: /Thêm Consistency Rule/i }));

    fireEvent.change(screen.getByLabelText(/Tên Quy Tắc/i), {
      target: { value: 'Kiếm xuất hiện chương 3' },
    });
    fireEvent.change(screen.getByLabelText(/Loại Quy Tắc/i), {
      target: { value: 'PropAvailability' },
    });

    const entrySelect = screen.getByLabelText(/Mục Series Bible/i);
    expect(entrySelect.textContent).toContain('Kaito');
    expect(entrySelect.textContent).toContain('Kiếm Hắc Long');

    fireEvent.change(entrySelect, { target: { value: 'prop-1' } });
    fireEvent.change(screen.getByLabelText(/Xuất hiện từ chương/i), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: /Lưu Quy Tắc/i }));

    await waitFor(() => {
      expect(seriesService.createConsistencyRule).toHaveBeenCalledWith(
        'series-1',
        expect.objectContaining({
          ruleType: 'PropAvailability',
          configurationJson: JSON.stringify({
            entryId: 'prop-1',
            notBeforeChapter: 3,
          }),
        }),
      );
    });
    const payload = vi.mocked(seriesService.createConsistencyRule).mock.calls[0][1];
    expect(payload.pattern).toBeUndefined();
  });

  it('sửa luật cũ đọc configurationJson để điền lại form và buộc chọn lại loại nếu là Loại cũ', async () => {
    const existingRules: ConsistencyRuleDto[] = [
      {
        id: 'rule-overflow',
        seriesId: 'series-1',
        name: 'Thoại ngắn',
        ruleType: 'DialogueOverflow',
        severity: 'Warning',
        isEnabled: true,
        configurationJson: JSON.stringify({ maxChars: 80 }),
        createdAt: '2026-11-30T00:00:00Z',
      },
      {
        id: 'rule-legacy',
        seriesId: 'series-1',
        name: 'Luật kiểu cũ',
        ruleType: 'Terminology',
        severity: 'Info',
        isEnabled: true,
        createdAt: '2026-11-30T00:00:00Z',
      },
    ];
    await openConsistencyTab(existingRules);

    expect(screen.getByText(/Loại cũ \(Terminology\)/i)).toBeInTheDocument();

    const editButtons = screen.getAllByRole('button', { name: /^Sửa$/i });
    fireEvent.click(editButtons[0]);
    expect((screen.getByLabelText(/Số ký tự tối đa/i) as HTMLInputElement).value).toBe('80');

    // Chuyển sang sửa luật cũ
    fireEvent.click(editButtons[1]);
    expect(screen.getByRole('status')).toHaveTextContent(/Terminology/);

    fireEvent.click(screen.getByRole('button', { name: /Lưu Quy Tắc/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/chọn lại một trong 4 loại luật hợp lệ/i);
    expect(seriesService.updateConsistencyRule).not.toHaveBeenCalled();
  });

  it('hiển thị đúng thông báo lỗi 400 từ BE ngay trong form', async () => {
    vi.mocked(seriesService.createConsistencyRule).mockRejectedValueOnce(
      new Error('Biểu thức regex không hợp lệ.'),
    );
    await openConsistencyTab();
    fireEvent.click(screen.getByRole('button', { name: /Thêm Consistency Rule/i }));

    fireEvent.change(screen.getByLabelText(/Tên Quy Tắc/i), { target: { value: 'Regex sai' } });
    fireEvent.change(screen.getByLabelText(/Mẫu cấm/i), { target: { value: '[abc' } });
    fireEvent.click(screen.getByRole('button', { name: /Lưu Quy Tắc/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Biểu thức regex không hợp lệ.');
    });
  });

  it('bỏ qua phím Enter khi đang gõ IME (isComposing = true)', async () => {
    await openConsistencyTab();
    fireEvent.click(screen.getByRole('button', { name: /Thêm Consistency Rule/i }));

    const nameInput = screen.getByLabelText(/Tên Quy Tắc/i);
    fireEvent.change(nameInput, { target: { value: 'Đang gõ' } });
    const imeEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(imeEvent, 'isComposing', { value: true });
    nameInput.dispatchEvent(imeEvent);

    expect(imeEvent.defaultPrevented).toBe(true);
    expect(seriesService.createConsistencyRule).not.toHaveBeenCalled();
  });
});
