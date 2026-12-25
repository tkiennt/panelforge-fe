#!/usr/bin/env node
// ui:check — chốt chặn chống AI-slop và lệch token theo DESIGN_RULES.md (plan 22 SLA-02).
//
//   node scripts/check-ui.mjs                 báo cáo, exit 1 nếu có vi phạm MỚI của luật cứng
//   node scripts/check-ui.mjs --list <luật>   liệt kê từng chỗ của một luật
//   node scripts/check-ui.mjs --json          in toàn bộ kết quả dạng JSON
//   node scripts/check-ui.mjs --prune         xoá khỏi baseline những chỗ đã sửa xong
//   node scripts/check-ui.mjs --write-baseline  chỉ dùng khi lập baseline lần đầu (SLA-02)
//
// Baseline khoá theo file + luật + đoạn mã (không theo số dòng) để sửa chỗ khác trong file không làm lệch.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);
const flagValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, 'scripts', file), 'utf8'));

// ---------- thu thập file ----------
const sourceFiles = [];
const cssFiles = [];
const walk = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'node_modules' && e.name !== 'dist') walk(p);
    } else if (/\.tsx?$/.test(e.name) && !/\.(test|spec|stories)\.tsx?$/.test(e.name)) {
      sourceFiles.push(p);
    } else if (/\.css$/.test(e.name)) {
      cssFiles.push(p);
    }
  }
};
walk(path.join(root, 'src'));

const localeFiles = [];
const localesDir = path.join(root, 'src', 'locales');
if (fs.existsSync(localesDir)) {
  for (const lang of fs.readdirSync(localesDir)) {
    const langDir = path.join(localesDir, lang);
    if (!fs.statSync(langDir).isDirectory()) continue;
    for (const f of fs.readdirSync(langDir).filter((x) => x.endsWith('.json')).sort()) {
      localeFiles.push(path.join(langDir, f));
    }
  }
}

// ---------- helpers ----------
const stripComments = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));

const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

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

const flattenLocale = (obj, prefix = '', out = {}) => {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flattenLocale(v, key, out);
    else if (typeof v === 'string') out[key] = v;
  }
  return out;
};

const isAiPath = (rel) => /(?:ai[-_]|Ai[A-Z]|aiStream|aiAgents|aiWorkflows)/.test(rel);

// ---------- allowlist & baseline ----------
const allow = readJson('ui-allowlist.json').entries ?? [];
for (const a of allow) {
  if (!a.reason) throw new Error(`ui-allowlist.json: thiếu reason cho ${JSON.stringify(a)}`);
}
const isAllowed = (rule, file, snippet) =>
  allow.some(
    (a) =>
      a.rule === rule &&
      (!a.file || new RegExp(a.file).test(file)) &&
      (!a.snippet || new RegExp(a.snippet).test(snippet)),
  );

const baselinePath = path.join(root, 'scripts', 'ui-baseline.json');
const baseline = fs.existsSync(baselinePath) ? readJson('ui-baseline.json') : { entries: {} };

// ---------- định nghĩa luật ----------
const RULES = {
  // Luật cứng (chặn)
  smallText: { hard: true, hint: 'chữ < 12px (DESIGN_RULES §2)' },
  offPaletteNeutral: { hard: true, hint: 'dùng token studio-* thay slate/gray/zinc/neutral-* (DESIGN_RULES §1.4)' },
  nonLucideIcon: { hard: true, hint: 'chỉ dùng Lucide icon (DESIGN_RULES §2.3)' },
  gradientText: { hard: true, hint: 'cấm bg-clip-text / chữ gradient (DESIGN_RULES §8)' },
  glowShadow: { hard: true, hint: 'cấm glow shadow-[0_0_…] (DESIGN_RULES §8)' },
  clickableDivSpan: { hard: true, hint: 'dùng <button> thay <div|span onClick> (a11y)' },
  customOverlay: { hard: true, hint: 'dùng Modal/Drawer trong src/shared/ui thay fixed inset-0 tự dựng' },
  emoji: { hard: true, hint: 'bỏ emoji trang trí trong .tsx và locale (DESIGN_RULES §8)' },
  fakeMetric: { hard: true, hint: 'cấm số liệu dạng +12% trong locale (DESIGN_RULES §8)' },
  lucian: { hard: true, hint: 'Lucian UX/UI đã gỡ (plan 35); dùng primitive src/shared/ui và token studio-*' },

  // Cảnh báo
  offPaletteAccent: { hard: false, hint: 'màu lệch bảng (indigo/pink/purple/sky/cyan/fuchsia/red)' },
  hardcodedHex: { hard: false, hint: 'hex trong className; chuyển sang token' },
  backdropBlur: { hard: false, hint: 'kính mờ chỉ giữ ở header dính và nền sau modal (Q3)' },
  sparklesOutsideAi: { hard: false, hint: 'Sparkles/Wand2 ngoài đường dẫn AI (DESIGN_RULES §8)' },
  eyebrow: { hard: false, hint: 'eyebrow chữ hoa giãn; kiểm tra Q4' },
  leftStripe: { hard: false, hint: 'sọc trái border-l-2/4; chỉ dùng báo trạng thái (Q5)' },
  vh100: { hard: false, hint: 'đổi 100vh sang dvh (Q7)' },
  animatePulseBouncePing: { hard: false, hint: 'animate-pulse/bounce/ping ngoài Skeleton/Spinner' },
  outlineNoneNoFocus: { hard: false, hint: 'outline-none cần kèm focus-visible:' },
  consoleCall: { hard: false, hint: 'bỏ console.* trong mã nguồn' },
  longTsx: { hard: false, hint: '.tsx > 600 dòng (UIQ-03 / ART-12)' },
};

// ---------- quét ----------
const LUCIAN_RES = [/styles\/modules\/lucian/g, /\bu\d{3}[a-z]?-/g, /var\(\s*--ux-/g];
const hits = Object.fromEntries(Object.keys(RULES).map((r) => [r, []]));

const addHit = (rule, file, line, rawSnippet, occMap) => {
  const snippet = rawSnippet.replace(/\s+/g, ' ').trim().slice(0, 140);
  if (isAllowed(rule, file, snippet)) return;
  const baseKey = `${file}|${rule}|${snippet}`;
  const occ = (occMap.get(baseKey) ?? 0) + 1;
  occMap.set(baseKey, occ);
  const key = occ === 1 ? baseKey : `${baseKey}#${occ}`;
  hits[rule].push({ key, file, line, snippet });
};

const occMap = new Map();

const scanRegex = (rule, file, cleanSrc, re, filterFn) => {
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(cleanSrc)) !== null) {
    if (filterFn && !filterFn(m, cleanSrc)) continue;
    addHit(rule, file, lineOf(cleanSrc, m.index), m[0], occMap);
  }
};

for (const abs of sourceFiles) {
  const rel = path.relative(root, abs).split(path.sep).join('/');
  const raw = fs.readFileSync(abs, 'utf8');
  const clean = stripComments(raw);
  const isTsx = rel.endsWith('.tsx');

  scanRegex('smallText', rel, clean, /\btext-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/g);
  scanRegex(
    'offPaletteNeutral',
    rel,
    clean,
    /\b(?:bg|text|border|ring|divide|from|via|to|fill|stroke|outline|decoration|accent|caret|shadow)-(?:slate|gray|zinc|neutral)-(?:50|100|200|300|400|500|600|700|800|900|950)\b/g,
  );
  scanRegex(
    'nonLucideIcon',
    rel,
    clean,
    /\bfrom\s+['"](?:react-icons|@heroicons\/[^'"]+|@mui\/icons[^'"]*|feather-icons|@tabler\/icons[^'"]*|phosphor-react|@radix-ui\/react-icons|heroicons)['"]/g,
  );
  scanRegex('gradientText', rel, clean, /\bbg-clip-text\b/g);
  scanRegex('glowShadow', rel, clean, /\bshadow-\[0_0_[^\]]+\]/g);
  scanRegex('consoleCall', rel, clean, /\bconsole\.(?:log|warn|error|info|debug)\s*\(/g);
  for (const re of LUCIAN_RES) scanRegex('lucian', rel, clean, re);

  if (isTsx) {
    // <div|span onClick=...>
    const tagRe = /<(div|span)\b/g;
    let tm;
    while ((tm = tagRe.exec(clean)) !== null) {
      const end = openTagEnd(clean, tm.index);
      if (end < 0) continue;
      const open = clean.slice(tm.index, end + 1);
      if (/\bonClick\s*=/.test(open)) {
        addHit('clickableDivSpan', rel, lineOf(clean, tm.index), open, occMap);
      }
    }

    if (!rel.startsWith('src/shared/ui/')) {
      scanRegex('customOverlay', rel, clean, /\b(?:fixed\s+inset-0|inset-0\s+fixed)\b/g);
    }

    scanRegex('emoji', rel, clean, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu);

    scanRegex(
      'offPaletteAccent',
      rel,
      clean,
      /\b(?:bg|text|border|ring|divide|from|via|to)-(?:indigo|pink|purple|sky|cyan|fuchsia|red)-(?:50|100|200|300|400|500|600|700|800|900|950)\b/g,
    );
    scanRegex('hardcodedHex', rel, clean, /\[#[0-9a-fA-F]{3,8}\]/g);
    scanRegex('backdropBlur', rel, clean, /\bbackdrop-blur(?:-[a-z0-9]+)?\b/g);

    if (!isAiPath(rel)) {
      scanRegex('sparklesOutsideAi', rel, clean, /\b(?:Sparkles|Wand2)\b/g);
    }

    scanRegex('eyebrow', rel, clean, /\buppercase\b[^"'\n]*\btracking-(?:wide|wider|widest|\[)/g);
    scanRegex('leftStripe', rel, clean, /\bborder-l-[24]\b/g);
    scanRegex('vh100', rel, clean, /\b100vh\b/g);

    if (!/Skeleton|Spinner/i.test(rel)) {
      scanRegex('animatePulseBouncePing', rel, clean, /\banimate-(?:pulse|bounce|ping)\b/g);
    }

    scanRegex('outlineNoneNoFocus', rel, clean, /\boutline-none\b(?![^"'\n]*focus-visible:)/g);

    const lineCount = raw.split('\n').length;
    if (lineCount > 600) {
      addHit('longTsx', rel, 1, `${lineCount} lines`, occMap);
    }
  }
}

for (const abs of cssFiles) {
  const rel = path.relative(root, abs).split(path.sep).join('/');
  const clean = stripComments(fs.readFileSync(abs, 'utf8'));
  scanRegex('vh100', rel, clean, /\b100vh\b/g);
  for (const re of LUCIAN_RES) scanRegex('lucian', rel, clean, re);
}

for (const abs of localeFiles) {
  const rel = path.relative(root, abs).split(path.sep).join('/');
  const data = JSON.parse(fs.readFileSync(abs, 'utf8'));
  for (const [k, v] of Object.entries(flattenLocale(data))) {
    if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(v)) {
      addHit('emoji', rel, 1, `${k}: ${v}`, occMap);
    }
    if (/\+\d+(?:\.\d+)?%/.test(v)) {
      addHit('fakeMetric', rel, 1, `${k}: ${v}`, occMap);
    }
  }
}

// ---------- chế độ phụ ----------
const hardHitKeys = new Set(
  Object.entries(hits)
    .filter(([r]) => RULES[r].hard)
    .flatMap(([, xs]) => xs.map((x) => x.key)),
);

if (hasFlag('--write-baseline')) {
  const entries = {};
  for (const [r, xs] of Object.entries(hits)) {
    if (!RULES[r].hard) continue;
    for (const x of xs) entries[x.key] = { file: x.file, rule: r, snippet: x.snippet };
  }
  const sorted = Object.fromEntries(Object.entries(entries).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(baselinePath, JSON.stringify({ entries: sorted }, null, 2) + '\n');
  console.log(`Đã ghi ui-baseline.json: ${Object.keys(sorted).length} vi phạm luật cứng.`);
  process.exit(0);
}

if (hasFlag('--prune')) {
  let removed = 0;
  for (const k of Object.keys(baseline.entries)) {
    if (!hardHitKeys.has(k)) {
      delete baseline.entries[k];
      removed++;
    }
  }
  fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n');
  console.log(`ui:check --prune: bỏ ${removed} vi phạm đã sửa khỏi baseline, còn ${Object.keys(baseline.entries).length}.`);
  process.exit(0);
}

const listRule = flagValue('--list');
if (listRule) {
  const xs = hits[listRule] ?? [];
  for (const x of xs) console.log(`${x.file}:${x.line}  ${x.snippet}`);
  console.log(`\nTổng (${listRule}): ${xs.length}`);
  process.exit(0);
}

// ---------- báo cáo ----------
const summary = {};
const fresh = [];
for (const [name, xs] of Object.entries(hits)) {
  const fileSet = new Set(xs.map((x) => x.file));
  summary[name] = { hard: RULES[name].hard, count: xs.length, files: fileSet.size };
  if (RULES[name].hard) {
    for (const x of xs) {
      if (!baseline.entries[x.key]) fresh.push({ rule: name, ...x });
    }
  }
}

const staleCount = Object.keys(baseline.entries).filter((k) => !hardHitKeys.has(k)).length;

if (hasFlag('--json')) {
  console.log(JSON.stringify({ summary, baselineCount: Object.keys(baseline.entries).length, staleCount, fresh }, null, 2));
  process.exit(fresh.length ? 1 : 0);
}

console.log('ui:check — chốt chặn UI & chống AI-slop (plan 22 SLA-02)');
console.log('luật                     loại     số chỗ   số file');
for (const [name, r] of Object.entries(summary).sort((a, b) => Number(b[1].hard) - Number(a[1].hard) || b[1].count - a[1].count)) {
  console.log(`${name.padEnd(24)} ${(r.hard ? 'chặn' : 'cảnh báo').padEnd(9)}${String(r.count).padStart(6)} ${String(r.files).padStart(9)}`);
}
console.log(`baseline: ${Object.keys(baseline.entries).length} vi phạm luật cứng đang chờ sửa.`);
if (staleCount) console.log(`ℹ ${staleCount} vi phạm trong baseline đã được sửa. Chạy "npm run ui:check -- --prune" để thu nhỏ baseline.`);

if (fresh.length) {
  console.error(`\n❌ ${fresh.length} vi phạm MỚI của luật cứng:`);
  for (const f of fresh) {
    console.error(`  ${f.rule}: ${f.file}:${f.line} → "${f.snippet}" (${RULES[f.rule].hint})`);
  }
  console.error('Sửa mã nguồn. Nếu là báo nhầm, thêm vào scripts/ui-allowlist.json kèm reason.');
  process.exit(1);
}
console.log('✅ Không có vi phạm mới của luật cứng.');
