import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  DataTable,
  DataTableGroupRow,
  Field,
  Input,
  LockedButton,
  MilestoneChip,
  Workbench,
} from '.';

describe('v3 primitives', () => {
  it('disables a locked button and links it to the reason', () => {
    render(<LockedButton lockedReason='Còn 3 chương chưa khoá'>Đóng arc</LockedButton>);
    const button = screen.getByRole('button', { name: 'Đóng arc' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Còn 3 chương chưa khoá');
  });

  it('renders a plain button when there is no reason', () => {
    render(<LockedButton>Đóng arc</LockedButton>);
    expect(screen.getByRole('button', { name: 'Đóng arc' })).toBeEnabled();
  });

  it('names a milestone by its full label', () => {
    render(<MilestoneChip item={{ letter: 'S', label: 'Thiết lập' }} />);
    expect(screen.getByRole('img', { name: 'Thiết lập' })).toHaveTextContent('S');
  });

  it('shows the counter without changing the field name', () => {
    render(
      <Field label='Lý do' counter={{ value: 12, max: 500 }}>
        <Input />
      </Field>,
    );
    expect(screen.getByRole('textbox', { name: 'Lý do' })).toBeInTheDocument();
    expect(screen.getByText('12/500')).toBeInTheDocument();
  });

  it('names both workbench side columns and skips missing ones', () => {
    render(
      <Workbench left='Trang 1' leftLabel='Cấu trúc trang'>
        Bản thảo
      </Workbench>,
    );
    expect(screen.getAllByRole('complementary')).toHaveLength(1);
    expect(screen.getByRole('complementary', { name: 'Cấu trúc trang' })).toHaveTextContent(
      'Trang 1',
    );
  });

  it('spans a group row across the table', () => {
    render(
      <DataTable>
        <tbody>
          <DataTableGroupRow label='Sẵn sàng' count={2} tone='success' colSpan={5} />
        </tbody>
      </DataTable>,
    );
    expect(screen.getByText('Sẵn sàng').closest('th')).toHaveAttribute('colspan', '5');
  });
});
