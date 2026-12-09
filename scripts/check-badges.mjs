#!/usr/bin/env node
// badge:check — luật badge của DESIGN_RULES §4.11 (plan 23 BDG) trên src/**/*.tsx.
//   node scripts/check-badges.mjs                 báo cáo, exit 1 nếu có vi phạm mới của luật cứng
//   node scripts/check-badges.mjs --list <luật>   liệt kê từng chỗ của một luật
//   node scripts/check-badges.mjs --json          in toàn bộ kết quả dạng JSON
//   node scripts/check-badges.mjs --prune         xoá khỏi baseline những chỗ đã sửa xong
//   node scripts/check-badges.mjs --write-baseline  chỉ dùng khi lập baseline lần đầu (BDG-01)
//
// Một "badge" là <Badge>, <StatusBadge>, <CountChip> hoặc <span> tự viết có dáng viên thuốc
// (rounded-full|md + px-1.5..2.5 + py-0..0.5). Không quét src/shared/ui/ và file test.
// Baseline khoá theo file + luật + nội dung (không theo số dòng) nên sửa chỗ khác trong file không làm lệch.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name) => args.includes(name);
const optValue = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

// ---------- i18n (vi) để đọc chữ thật của badge ----------
const flat = (o, prefix = '', acc = {}) => {
  for (const [k, v] of Object.entries(o)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flat(v, key, acc);
    else acc[key] = String(v);
  }
  return acc;
};
const vi = {};
const viDir = path.join(root, 'src/locales/vi');
for (const f of fs.readdirSync(viDir).filter((f) => f.endsWith('.json'))) {
  const ns = f.slice(0, -5);
  for (const [k, v] of Object.entries(flat(JSON.parse(fs.readFileSync(path.join(viDir, f), 'utf8'))))) vi[`${ns}:${k}`] = v;
}

// ---------- quét file ----------
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    const rel = path.relative(root, p).split(path.sep).join('/');
    if (e.isDirectory()) {
      if (rel !== 'src/shared/ui' && e.name !== 'node_modules') walk(p);
    } else if (/\.tsx$/.test(e.name) && !/\.(test|spec|stories)\./.test(e.name)) files.push(p);
  }
};
walk(path.join(root, 'src'));

// Tìm dấu ">" kết thúc thẻ mở, bỏ qua ">" nằm trong {…} hoặc chuỗi (vd `tone={n > 0 ? …}`).
const openTagEnd = (src, i) => {
  let depth = 0;
  let quote = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === quote && src[i - 1] !== '\\') quote = null;
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return i;
  }
  return -1;
};

// Bỏ các biểu thức {…} (lồng nhau) để lấy chữ viết thẳng trong JSX.
const stripExpressions = (s) => {
  let out = '';
  let depth = 0;
  for (const c of s) {
    if (c === '{') depth++;
    else if (c === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0) out += c;
  }
  return out;
};

const STEADY = ['Ổn', 'Bố cục cân đối', 'Đạt thiết kế', 'Đã khớp', 'Hiện tại', 'Hiện hành', 'Đang dùng', 'Đang hoạt động', 'Chính thức'];
const GLYPH = /[✓✔✗⚑★☆•\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const CAPS = /(?<!\p{L})\p{Lu}{2,}(?:[\s:]+\p{Lu}{2,})+(?!\p{L})|(?<!\p{L})\p{Lu}{5,}(?!\p{L})/u;
const PILL_CLASS = (cls) =>
  /rounded-(full|md)\b/.test(cls) && /\bpx-(1\.5|2|2\.5)\b/.test(cls) && /\bpy-(0|0\.5|px)\b/.test(cls) && /\b(bg|border)-/.test(cls);

const badges = [];
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  const rel = path.relative(root, f).split(path.sep).join('/');
  const namespaces = [...src.matchAll(/useTranslation\(\s*\[?\s*['"]([\w-]+)['"]/g)].map((m) => m[1]);
  const lookup = (key) => {
    const cands = key.includes(':') ? [key] : [...namespaces, 'common'].map((n) => `${n}:${key}`);
    if (!key.includes(':') && key.includes('.')) cands.push(key.replace('.', ':'));
    const hit = cands.find((c) => vi[c] !== undefined);
    return hit ? vi[hit] : undefined;
  };
  const lineOf = (i) => src.slice(0, i).split('\n').length;

  const take = (kind, start, tagName) => {
    const end = openTagEnd(src, start);
    if (end < 0) return;
    const open = src.slice(start, end + 1);
    if (open.endsWith('/>')) {
      badges.push({ kind, file: rel, line: lineOf(start), open, body: '', strings: [], literal: '' });
      return;
    }
    const close = src.indexOf(`</${tagName}>`, end);
    if (close < 0) return;
    const body = src.slice(end + 1, close);
    if (kind === 'pill' && /<span\b/.test(body)) {
      // Viên tự viết lồng span con: chỉ tính khi span con là chấm/icon, không phải một badge khác.
      if (/<span\b[^>]*rounded-(full|md)[^>]*px-/.test(body)) return;
    }
    const strings = [];
    // t('khoá', 'mặc định') hoặc t('khoá', { defaultValue: '…' }): chữ lấy từ locale vi, thiếu khoá thì lấy chữ mặc định.
    const T_CALL = /\b(?:t|t[A-Z]\w*|i18n\.t)\(\s*(['"])([\w.:-]+)\1(?:\s*,\s*\{(?![^{}]*defaultValue)[^{}]*\})?(?:\s*,\s*(?:\{\s*defaultValue:\s*)?(['"])([^'"\n]*)\3)?/g;
    for (const m of body.matchAll(T_CALL)) {
      const v = lookup(m[2]) ?? m[4];
      if (v !== undefined) strings.push(v);
    }
    // Chuỗi còn lại trong biểu thức ({isEn ? 'Source' : 'Gốc'}, {x ?? 'All'}) là chữ hiển thị viết cứng.
    // Bỏ qua chuỗi so sánh (status === 'Draft') và class Tailwind.
    const bare = stripTags(body).replace(T_CALL, '').replace(/defaultValue:\s*(['"])[^'"\n]*\1/g, '');
    const literalsInExpr = [];
    for (const m of bare.matchAll(/(['"])([^'"\n]{2,}?)\1/g)) {
      const s = m[2];
      const before = bare.slice(Math.max(0, m.index - 24), m.index);
      const after = bare.slice(m.index + m[0].length, m.index + m[0].length + 6);
      if (/[!=]==?\s*$/.test(before) || /^\s*[!=]==?/.test(after)) continue;
      if (/^[a-z0-9:./[\]_-]+(\s+[a-z0-9:./[\]_-]+)*$/.test(s)) continue;
      if (/\p{L}/u.test(s) && (/^[A-ZĐ]/.test(s) || /[À-ỹ]/.test(s))) literalsInExpr.push(s);
    }
    const literal = stripExpressions(stripTags(body)).replace(/\s+/g, ' ').trim();
    if (literal) strings.push(literal);
    strings.push(...literalsInExpr);
    badges.push({ kind, file: rel, line: lineOf(start), open, body, strings, literal, literalsInExpr });
  };

  for (const m of src.matchAll(/<(Badge|StatusBadge|CountChip)\b/g)) take(m[1], m.index, m[1]);
  for (const m of src.matchAll(/<span\b/g)) {
    const end = openTagEnd(src, m.index);
    if (end < 0) continue;
    const open = src.slice(m.index, end + 1);
    const cls = (open.match(/className=(?:\{`([^`]*)`\}|['"]([^'"]*)['"]|\{cn\(([\s\S]*)\)\})/) || []).slice(1).find(Boolean) ?? '';
    if (!PILL_CLASS(cls) || open.endsWith('/>')) continue;
    take('pill', m.index, 'span');
  }
}

function stripTags(s) {
  // Bỏ thẻ JSX (cả thuộc tính) để chỉ còn chữ và biểu thức con.
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '<' && /[A-Za-z/]/.test(s[i + 1] ?? '')) {
      const end = openTagEnd(s, i);
      if (end < 0) break;
      i = end;
    } else out += s[i];
  }
  return out;
}

// ---------- luật ----------
const words = (s) => s.replace(/\{[^}]*\}/g, 'X').split(/\s+/).filter(Boolean).length;
const RULES = {
  handRolled: { hard: true, desc: 'viên thuốc tự viết, phải dùng Badge/StatusBadge/CountChip', test: (b) => b.kind === 'pill' },
  glyph: { hard: true, desc: 'ký hiệu hoặc emoji trong badge (✓ ⚑ ★ …)', test: (b) => b.strings.some((s) => GLYPH.test(s)) },
  caps: {
    hard: true,
    desc: 'chữ HOA trong badge',
    test: (b) => /\buppercase\b/.test(b.open) || b.strings.some((s) => CAPS.test(s.replace(/\{[^}]*\}/g, ''))),
  },
  literal: {
    hard: true,
    desc: 'chữ viết cứng, không qua i18n',
    test: (b) => /\p{L}{2,}/u.test(b.literal) || (b.literalsInExpr ?? []).length > 0,
  },
  pulse: { hard: true, desc: 'animate-pulse trong badge', test: (b) => /animate-pulse/.test(b.open + b.body) },
  long: { hard: false, desc: 'chữ quá 4 từ (câu, hướng dẫn)', test: (b) => b.strings.some((s) => words(s) > 4) },
  steady: {
    hard: false,
    desc: 'badge cho trạng thái bình thường',
    test: (b) => b.strings.some((s) => STEADY.some((x) => s.trim().replace(/[✓\s]+$/, '').toLowerCase() === x.toLowerCase())),
  },
  dotIcon: {
    hard: false,
    desc: 'vừa chấm vừa icon',
    test: (b) => {
      const dot = /\bdot\b/.test(b.open) || /(size|w)-1\.5\b[^>]*rounded-full|rounded-full[^>]*(size|w)-1\.5\b/.test(b.body);
      const icon = /\bicon=/.test(b.open) || /<[A-Z]\w+\b[^>]*(className|aria-hidden)/.test(b.body);
      return dot && icon;
    },
  },
};

const fp = (b) => `${b.file}|${(b.strings.join(' / ') || b.open).replace(/\s+/g, ' ').slice(0, 120)}`;
const hits = Object.fromEntries(Object.keys(RULES).map((r) => [r, []]));
for (const b of badges) for (const [name, r] of Object.entries(RULES)) if (r.test(b)) hits[name].push(b);

// Cụm dày: ≥ 3 badge trong 8 dòng của cùng file, các nhánh loại trừ nhau vẫn bị tính nên chỉ cảnh báo.
const dense = [];
const byFile = {};
for (const b of badges) (byFile[b.file] ??= []).push(b);
for (const [file, bs] of Object.entries(byFile)) {
  bs.sort((a, b) => a.line - b.line);
  let s = 0;
  for (let i = 1; i <= bs.length; i++) {
    if (i === bs.length || bs[i].line - bs[i - 1].line > 8) {
      if (i - s >= 3) dense.push({ file, line: bs[s].line, size: i - s });
      s = i;
    }
  }
}

// ---------- allowlist, baseline ----------
const readJson = (name, fallback) => {
  const p = path.join(root, 'scripts', name);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fallback;
};
const allow = readJson('badge-allowlist.json', { entries: [] }).entries;
for (const a of allow) if (!a.reason) throw new Error(`badge-allowlist.json: thiếu reason cho ${JSON.stringify(a)}`);
const allowed = (rule, b) => allow.some((a) => a.rule === rule && a.file === b.file && (!a.text || b.strings.join(' / ').includes(a.text)));

const baselinePath = path.join(root, 'scripts', 'badge-baseline.json');
const baseline = readJson('badge-baseline.json', { note: '', entries: {} });
const counts = (rule) => {
  const c = {};
  for (const b of hits[rule]) if (!allowed(rule, b)) c[fp(b)] = (c[fp(b)] ?? 0) + 1;
  return c;
};
const current = {};
for (const [name, r] of Object.entries(RULES)) if (r.hard) for (const [k, n] of Object.entries(counts(name))) current[`${name}|${k}`] = n;

if (opt('--write-baseline')) {
  baseline.note =
    'Badge vi phạm luật cứng của DESIGN_RULES §4.11 có sẵn lúc lập BDG-01. Chỉ được thu nhỏ: sửa rồi chạy "npm run badge:check -- --prune".';
  baseline.entries = Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n');
  console.log(`Đã ghi baseline: ${Object.values(current).reduce((a, b) => a + b, 0)} chỗ.`);
  process.exit(0);
}
if (opt('--prune')) {
  let removed = 0;
  for (const [k, n] of Object.entries(baseline.entries)) {
    const now = Math.min(n, current[k] ?? 0);
    removed += n - now;
    if (now) baseline.entries[k] = now;
    else delete baseline.entries[k];
  }
  fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n');
  console.log(`badge:check --prune: bỏ ${removed} chỗ đã sửa khỏi baseline, còn ${Object.values(baseline.entries).reduce((a, b) => a + b, 0)}.`);
  process.exit(0);
}

const list = optValue('--list');
if (list) {
  const xs = list === 'dense' ? dense.map((d) => `${d.file}:${d.line}  ${d.size} badge`) : (hits[list] ?? []).map((b) => `${b.file}:${b.line}  ${b.strings.join(' / ').replace(/\s+/g, ' ').slice(0, 100)}`);
  for (const x of xs) console.log(x);
  process.exit(0);
}
if (opt('--json')) {
  console.log(JSON.stringify({ total: badges.length, rules: Object.fromEntries(Object.entries(hits).map(([k, v]) => [k, v.map((b) => `${b.file}:${b.line}`)])), dense }, null, 2));
  process.exit(0);
}

const fresh = [];
for (const [k, n] of Object.entries(current)) {
  const extra = n - (baseline.entries[k] ?? 0);
  if (extra > 0) fresh.push([k, extra]);
}
const stale = Object.entries(baseline.entries).reduce((a, [k, n]) => a + Math.max(0, n - (current[k] ?? 0)), 0);

const kinds = {};
for (const b of badges) kinds[b.kind] = (kinds[b.kind] ?? 0) + 1;
console.log('badge:check — luật badge DESIGN_RULES §4.11 (plan 23)');
console.log(`badge: ${badges.length} chỗ (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')})`);
console.log('luật         loại      số   mô tả');
for (const [name, r] of Object.entries(RULES))
  console.log(`${name.padEnd(12)} ${(r.hard ? 'chặn' : 'cảnh báo').padEnd(9)}${String(hits[name].length).padStart(4)}   ${r.desc}`);
console.log(`${'dense'.padEnd(12)} ${'cảnh báo'.padEnd(9)}${String(dense.length).padStart(4)}   cụm ≥ 3 badge trong 8 dòng`);
console.log(`baseline: ${Object.values(baseline.entries).reduce((a, b) => a + b, 0)} chỗ đang chờ sửa theo đợt BDG.`);
if (stale) console.log(`ℹ ${stale} chỗ trong baseline đã được sửa. Chạy "npm run badge:check -- --prune" để thu nhỏ baseline.`);
if (fresh.length) {
  console.error(`\n❌ ${fresh.length} badge mới vi phạm luật cứng:`);
  for (const [k, n] of fresh) console.error(`  ${k}${n > 1 ? `  (×${n})` : ''}`);
  console.error('Sửa theo DESIGN_RULES §4.11. Nếu là báo nhầm, thêm vào scripts/badge-allowlist.json kèm lý do.');
  process.exit(1);
}
console.log('✅ Không có badge mới vi phạm luật cứng.');
