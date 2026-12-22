import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/lib/i18n';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { CreatePersonalSeriesModal } from './CreatePersonalSeriesModal';

const setup = () => {
  const onCreated = vi.fn();
  render(
    <I18nProvider>
      <CreatePersonalSeriesModal workspaceId='ws-1' onClose={vi.fn()} onCreated={onCreated} />
    </I18nProvider>,
  );
  return { onCreated, name: screen.getByLabelText(/Tên series/), user: userEvent.setup() };
};

describe('CreatePersonalSeriesModal', () => {
  beforeEach(() => localStorage.setItem('panelforge_lang', 'vi'));
  afterEach(() => vi.restoreAllMocks());

  it('asks for a name and an optional synopsis, and sends null when it is left empty', async () => {
    const created = { id: 's1', title: 'Naruto' } as SeriesDto;
    const create = vi.spyOn(seriesService, 'createSeries').mockResolvedValue(created);
    const { name, onCreated, user } = setup();

    expect(screen.getAllByRole('textbox')).toEqual([
      name,
      screen.getByLabelText('Tóm tắt (không bắt buộc)'),
    ]);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(name).toHaveFocus();

    await user.type(name, '  Naruto {Enter}');
    expect(create).toHaveBeenCalledWith('ws-1', { title: 'Naruto', synopsis: null });
    expect(onCreated).toHaveBeenCalledWith(created);
  });

  it.each([
    ['   ', null],
    [' Cậu bé làng Lá ', 'Cậu bé làng Lá'],
  ])('sends synopsis %j as %j', async (typed, sent) => {
    const create = vi.spyOn(seriesService, 'createSeries').mockResolvedValue({} as SeriesDto);
    const { name, user } = setup();

    await user.type(name, 'Naruto');
    await user.type(screen.getByLabelText(/Tóm tắt/), typed);
    await user.click(screen.getByRole('button', { name: 'Tạo series' }));
    expect(create).toHaveBeenCalledWith('ws-1', { title: 'Naruto', synopsis: sent });
  });

  it('shows a blank name and a server failure on the field and keeps the typed name', async () => {
    const create = vi
      .spyOn(seriesService, 'createSeries')
      .mockRejectedValue(new Error('Mất kết nối'));
    const { name, onCreated, user } = setup();

    await user.type(name, ' {Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('Nhập tên series.');
    expect(create).not.toHaveBeenCalled();

    await user.type(name, 'Naruto{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Mất kết nối');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveValue(' Naruto');
    expect(onCreated).not.toHaveBeenCalled();
  });
});
