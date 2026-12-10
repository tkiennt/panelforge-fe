import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/lib/i18n';
import type { KanbanCard } from '@/types';
import { PageDetailModal } from './PageDetailModal';

const card: KanbanCard = {
  id: 'card-2',
  pageNumber: 'PAGE 2',
  stage: 'pencil',
  title: 'Dragonball',
  assignee: 'Kenji S.',
  assigneeRole: 'ARTIST',
  assigneeInitials: 'KS',
  avatarBg: '',
  pageType: 'Action',
  dueText: '',
  tags: [],
};

describe('Artist page details', () => {
  it.each([
    [
      'vi',
      'Kenji S. (Hoạ sĩ)',
      '3. Đi nét',
      'Đã đổi công đoạn',
      'Trang 2 đã chuyển sang công đoạn Đi nét.',
    ],
    ['en', 'Kenji S. (Artist)', '3. Ink', 'Stage updated', 'Page 2 moved to Ink.'],
  ])('localizes the assignee and stage change in %s', (lang, assignee, ink, toast, description) => {
    localStorage.setItem('panelforge_lang', lang);
    const onShowToast = vi.fn();
    const onUpdateStage = vi.fn();
    try {
      render(
        <I18nProvider>
          <PageDetailModal
            card={card}
            onClose={vi.fn()}
            onShowToast={onShowToast}
            onUpdateStage={onUpdateStage}
          />
        </I18nProvider>,
      );
      expect(screen.getByText(assignee)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: ink }));
      expect(onUpdateStage).toHaveBeenCalledWith('card-2', 'ink');
      expect(onShowToast).toHaveBeenCalledWith(toast, description);
    } finally {
      localStorage.removeItem('panelforge_lang');
    }
  });
});
