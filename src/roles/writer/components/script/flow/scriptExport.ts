import { ScriptLineKind } from '@/services/scriptLine.service';
import type { ChapterScriptBody } from '@/services/chapter.service';

export interface ScriptExportLabels {
  page: (n: number) => string;
  panel: (n: number) => string;
  thought: string;
  narration: string;
  sfx: string;
}

/** Bố cục comic script: TRANG / KHUNG + chỉ dẫn, rồi TÊN⇥thoại, lời dẫn và SFX. */
export function scriptToText(
  title: string,
  body: ChapterScriptBody,
  labels: ScriptExportLabels,
): string {
  const out = [title];
  for (const page of body.pages ?? []) {
    out.push('', labels.page(page.number));
    for (const panel of page.panels ?? []) {
      out.push('', [labels.panel(panel.number), panel.direction].filter(Boolean).join(': '));
      for (const line of panel.lines ?? []) {
        if (line.kind === ScriptLineKind.Sfx) out.push(`${labels.sfx} ${line.text}`);
        else if (line.kind === ScriptLineKind.Dialogue || line.kind === ScriptLineKind.Thought) {
          const who = [
            line.speakerLabel,
            line.kind === ScriptLineKind.Thought && `(${labels.thought})`,
          ]
            .filter(Boolean)
            .join(' ');
          out.push(`${who}\t${line.text}`);
        } else out.push(`${labels.narration} ${line.text}`);
      }
    }
  }
  return `${out.join('\r\n')}\r\n`;
}

/** Chữ bắt đầu bằng = + - @ sẽ bị Excel chạy như công thức, nên thêm dấu nháy đơn. */
const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = typeof value === 'string' && /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function scriptToCsv(body: ChapterScriptBody): string {
  const rows: unknown[][] = [['page', 'panel', 'order', 'kind', 'speaker', 'text', 'lineId']];
  for (const page of body.pages ?? [])
    for (const panel of page.panels ?? [])
      (panel.lines ?? []).forEach((line, i) =>
        rows.push([
          page.number,
          panel.number,
          i + 1,
          ScriptLineKind[line.kind],
          line.speakerLabel,
          line.text,
          line.id,
        ]),
      );
  // BOM để Excel đọc đúng tiếng Việt.
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** Mở hộp in của trình duyệt; người dùng chọn "Lưu thành PDF" ở đó. */
export function printScript(title: string, text: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const win = frame.contentWindow;
  if (!win) return frame.remove();
  const pre = win.document.createElement('pre');
  pre.textContent = text;
  pre.style.cssText = 'font:12pt/1.5 Inter,sans-serif;white-space:pre-wrap;tab-size:12';
  win.document.title = title;
  win.document.body.appendChild(pre);
  win.addEventListener('afterprint', () => frame.remove());
  win.focus();
  win.print();
}
