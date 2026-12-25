import { ScriptLineKind } from '@/services/scriptLine.service';
import type { ChapterScriptBody } from '@/services/chapter.service';

/** D9: trang nhiều khung hơn mức này thì khung quá nhỏ để đặt thoại, nên cảnh báo. */
export const MAX_PANELS_PER_PAGE = 7;

export const countWords = (text?: string | null): number =>
  (text ?? '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** "KAI (THÌ THẦM)" và "KAI" là cùng một nhân vật. */
const speakerName = (label?: string | null) => (label ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();

export const isSpoken = (kind: ScriptLineKind) =>
  kind === ScriptLineKind.Dialogue || kind === ScriptLineKind.Thought;

export interface ScriptStats {
  pages: { number: number; panels: number; words: number; speakers: string[] }[];
  lines: { dialogue: number; thought: number; narration: number; sfx: number };
  /** Chỉ dòng Thoại và Suy nghĩ có tên mới tính là nhân vật nói. */
  speakers: { name: string; lines: number; words: number }[];
}

export function readScriptStats(body: ChapterScriptBody): ScriptStats {
  const lines = { dialogue: 0, thought: 0, narration: 0, sfx: 0 };
  const speakers = new Map<string, { name: string; lines: number; words: number }>();
  const pages = (body.pages ?? []).map((page) => {
    const onPage = new Set<string>();
    let words = 0;
    for (const line of (page.panels ?? []).flatMap((panel) => panel.lines ?? [])) {
      if (line.kind === ScriptLineKind.Sfx) lines.sfx += 1;
      else if (!isSpoken(line.kind)) lines.narration += 1;
      else {
        lines[line.kind === ScriptLineKind.Thought ? 'thought' : 'dialogue'] += 1;
        const count = countWords(line.text);
        words += count;
        const name = speakerName(line.speakerLabel);
        if (!name) continue;
        onPage.add(name);
        const row = speakers.get(name) ?? { name, lines: 0, words: 0 };
        row.lines += 1;
        row.words += count;
        speakers.set(name, row);
      }
    }
    return {
      number: page.number,
      panels: page.panels?.length ?? 0,
      words,
      speakers: [...onPage],
    };
  });
  return { pages, lines, speakers: [...speakers.values()].sort((a, b) => b.words - a.words) };
}
