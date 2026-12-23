import { waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/** Mở `Combobox`/`MemberSelect` từ ô nhập và trả về các mục đang hiện trong danh sách của chính nó. */
export async function openComboboxOptions(input: HTMLElement) {
  await userEvent.click(input);
  return waitFor(() => {
    const listId = input.getAttribute('aria-controls');
    const list = listId ? document.getElementById(listId) : null;
    if (!list) throw new Error('combobox list is not open');
    return within(list).getAllByRole('option');
  });
}

/** Chọn mục có nhãn bắt đầu bằng `label` (nhãn phụ như vai trò nằm sau tên). */
export async function pickComboboxOption(input: HTMLElement, label: string) {
  const options = await openComboboxOptions(input);
  const option = options.find((o) => o.textContent?.startsWith(label));
  if (!option) throw new Error(`no option "${label}" in ${options.map((o) => o.textContent)}`);
  await userEvent.click(option);
}
