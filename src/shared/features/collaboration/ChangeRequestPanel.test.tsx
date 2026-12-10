import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChangeRequestPanel } from './ChangeRequestPanel';
import { assignmentService } from '@/services/assignment.service';
import type { ChangeRequestDto } from '@/types';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    resolveChangeRequest: vi.fn(),
    reopenChangeRequest: vi.fn(),
    rejectChangeRequest: vi.fn(),
    verifyChangeRequest: vi.fn(),
    objectChangeRequest: vi.fn(),
  },
}));

vi.mock('@/lib/i18n', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        'changeRequest.title': 'Yêu cầu sửa (1)',
        'changeRequest.status.Open': 'Cần sửa',
        'changeRequest.status.Resolved': 'Đã sửa, chờ xác minh',
        'changeRequest.markFixed': 'Đã sửa',
        'changeRequest.objectBtn': 'Phản đối',
        'changeRequest.rejectBtn': 'Từ chối yêu cầu',
        'changeRequest.objectionReason': 'Lý do phản đối:',
        'changeRequest.form.objectPlaceholder': 'Lý do phản đối yêu cầu sửa (bắt buộc)',
        'changeRequest.form.objectConfirm': 'Gửi phản đối',
        'changeRequest.form.rejectPlaceholder': 'Lý do chấp nhận phản đối, không sửa (bắt buộc)',
        'changeRequest.form.rejectConfirm': 'Đóng yêu cầu',
      };
      return map[key] || key;
    },
    lang: 'vi',
  }),
}));

const baseCr: ChangeRequestDto = {
  id: 'cr-1',
  assignmentId: 'a1',
  chapterId: 'c1',
  responsibleUserId: 'artist-1',
  createdByUserId: 'editor-1',
  description: 'Chỉnh lại mắt nhân vật',
  status: 'Open',
  createdAt: '2026-11-28T00:00:00Z',
};

describe('ChangeRequestPanel (BR-40: Objection & Reject rules)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows Object button for responsible user and sends objection', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();

    render(
      <ChangeRequestPanel
        chapterId='c1'
        changeRequests={[baseCr]}
        userId='artist-1'
        workspaceRole='Artist'
        onChanged={onChanged}
      />,
    );

    expect(screen.getByRole('button', { name: 'Phản đối' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Từ chối yêu cầu' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Phản đối' }));
    await user.type(
      screen.getByPlaceholderText('Lý do phản đối yêu cầu sửa (bắt buộc)'),
      'Mắt đã vẽ đúng theo Bible v2',
    );
    await user.click(screen.getByRole('button', { name: 'Gửi phản đối' }));

    await waitFor(() => {
      expect(assignmentService.objectChangeRequest).toHaveBeenCalledWith(
        'c1',
        'cr-1',
        'Mắt đã vẽ đúng theo Bible v2',
      );
      expect(onChanged).toHaveBeenCalled();
    });
  });

  it('shows Reject button for CR creator or Producer, and NOT for responsible user', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();

    // Editor-1 is creator (not responsible)
    render(
      <ChangeRequestPanel
        chapterId='c1'
        changeRequests={[baseCr]}
        userId='editor-1'
        workspaceRole='Editor'
        onChanged={onChanged}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Phản đối' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Từ chối yêu cầu' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Từ chối yêu cầu' }));
    await user.type(
      screen.getByPlaceholderText('Lý do chấp nhận phản đối, không sửa (bắt buộc)'),
      'Đồng ý với họa sĩ, giữ nguyên bản vẽ',
    );
    await user.click(screen.getByRole('button', { name: 'Đóng yêu cầu' }));

    await waitFor(() => {
      expect(assignmentService.rejectChangeRequest).toHaveBeenCalledWith(
        'c1',
        'cr-1',
        'Đồng ý với họa sĩ, giữ nguyên bản vẽ',
      );
    });
  });

  it('displays objection reason when present on Change Request', () => {
    const objectedCr: ChangeRequestDto = {
      ...baseCr,
      objectionReason: 'Khung này đã khớp storyboard',
      objectedAt: '2026-11-28T12:00:00Z',
    };

    render(
      <ChangeRequestPanel
        chapterId='c1'
        changeRequests={[objectedCr]}
        userId='editor-1'
        workspaceRole='Editor'
        onChanged={vi.fn()}
      />,
    );

    expect(screen.getByText('Khung này đã khớp storyboard')).toBeInTheDocument();
  });
});
