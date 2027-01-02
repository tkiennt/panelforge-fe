import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Home } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  CountChip,
  DataTable,
  Drawer,
  EmptyState,
  Field,
  IconButton,
  MemberSelect,
  Menu,
  Combobox,
  SelectMenu,
  Tooltip,
  Input,
  Modal,
  OverviewLayout,
  Popover,
  PageHeader,
  ProgressBar,
  SearchInput,
  SectionHeader,
  SidebarItem,
  SidebarSection,
  Skeleton,
  Spinner,
  StatusBadge,
  Tabs,
  Textarea,
  Select,
  Toast,
  ToastStack,
} from './index';
import { ConfirmProvider, useConfirm } from '@/shared/context/ConfirmContext';
import { ToastProvider, useToast } from '@/shared/context/ToastContext';

afterEach(() => {
  vi.useRealTimers();
  document.getElementById('shared-overlay-root')?.remove();
});

describe('Modal', () => {
  it('supports Escape, backdrop dismissal, focus trap and focus restoration', () => {
    const onClose = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Open</button>
          <Modal
            isOpen={open}
            title='Dialog'
            closeLabel='Close'
            onClose={() => {
              onClose();
              setOpen(false);
            }}
            backdropTestId='modal-backdrop'
          >
            <button>First</button>
            <button>Last</button>
          </Modal>
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    screen.getByRole('button', { name: 'Last' }).focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
    expect(opener).toHaveFocus();
    fireEvent.click(opener);
    fireEvent.mouseDown(screen.getByTestId('modal-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('Drawer', () => {
  it('applies dialog semantics and honors the dismissible backdrop rule', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Drawer
        isOpen
        title='Panel'
        closeLabel='Close'
        onClose={onClose}
        backdropTestId='drawer-backdrop'
      >
        Body
      </Drawer>,
    );
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Panel');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
    fireEvent.mouseDown(screen.getByTestId('drawer-backdrop'));
    expect(onClose).toHaveBeenCalledOnce();
    rerender(
      <Drawer
        isOpen
        title='Panel'
        closeLabel='Close'
        onClose={onClose}
        dismissible={false}
        backdropTestId='drawer-backdrop'
      >
        Body
      </Drawer>,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.mouseDown(screen.getByTestId('drawer-backdrop'));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('ConfirmDialog and ConfirmContext', () => {
  it('requires exact type-to-confirm text', () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        isOpen
        variant='type-to-confirm'
        title='Delete'
        closeLabel='Close'
        cancelLabel='Cancel'
        confirmLabel='Confirm'
        confirmationText='Series A'
        confirmationInputLabel='Type name'
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    const submit = screen.getByTestId('confirm-delete-submit-btn');
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByTestId('confirm-delete-input'), { target: { value: 'series a' } });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByTestId('confirm-delete-input'), { target: { value: 'Series A' } });
    fireEvent.click(submit);
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('resolves the context promise true and false exactly once', async () => {
    const results: boolean[] = [];
    function Consumer() {
      const confirm = useConfirm();
      return (
        <button onClick={async () => results.push(await confirm({ title: 'Proceed?' }))}>
          Ask
        </button>
      );
    }
    render(
      <ConfirmProvider>
        <Consumer />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await act(async () => fireEvent.click(screen.getByTestId('confirm-accept-btn')));
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await act(async () => fireEvent.keyDown(document, { key: 'Escape' }));
    expect(results).toEqual([true, false]);
  });

  it('Escape closes only the topmost ConfirmDialog over an open Drawer and restores focus', async () => {
    const onDrawerClose = vi.fn();
    function Harness() {
      const confirm = useConfirm();
      return (
        <Drawer isOpen title='Nested Drawer' closeLabel='Close drawer' onClose={onDrawerClose}>
          <button type='button' onClick={() => void confirm({ title: 'Nested confirm?' })}>
            Trigger Confirm
          </button>
        </Drawer>
      );
    }
    render(
      <ConfirmProvider>
        <Harness />
      </ConfirmProvider>,
    );

    const trigger = screen.getByRole('button', { name: 'Trigger Confirm' });
    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByText('Nested confirm?')).toBeInTheDocument();
    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });

    expect(screen.queryByText('Nested confirm?')).not.toBeInTheDocument();
    expect(onDrawerClose).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();

    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    expect(onDrawerClose).toHaveBeenCalledOnce();
  });
});

describe('Alert', () => {
  it('uses alert semantics and calls controlled dismissal', () => {
    const onDismiss = vi.fn();
    render(
      <Alert tone='warning' title='Warning' dismissLabel='Dismiss' onDismiss={onDismiss}>
        Check this
      </Alert>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Check this');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});

describe('Toast', () => {
  it('preserves legacy logout and error test ids', () => {
    const { rerender } = render(
      <Toast
        toast={{
          id: 'logout',
          title: 'Signed out',
          description: 'Session ended',
          tone: 'neutral',
          type: 'logout',
        }}
        closeLabel='Close'
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByTestId('toast-item-logout')).toBeInTheDocument();
    expect(screen.getByTestId('toast-icon-logout')).toBeInTheDocument();

    rerender(
      <Toast
        toast={{
          id: 'error',
          title: 'Failed',
          description: 'Try again',
          tone: 'danger',
          type: 'error',
        }}
        closeLabel='Close'
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByTestId('toast-item-error')).toBeInTheDocument();
    expect(screen.getByTestId('toast-icon-error')).toBeInTheDocument();
  });

  it('auto-dismisses, keeps danger sticky, and renders newest first in a stack', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const info = {
      id: 'one',
      title: 'One',
      description: 'First',
      tone: 'info' as const,
      duration: 1000,
    };
    const danger = {
      id: 'two',
      title: 'Two',
      description: 'Second',
      tone: 'danger' as const,
      duration: 1000,
    };
    const { rerender } = render(<Toast toast={info} closeLabel='Close' onClose={onClose} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(onClose).toHaveBeenCalledWith('one');
    rerender(<Toast toast={danger} closeLabel='Close' onClose={onClose} />);
    act(() => vi.advanceTimersByTime(5000));
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(
      <ToastStack
        toasts={[info, danger]}
        closeLabel='Close'
        regionLabel='Notifications'
        onClose={onClose}
      />,
    );
    const titles = screen.getAllByText(/One|Two/);
    expect(titles[0]).toHaveTextContent('Two');
  });

  it('ToastContext limits the visible stack to three', () => {
    function Consumer() {
      const toast = useToast();
      return (
        <button onClick={() => ['1', '2', '3', '4'].forEach((value) => toast.info(value, value))}>
          Add
        </button>
      );
    }
    render(
      <ToastProvider>
        <Consumer />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getAllByTestId('toast-item-info')).toHaveLength(3);
    expect(screen.queryByText('1')).not.toBeInTheDocument();
  });
});

describe('Sidebar', () => {
  it('derives active state from the route and exposes collapsed tooltips', () => {
    render(
      <SidebarSection label='Main' collapsed>
        <SidebarItem href='/home' currentPath='/home' icon={Home} label='Home' collapsed />
      </SidebarSection>,
    );
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('tooltip')).toHaveTextContent('Home');
  });
});

describe('Surface primitives', () => {
  it('renders PageHeader with page and toolbar variants, heading levels, and data-testid passthrough', () => {
    const { rerender } = render(
      <PageHeader
        data-testid='page-header'
        icon={<span data-testid='ph-icon'>Icon</span>}
        eyebrow='Eyebrow text'
        title='Page Title'
        description='Page Description'
        actions={<button>Action</button>}
      />,
    );

    const header = screen.getByTestId('page-header');
    expect(header).toHaveClass('border-head-line');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Page Title');
    expect(screen.getByText('Eyebrow text')).toHaveClass('text-sienna');
    expect(screen.getByText('Page Description')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Action' })).toBeInTheDocument();
    // ink rule span
    expect(header.querySelector('span[aria-hidden="true"]')).toHaveClass('bg-accent');

    // Test heading level override and toolbar/card variants
    rerender(
      <PageHeader data-testid='page-header' variant='toolbar' as='h2' title='Toolbar Title' />,
    );
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Toolbar Title');
    expect(screen.getByTestId('page-header')).toHaveClass('bg-studio-paper-pure/95');
    expect(screen.getByTestId('page-header').querySelector('span[aria-hidden="true"]')).toBeNull();

    rerender(
      <PageHeader data-testid='page-header' variant='card' eyebrow='Studio' title='Card Title' />,
    );
    expect(screen.getByTestId('page-header')).toHaveClass('bg-head-wash');
    expect(screen.getByTestId('page-header').querySelector('span[aria-hidden="true"]')).toBeNull();
  });

  it('renders SectionHeader with count chip, heading level, and data-testid', () => {
    render(
      <SectionHeader
        data-testid='section-header'
        eyebrow='Overview'
        title='Section Title'
        count={5}
        actions={<button>Filter</button>}
      />,
    );
    expect(screen.getByTestId('section-header')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Section Title');
    const chip = screen.getByText('5');
    expect(chip).toHaveClass('bg-kraft');
    expect(chip).toHaveClass('text-kraft-ink');
    expect(screen.getByText('Overview')).toHaveClass('text-sienna');
    expect(screen.getByRole('button', { name: 'Filter' })).toBeInTheDocument();
  });

  it('renders Card with featured border strip and semantic tone colors', () => {
    const { rerender } = render(
      <Card data-testid='card' featured tone='brand'>
        <CardBody data-testid='card-body'>Body Content</CardBody>
      </Card>,
    );
    const card = screen.getByTestId('card');
    expect(card).toHaveClass('border-t-accent');
    expect(screen.getByTestId('card-body')).toHaveTextContent('Body Content');

    rerender(
      <Card data-testid='card' featured tone='ai'>
        <CardBody>AI Body</CardBody>
      </Card>,
    );
    expect(card).toHaveClass('border-t-studio-ai');

    rerender(
      <Card data-testid='card' featured tone='warning'>
        <CardBody>Warning Body</CardBody>
      </Card>,
    );
    expect(card).toHaveClass('border-t-studio-warning');
  });

  it('renders CardHeader with tone inheritance and tone-specific icon tile', () => {
    const { rerender } = render(
      <Card tone='success'>
        <CardHeader
          data-testid='card-header'
          icon={<span data-testid='icon'>Icon</span>}
          title='Success Card'
          subtitle='Card Subtitle'
          actions={<button>More</button>}
        />
      </Card>,
    );
    const cardHeader = screen.getByTestId('card-header');
    expect(cardHeader).toHaveClass('border-studio-line');
    expect(cardHeader.className).not.toMatch(/\bbg-/);
    const iconTile = screen.getByTestId('icon').parentElement;
    expect(iconTile).toHaveClass('bg-studio-mint-soft');
    expect(iconTile).toHaveClass('text-studio-success');

    // Tone only recolours the icon tile
    rerender(
      <Card tone='ai'>
        <CardHeader
          data-testid='card-header'
          icon={<span data-testid='icon'>Icon</span>}
          title='AI Card'
        />
      </Card>,
    );
    expect(screen.getByTestId('icon').parentElement).toHaveClass('bg-studio-ai-soft');
    expect(screen.getByTestId('icon').parentElement).toHaveClass('text-studio-ai');
  });
});

describe('UIQ-10 shared primitives', () => {
  it('renders button variants, loading state, and an accessible icon button', () => {
    render(
      <>
        <Button variant='primary'>Save</Button>
        <Button loading>Saving</Button>
        <IconButton aria-label='Home' icon={<Home />} />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Save' })).toHaveClass('bg-[var(--studio-action)]');
    expect(screen.getByRole('button', { name: 'Saving' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Saving' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Home' })).toBeInTheDocument();
  });

  it('renders badge tones and resolves a domain status through the shared map', () => {
    render(
      <>
        <Badge tone='ai'>AI</Badge>
        <StatusBadge kind='assignment' status='Approved' data-testid='approved-status' />
      </>,
    );
    expect(screen.getByText('AI')).toHaveClass('bg-studio-ai-soft');
    expect(screen.getByTestId('approved-status')).toHaveClass('bg-studio-mint-soft');
  });

  it('keeps soft md badge by default and supports solid, small and dot options', () => {
    render(
      <>
        <Badge data-testid='default'>Default</Badge>
        <Badge tone='danger' appearance='solid' size='sm' dot data-testid='solid'>
          Lỗi
        </Badge>
        <Badge tone='info' dot='bg-studio-danger' data-testid='custom-dot'>
          Custom
        </Badge>
      </>,
    );
    const def = screen.getByTestId('default');
    expect(def).toHaveClass('bg-studio-hover', 'px-2.5');
    expect(def.querySelector('[aria-hidden="true"]')).toBeNull();
    const solid = screen.getByTestId('solid');
    expect(solid).toHaveClass('bg-studio-danger', 'text-studio-paper-pure', 'px-2');
    expect(solid.querySelector('[aria-hidden="true"]')).toHaveClass('bg-current');
    expect(screen.getByTestId('custom-dot').querySelector('[aria-hidden="true"]')).toHaveClass(
      'bg-studio-danger',
    );
  });

  it('wires field labels, hints, errors, and native controls', () => {
    render(
      <>
        <Field label='Name' hint='Public name' error='Required' required>
          <Input />
        </Field>
        <Textarea aria-label='Notes' />
        <Select aria-label='Role'>
          <option>Writer</option>
        </Select>
      </>,
    );
    const input = screen.getByLabelText('Name*');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input.getAttribute('aria-describedby')).toContain('hint');
    expect(input.getAttribute('aria-describedby')).toContain('error');
    expect(screen.getByLabelText('Notes')).toBeInTheDocument();
    expect(screen.getByLabelText('Role')).toBeInTheDocument();
  });

  it('supports a labelled search clear action', () => {
    const onClear = vi.fn();
    render(
      <SearchInput
        aria-label='Search'
        value='draft'
        readOnly
        clearLabel='Clear search'
        onClear={onClear}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it('moves tab focus and selection with Arrow, Home, and End keys', () => {
    function Harness() {
      const [value, setValue] = useState('one');
      return (
        <Tabs
          aria-label='Sections'
          items={[
            { id: 'one', label: 'One' },
            { id: 'two', label: 'Two', count: 2 },
            { id: 'three', label: 'Three' },
          ]}
          value={value}
          onChange={setValue}
        />
      );
    }
    render(<Harness />);
    const first = screen.getByRole('tab', { name: 'One' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    const second = screen.getByRole('tab', { name: 'Two2' });
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(second, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Three' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Three' }), { key: 'Home' });
    expect(first).toHaveFocus();
  });

  it('renders Card without frame, surface or radius', () => {
    render(
      <>
        <Card data-testid='plain'>A</Card>
        <Card data-testid='padded' padding='md' radius='2xl'>
          B
        </Card>
      </>,
    );
    const plain = screen.getByTestId('plain');
    expect(plain.className).not.toMatch(/\b(border|bg-|rounded|p-\d)/);
    expect(screen.getByTestId('padded')).toHaveClass('py-3');
    expect(screen.getByTestId('padded').className).not.toMatch(/rounded/);
  });

  it('renders an EmptyState primary action from actionLabel and onAction', () => {
    const onAction = vi.fn();
    render(<EmptyState title='Trống' actionLabel='Tạo chương' onAction={onAction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tạo chương' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('renders Spinner as status only when labelled', () => {
    render(
      <>
        <Spinner label='Đang tải' data-testid='labelled' />
        <Spinner data-testid='decorative' size='xs' tone='brand' />
      </>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải');
    const deco = screen.getByTestId('decorative');
    expect(deco).toHaveAttribute('aria-hidden', 'true');
    expect(deco.querySelector('svg')).toHaveClass('size-3', 'motion-reduce:animate-none');
  });

  it('renders DataTable with density classes and min width', () => {
    render(
      <DataTable density='compact' minWidth={640} data-testid='table'>
        <thead>
          <tr>
            <th>Tên</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Mai Anh</td>
          </tr>
        </tbody>
      </DataTable>,
    );
    const table = screen.getByTestId('table');
    expect(table).toHaveClass('text-xs');
    expect(table).toHaveStyle({ minWidth: '640px' });
    expect(screen.getByRole('columnheader', { name: 'Tên' })).toBeInTheDocument();
  });

  it('renders xs toolbar IconButton with pressed state', () => {
    render(
      <IconButton aria-label='Bút' icon={<Home />} size='xs' variant='toolbar' aria-pressed />,
    );
    const btn = screen.getByRole('button', { name: 'Bút' });
    expect(btn).toHaveClass('size-7', 'rounded-md', 'aria-pressed:bg-studio-accent-soft');
  });

  it('renders empty, loading, count, and progress states accessibly', () => {
    render(
      <>
        <EmptyState
          title='No chapters'
          description='Create the first chapter'
          action={<Button>Create</Button>}
        />
        <Skeleton data-testid='skeleton' width={120} height={16} />
        <CountChip>7</CountChip>
        <ProgressBar value={0} max={0} label='Completion' data-testid='progress' />
        <ProgressBar value={0.21} max={100} label='Low storage' data-testid='progress-low' />
      </>,
    );
    expect(screen.getByRole('heading', { name: 'No chapters' })).toBeInTheDocument();
    expect(screen.getByTestId('skeleton')).toHaveStyle({ width: '120px', height: '16px' });
    expect(screen.getByText('7')).toHaveClass('bg-kraft');
    const progress = screen.getByTestId('progress');
    expect(progress).toHaveAttribute('aria-valuemax', '0');
    expect(progress.firstElementChild).toHaveStyle({ width: '0%' });
    const lowProgress = screen.getByTestId('progress-low');
    expect(lowProgress.firstElementChild).toHaveStyle({ width: '0.21%', minWidth: '6px' });
  });

  it('supports sidebar tone on SearchInput without overriding --sb-* theme vars', () => {
    render(
      <SearchInput
        aria-label='Tìm panel'
        clearLabel='Xóa'
        tone='sidebar'
        value='chương'
        onChange={() => {}}
        onClear={() => {}}
      />,
    );
    const input = screen.getByRole('searchbox', { name: 'Tìm panel' });
    expect(input).toHaveClass(
      'border-[var(--sb-border)]',
      'bg-[var(--sb-hover)]',
      'text-[var(--sb-text)]',
    );
    expect(screen.getByRole('button', { name: 'Xóa' })).toHaveClass('text-[var(--sb-muted)]');
  });

  it('uses --studio-* and dark mode tokens on Badge and core primitives under data-theme=dark', () => {
    document.documentElement.dataset.theme = 'dark';
    try {
      render(
        <>
          <Badge tone='brand'>Soft</Badge>
          <Badge tone='brand' appearance='solid'>
            Solid
          </Badge>
          <Card data-testid='dark-card'>
            <CardBody>Dark Card</CardBody>
          </Card>
          <Alert tone='info'>Dark Alert</Alert>
          <Button variant='secondary'>Secondary</Button>
          <Input aria-label='Dark input' />
        </>,
      );
      expect(screen.getByText('Soft')).toHaveClass('bg-studio-accent-soft', 'text-studio-accent-text');
      expect(screen.getByText('Solid')).toHaveClass('bg-studio-accent-text', 'text-studio-paper-pure');
      expect(screen.getByTestId('dark-card')).toHaveClass('text-studio-ink');
      expect(screen.getByRole('button', { name: 'Secondary' })).toHaveClass(
        'bg-studio-paper-pure',
        'text-studio-ink',
      );
      expect(screen.getByRole('textbox', { name: 'Dark input' })).toHaveClass(
        'bg-studio-paper-pure',
        'text-studio-ink',
      );
    } finally {
      delete document.documentElement.dataset.theme;
    }
  });

  it('renders ButtonLink, DataTable rowEmphasis, SectionHeader note, OverviewLayout, and chapterWaiting StatusBadge', () => {
    render(
      <MemoryRouter>
        <OverviewLayout
          header={<PageHeader title='Series' />}
          turn={<div data-testid='layout-turn'>Turn</div>}
          main={
            <>
              <SectionHeader title='Chapters' count={2} note='read-only' />
              <DataTable>
                <tbody>
                  <tr data-emphasis='turn'>
                    <td>Ch.1</td>
                    <td>
                      <StatusBadge kind='chapterWaiting' status='mine' appearance='solid' />
                    </td>
                    <td>
                      <ButtonLink to='/write' variant='primary' size='sm'>
                        Write
                      </ButtonLink>
                    </td>
                  </tr>
                  <tr data-emphasis='blocked'>
                    <td>Ch.2</td>
                    <td>
                      <StatusBadge kind='chapterWaiting' status='review' />
                    </td>
                    <td>
                      <ButtonLink to='/view' variant='ghost' size='sm'>
                        View
                      </ButtonLink>
                    </td>
                  </tr>
                </tbody>
              </DataTable>
            </>
          }
          aside={<div data-testid='layout-aside'>Aside</div>}
          reference={<div data-testid='layout-ref'>Reference</div>}
        />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('layout-turn')).toBeInTheDocument();
    expect(screen.getByTestId('layout-aside')).toBeInTheDocument();
    expect(screen.getByTestId('layout-ref')).toBeInTheDocument();
    expect(screen.getByText('read-only')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Write' })).toHaveAttribute('href', '/write');
    expect(screen.getByRole('link', { name: 'Write' })).toHaveAttribute('data-variant', 'primary');
    expect(screen.getByRole('link', { name: 'View' })).toHaveAttribute('data-variant', 'ghost');
    expect(screen.getByText('Tới lượt bạn')).toHaveClass('bg-studio-accent-text', 'text-studio-paper-pure');
    expect(screen.getByText('Chờ duyệt')).toBeInTheDocument();
  });
});

describe('Popover', () => {
  function Harness({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
    const inputRef = React.useRef<HTMLInputElement>(null);
    return (
      <Popover
        data-testid='pop'
        aria-label='Bộ lọc'
        role='region'
        initialFocusRef={inputRef}
        onOpenChange={onOpenChange}
        trigger={(props) => (
          <button type='button' {...props}>
            Mở
          </button>
        )}
      >
        {({ close }) => (
          <>
            <input ref={inputRef} aria-label='Tìm' />
            <button type='button' onClick={close}>
              Xong
            </button>
          </>
        )}
      </Popover>
    );
  }

  it('toggles from the trigger, reports open state and focuses initialFocusRef', async () => {
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    const trigger = screen.getByRole('button', { name: 'Mở' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('pop')).toHaveAttribute('data-state', 'open');
    expect(screen.getByRole('region', { name: 'Bộ lọc' })).toBe(screen.getByTestId('pop'));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    await waitFor(() => expect(screen.getByLabelText('Tìm')).toHaveFocus());

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('closes on Escape and from the render-prop close, returning focus to the trigger', async () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Mở' });

    fireEvent.click(trigger);
    const input = await screen.findByLabelText('Tìm');
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(trigger).toHaveFocus());

    fireEvent.click(trigger);
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.click(screen.getByText('Xong'));
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('follows a controlled open prop and reports changes through onOpenChange', () => {
    const onOpenChange = vi.fn();
    function Controlled() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type='button' onClick={() => setOpen(true)}>
            Mở từ ngoài
          </button>
          <Popover
            open={open}
            onOpenChange={(next) => {
              onOpenChange(next);
              setOpen(next);
            }}
            data-testid='pop'
            trigger={(props) => (
              <button type='button' {...props}>
                Nút
              </button>
            )}
          >
            {({ close }) => (
              <button type='button' onClick={close}>
                Đóng
              </button>
            )}
          </Popover>
        </>
      );
    }
    render(<Controlled />);
    const trigger = screen.getByRole('button', { name: 'Nút' });

    fireEvent.click(screen.getByRole('button', { name: 'Mở từ ngoài' }));
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('pop')).toHaveAttribute('data-state', 'open');

    fireEvent.click(screen.getByText('Đóng'));
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('closes when pressing outside (light dismiss)', async () => {
    render(
      <>
        <Harness />
        <p>Ngoài</p>
      </>,
    );
    const trigger = screen.getByRole('button', { name: 'Mở' });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await act(async () => {
      fireEvent.pointerDown(screen.getByText('Ngoài'));
      fireEvent.mouseDown(screen.getByText('Ngoài'));
      fireEvent.click(screen.getByText('Ngoài'));
    });
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
  });
});

describe('Menu', () => {
  function Harness({ onRename, onDelete }: { onRename: () => void; onDelete: () => void }) {
    return (
      <Menu
        aria-label='Thao tác'
        data-testid='menu'
        trigger={(props) => (
          <button type='button' {...props}>
            Thao tác
          </button>
        )}
        items={[
          { id: 'rename', label: 'Đổi tên', onSelect: onRename },
          { id: 'sep', separator: true },
          { id: 'delete', label: 'Xoá', onSelect: onDelete, danger: true },
        ]}
      />
    );
  }

  it('opens from the trigger, moves with arrow keys and runs the item on Enter', async () => {
    const onRename = vi.fn();
    const onDelete = vi.fn();
    render(<Harness onRename={onRename} onDelete={onDelete} />);
    const trigger = screen.getByRole('button', { name: 'Thao tác' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');

    fireEvent.click(trigger);
    const menu = await screen.findByRole('menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Đổi tên', 'Xoá']);

    items[0].focus();
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    await waitFor(() => expect(items[1]).toHaveFocus());
    fireEvent.click(items[1]);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onRename).not.toHaveBeenCalled();
    await waitFor(() => expect(menu).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    render(<Harness onRename={vi.fn()} onDelete={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'Thao tác' });
    fireEvent.click(trigger);
    const menu = await screen.findByRole('menu');
    fireEvent.keyDown(menu, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe('SelectMenu', () => {
  const options = [
    { value: '', label: 'Mặc định theo chương' },
    { value: '1.2', label: 'Trang 1 · Panel 2' },
    { value: '2.1', label: 'Trang 2 · Panel 1' },
  ];

  it('shows the chosen label, opens a listbox and reports the picked value', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SelectMenu aria-label='Panel' value='' onChange={onChange} options={options} />);
    const trigger = screen.getByRole('combobox', { name: 'Panel' });
    expect(trigger).toHaveTextContent('Mặc định theo chương');

    await user.click(trigger);
    await screen.findByRole('listbox');
    await user.click(screen.getByRole('option', { name: 'Trang 2 · Panel 1' }));
    expect(onChange).toHaveBeenCalledWith('2.1');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });

  it('shows the placeholder when the value matches no option and closes on Escape', async () => {
    const user = userEvent.setup();
    render(
      <SelectMenu
        aria-label='Panel'
        value='missing'
        placeholder='Chọn panel'
        onChange={vi.fn()}
        options={options.slice(1)}
      />,
    );
    const trigger = screen.getByRole('combobox', { name: 'Panel' });
    expect(trigger).toHaveTextContent('Chọn panel');
    fireEvent.click(trigger);
    const listbox = await screen.findByRole('listbox');
    fireEvent.keyDown(listbox, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe('Combobox', () => {
  const options = [
    { value: 'u1', label: 'Mai Anh', description: 'Letterer' },
    { value: 'u2', label: 'Trần Bình', description: 'Artist' },
    { value: 'u3', label: 'Lê Chi', description: 'Artist' },
  ];
  const optionNames = () => screen.queryAllByRole('option').map((o) => o.textContent);

  it('filters by label and description without diacritics', async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label='Người nhận' value='' onChange={vi.fn()} options={options} />);
    const input = screen.getByRole('combobox', { name: 'Người nhận' });

    await user.clear(input);
    await user.type(input, 'tran');
    await waitFor(() => expect(optionNames()).toEqual(['Trần BìnhArtist']));

    await user.clear(input);
    await user.type(input, 'artist');
    await waitFor(() => expect(optionNames()).toEqual(['Trần BìnhArtist', 'Lê ChiArtist']));

    await user.clear(input);
    await user.type(input, 'zzz');
    await waitFor(() => expect(screen.getByText('Không có mục nào khớp')).toBeInTheDocument());
  });

  it('picks the highlighted option with arrow keys and Enter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Combobox aria-label='Người nhận' value='' onChange={onChange} options={options} />);
    const input = screen.getByRole('combobox', { name: 'Người nhận' });
    await user.clear(input);
    await user.type(input, 'chi');
    await waitFor(() => expect(optionNames()).toEqual(['Lê ChiArtist']));
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    await waitFor(() => expect(screen.getByRole('option')).toHaveAttribute('data-highlighted'));
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('u3');
  });

  it('ignores Enter while an IME is composing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Combobox aria-label='Người nhận' value='' onChange={onChange} options={options} />);
    const input = screen.getByRole('combobox', { name: 'Người nhận' });
    await user.clear(input);
    await user.type(input, 'mai');
    await waitFor(() => expect(optionNames()).toEqual(['Mai AnhLetterer']));
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    await waitFor(() => expect(screen.getByRole('option')).toHaveAttribute('data-highlighted'));
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('u1');
  });

  it('opens its list inside an open Modal so the list is not behind the dialog', async () => {
    const user = userEvent.setup();
    render(
      <Modal isOpen title='Giao việc' closeLabel='Đóng' onClose={vi.fn()}>
        <Combobox aria-label='Người nhận' value='' onChange={vi.fn()} options={options} />
      </Modal>,
    );
    const input = screen.getByRole('combobox', { name: 'Người nhận' });
    await user.clear(input);
    await user.type(input, 'mai');
    const listbox = await screen.findByRole('listbox');
    expect(input.closest('dialog')).not.toBeNull();
    expect(input.closest('dialog')).toContainElement(listbox);
  });
});

describe('MemberSelect', () => {
  it('shows names with role, selects a member and shows loading text', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <MemberSelect
        aria-label='Người nhận'
        value=''
        onChange={onChange}
        placeholder='Chọn người'
        members={[{ userId: 'u1', fullName: 'Mai Anh', role: 'Letterer' }]}
      />,
    );
    const input = screen.getByRole('combobox', { name: 'Người nhận' });
    expect(input).toHaveAttribute('placeholder', 'Chọn người');
    await user.clear(input);
    await user.type(input, 'letterer');
    await user.click(await screen.findByRole('option', { name: /Mai Anh/ }));
    expect(onChange).toHaveBeenCalledWith('u1');

    rerender(
      <MemberSelect
        aria-label='Người nhận'
        value=''
        onChange={onChange}
        placeholder='Chọn người'
        loading
        loadingLabel='Đang tải'
        members={[]}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Người nhận' })).toHaveAttribute(
      'placeholder',
      'Đang tải',
    );
  });
});

describe('Tooltip', () => {
  it('shows on keyboard focus and hides on Escape', async () => {
    render(
      <Tooltip content='Lưu bản thảo' delay={0}>
        <button type='button' aria-label='Lưu'>
          S
        </button>
      </Tooltip>,
    );
    const trigger = screen.getByRole('button', { name: 'Lưu' });
    act(() => trigger.focus());
    fireEvent.focus(trigger);
    expect(await screen.findByText('Lưu bản thảo')).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Lưu bản thảo')).not.toBeInTheDocument());
  });
});
