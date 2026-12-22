import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ScriptImportModal } from './ScriptImportModal';

describe('ScriptImportModal Component', () => {
  const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    onApplyScript: vi.fn(),
    initialStartingPageNumber: 1,
    characters: [
      { id: 'char-1', name: 'Minh' },
      { id: 'char-2', name: 'Lan' },
    ],
    onShowToast: vi.fn(),
  };

  it('renders modal with title, tabs, controls when open', () => {
    render(<ScriptImportModal {...defaultProps} />);

    expect(screen.getByText('Nhập văn bản vào kịch bản')).toBeDefined();
    expect(screen.getByText('Văn bản nguồn')).toBeDefined();
    expect(screen.getByText('Tải tệp')).toBeDefined();
    expect(screen.getByText('Mẫu văn xuôi')).toBeDefined();
    expect(screen.getByText('Mẫu kịch bản')).toBeDefined();
    expect(screen.getByText('Mẫu tiếng Anh (EN)')).toBeDefined();
    expect(screen.getByPlaceholderText(/Dán văn bản thô vào đây/i)).toBeDefined();
  });

  it('loads sample novel prose and live parses into pages, panels and dialogues', () => {
    render(<ScriptImportModal {...defaultProps} />);

    const sampleProseBtn = screen.getByText('Mẫu văn xuôi');
    fireEvent.click(sampleProseBtn);

    // Live preview status indicator
    expect(screen.getByText(/Sẵn sàng chèn \d+ trang · \d+ khung · \d+ câu thoại/i)).toBeDefined();

    // Visual cards in preview
    expect(screen.getByText('TRANG 01')).toBeDefined();
    expect(screen.getByText('Minh')).toBeDefined();
    expect(screen.getByText('Lan')).toBeDefined();
    expect(screen.getByText('SFX: BÙM!')).toBeDefined();
  });

  it('loads sample comic script and displays in preview', () => {
    render(<ScriptImportModal {...defaultProps} />);

    const sampleScriptBtn = screen.getByText('Mẫu kịch bản');
    fireEvent.click(sampleScriptBtn);

    expect(screen.getByText('TRANG 01')).toBeDefined();
    expect(screen.getByText(/Khung 1.1/i)).toBeDefined();
    expect(screen.getByText('Toàn cảnh')).toBeDefined();
  });

  it('loads English sample script and parses captions and dialogues without misidentifying narrator as character', () => {
    render(<ScriptImportModal {...defaultProps} />);

    const sampleEnglishBtn = screen.getByText('Mẫu tiếng Anh (EN)');
    fireEvent.click(sampleEnglishBtn);

    expect(screen.getByText('TRANG 01')).toBeDefined();
    // ARTHUR should be present as character in preview (both dialogue and thinking)
    const arthurLabels = screen.getAllByText('ARTHUR');
    expect(arthurLabels.length).toBeGreaterThanOrEqual(1);
    // SFX should be present
    expect(screen.getByText('SFX: CRASH!')).toBeDefined();
    // NARRATOR and Location must NOT be classified as dialogue speakers
    const dialogueSpeakers = screen
      .queryAllByTestId('dialogue-speaker')
      .map((el) => el.textContent?.trim());
    expect(dialogueSpeakers).not.toContain('NARRATOR');
    expect(dialogueSpeakers).not.toContain('Location');
  });

  it('calls onApplyScript with insert mode when user clicks "Chèn tại con trỏ"', () => {
    const onApplyScript = vi.fn();
    render(<ScriptImportModal {...defaultProps} onApplyScript={onApplyScript} />);

    const sampleProseBtn = screen.getByText('Mẫu văn xuôi');
    fireEvent.click(sampleProseBtn);

    const insertBtn = screen.getByText('Chèn tại con trỏ');
    fireEvent.click(insertBtn);

    expect(onApplyScript).toHaveBeenCalledTimes(1);
    const [nodes, mode] = onApplyScript.mock.calls[0];
    expect(mode).toBe('insert');
    expect(nodes.length).toBeGreaterThan(0);
  });

  it('calls onApplyScript with append mode when user clicks "Chèn vào cuối"', () => {
    const onApplyScript = vi.fn();
    render(<ScriptImportModal {...defaultProps} onApplyScript={onApplyScript} />);

    const sampleProseBtn = screen.getByText('Mẫu văn xuôi');
    fireEvent.click(sampleProseBtn);

    const appendBtn = screen.getByText('Chèn vào cuối');
    fireEvent.click(appendBtn);

    expect(onApplyScript).toHaveBeenCalledTimes(1);
    const [nodes, mode] = onApplyScript.mock.calls[0];
    expect(mode).toBe('append');
    expect(nodes.length).toBeGreaterThan(0);
  });

  it('requires two-click confirmation for destructive "Ghi đè tất cả" (replace)', () => {
    const onApplyScript = vi.fn();
    render(<ScriptImportModal {...defaultProps} onApplyScript={onApplyScript} />);

    const sampleProseBtn = screen.getByText('Mẫu văn xuôi');
    fireEvent.click(sampleProseBtn);

    const replaceBtn = screen.getByText('Ghi đè tất cả');
    fireEvent.click(replaceBtn);

    // First click should request confirmation, escalate styling, and not apply yet
    expect(onApplyScript).not.toHaveBeenCalled();
    const confirmBtn = screen.getByRole('button', { name: 'Xác nhận ghi đè' });
    expect(confirmBtn).toBeDefined();
    expect(confirmBtn.className).toContain('bg-studio-danger');

    // Blurring cancels pending confirmation
    fireEvent.blur(confirmBtn);
    expect(screen.getByRole('button', { name: 'Ghi đè tất cả' })).toBeDefined();

    // Click twice to confirm
    fireEvent.click(screen.getByRole('button', { name: 'Ghi đè tất cả' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận ghi đè' }));
    expect(onApplyScript).toHaveBeenCalledTimes(1);
    const [nodes, mode] = onApplyScript.mock.calls[0];
    expect(mode).toBe('replace');
    expect(nodes.length).toBeGreaterThan(0);
  });

  it('allows switching between visual card preview and raw script text preview', () => {
    render(<ScriptImportModal {...defaultProps} />);

    fireEvent.click(screen.getByText('Mẫu kịch bản'));

    const textTabBtn = within(
      screen.getByRole('tablist', { name: 'Chọn kiểu xem trước' }),
    ).getByRole('tab', { name: 'Kịch bản' });
    fireEvent.click(textTabBtn);

    const preElement = screen.getByText((content, element) => {
      return element?.tagName.toLowerCase() === 'pre' && content.includes('! Trang 01');
    });
    expect(preElement).toBeDefined();
  });

  it('displays panel description and dialogue parentheticals in visual preview', () => {
    render(<ScriptImportModal {...defaultProps} />);

    const textarea = screen.getByPlaceholderText(/Dán văn bản thô vào đây/i);
    fireEvent.change(textarea, {
      target: {
        value:
          '! Trang 01\n" Panel 1.1: Cận cảnh Minh bước vào phòng\n@Minh (thì thầm): "Chúng ta đi thôi."',
      },
    });

    expect(screen.getByText('Cận cảnh')).toBeDefined();
    expect(screen.getByText('Minh bước vào phòng')).toBeDefined();
    expect(screen.getByText('(thì thầm)')).toBeDefined();
  });

  it('rejects unsupported file extensions and oversized files with toast notification', () => {
    const onShowToast = vi.fn();
    render(<ScriptImportModal {...defaultProps} onShowToast={onShowToast} />);

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    const invalidFile = new File(['hello'], 'script.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [invalidFile] } });
    expect(onShowToast).toHaveBeenCalledWith(
      'Định dạng không hỗ trợ',
      'Chỉ hỗ trợ tệp .txt, .md hoặc .fountain.',
    );

    const largeFile = new File(['x'], 'large.txt', { type: 'text/plain' });
    Object.defineProperty(largeFile, 'size', { value: 3 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [largeFile] } });
    expect(onShowToast).toHaveBeenCalledWith('Tệp quá lớn', 'Kích thước tệp tối đa là 2 MB.');
  });
});
