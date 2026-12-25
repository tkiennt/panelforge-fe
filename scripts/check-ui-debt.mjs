#!/usr/bin/env node
/**
 * ui:debt — Khóa baseline nợ UI theo file và loại (RDS-S3 / RDS-S4).
 *
 *   node scripts/check-ui-debt.mjs             Kiểm tra, exit 1 nếu file vượt baseline hoặc file mới có nợ
 *   node scripts/check-ui-debt.mjs --init      Lập baseline lần đầu (scripts/ui-debt-baseline.json)
 *   node scripts/check-ui-debt.mjs --update    Chỉ hạ baseline khi số nợ giảm, không bao giờ nâng
 *   node scripts/check-ui-debt.mjs --add-css   Thêm các file .css feature vào baseline với số nợ hiện tại (chỉ thêm mới)
 *   node scripts/check-ui-debt.mjs --add-primitive-color  Ghi số nợ primitiveColor lần đầu; bỏ qua nếu baseline đã có loại này
 *   node scripts/check-ui-debt.mjs --report    Thống kê tần suất class thô phục vụ bảng ánh xạ (RDS-S4)
 *   node scripts/check-ui-debt.mjs --readiness Thống kê tỷ lệ màu dùng token theo role và thư mục (RDS-S11)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = path.join(root, 'scripts', 'ui-debt-baseline.json');
const args = process.argv.slice(2);
const hasFlag = (f) => args.includes(f);

const isExcludedCss = (rel) =>
  rel.startsWith('src/styles/themes/') ||
  rel.startsWith('src/styles/tokens/') ||
  rel === 'src/styles/index.css';

const walkSource = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'node_modules' && e.name !== 'dist') walkSource(p, out);
    } else if (/\.tsx?$/.test(e.name) && !/\.(test|spec|stories)\.tsx?$/.test(e.name)) {
      out.push(p);
    } else if (e.name.endsWith('.css')) {
      const rel = path.relative(root, p).split(path.sep).join('/');
      if (!isExcludedCss(rel)) out.push(p);
    }
  }
  return out;
};

const stripComments = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));

const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

const COLOR_PREFIX =
  '(?:bg|text|border|ring|divide|from|via|to|fill|stroke|outline|decoration|accent|caret|shadow)';
const PALETTE_FAMILY =
  '(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)(?:\\/\\d+)?';
const PALETTE_RE = new RegExp(
  `\\b${COLOR_PREFIX}-(?:${PALETTE_FAMILY}|white|black)(?:\\/\\d+)?\\b`,
  'g',
);
const ARBITRARY_RE = /\b(?:bg|text|border|ring|shadow)-\[[^\]]+\]/g;
const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;
const CSS_COLOR_RE = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\([^)]+\)/gi;
const RAW_EL_RE = /<(button|input|select|textarea|table)(?=[\s/>])/g;
// Primitive tự quyết màu; `className` ở nơi dùng chỉ để bố cục (DESIGN_RULES §4.9 quy tắc 2).
// Pressable và ChoiceInput không có màu sẵn nên không tính.
const PRIMITIVE_RE =
  /<(Alert|Badge|Button|ButtonLink|Card|CardBody|CardHeader|CountChip|DataTable|Drawer|EmptyState|IconButton|Input|Modal|PageHeader|Panel|ProgressBar|SearchInput|SectionHeader|Select|Skeleton|StatusBadge|Tabs|Textarea)(?=[\s/>])/g;
const COLOR_CLASS_RE = new RegExp(
  `\\b${COLOR_PREFIX}-(?:${PALETTE_FAMILY}|white\\b|black\\b|studio-[\\w-]+|\\[(?:#|var\\(|rgb|hsl|color:)[^\\]]*\\])`,
  'g',
);
const TOKEN_RE =
  /\b(?:(?:bg|text|border|ring|divide|from|via|to|fill|stroke|outline|decoration|accent|caret|shadow)-)?studio-[\w-]+\b|var\(--studio-[\w-]+/g;

/** Vị trí ngay sau giá trị của một thuộc tính JSX (`'…'`, `"…"` hoặc `{…}`) bắt đầu tại `i`. */
const attrValueEnd = (src, i) => {
  if (src[i] !== '{') return src.indexOf(src[i], i + 1) + 1;
  let depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return i + 1;
  }
  return src.length;
};

/** Giá trị `className` của chính thẻ mở tại `start`, bỏ qua `className` của JSX lồng trong prop khác. */
const ownClassName = (src, start) => {
  let i = start;
  while (i < src.length && src[i] !== '>') {
    const attr = /^\s+([\w-]+)=/.exec(src.slice(i, i + 200));
    if (attr) {
      const from = i + attr[0].length;
      const to = attrValueEnd(src, from);
      if (attr[1] === 'className') return { from, text: src.slice(from, to) };
      i = to;
    } else if (src[i] === '{') i = attrValueEnd(src, i);
    else i++;
  }
  return null;
};

const sourceFiles = walkSource(path.join(root, 'src'));

const KINDS = ['palette', 'arbitrary', 'hex', 'rawElement', 'primitiveColor'];
const current = {};
const offendersByFile = {};
const tokenCountByFile = {};
const classFreq = new Map();

const addFreq = (cls, file) => {
  let entry = classFreq.get(cls);
  if (!entry) {
    entry = { count: 0, files: new Set(), dirs: new Map() };
    classFreq.set(cls, entry);
  }
  entry.count++;
  entry.files.add(file);
  const parts = file.split('/');
  const topDir = parts.slice(0, Math.min(3, parts.length - 1)).join('/');
  entry.dirs.set(topDir, (entry.dirs.get(topDir) ?? 0) + 1);
};

for (const abs of sourceFiles) {
  const rel = path.relative(root, abs).split(path.sep).join('/');
  const raw = fs.readFileSync(abs, 'utf8');
  const clean = stripComments(raw);
  const isSharedUi = rel.startsWith('src/shared/ui/');

  const counts = { palette: 0, arbitrary: 0, hex: 0, rawElement: 0, primitiveColor: 0 };
  const lines = { palette: [], arbitrary: [], hex: [], rawElement: [], primitiveColor: [] };

  const scan = (kind, re, collectFreq = false) => {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(clean)) !== null) {
      counts[kind]++;
      lines[kind].push({ line: lineOf(clean, m.index), text: m[0] });
      if (collectFreq) addFreq(m[0], rel);
    }
  };

  const isCss = rel.endsWith('.css');
  if (isCss) {
    CSS_COLOR_RE.lastIndex = 0;
    let m;
    while ((m = CSS_COLOR_RE.exec(clean)) !== null) {
      const before = clean.slice(Math.max(0, m.index - 80), m.index);
      if (/url\([^)]*$/i.test(before)) continue;
      counts.hex++;
      lines.hex.push({ line: lineOf(clean, m.index), text: m[0] });
    }
  } else {
    scan('palette', PALETTE_RE, true);
    scan('arbitrary', ARBITRARY_RE, true);
    scan('hex', HEX_RE, false);
    if (!isSharedUi && rel.endsWith('.tsx')) {
      scan('rawElement', RAW_EL_RE, false);
      for (const tag of clean.matchAll(PRIMITIVE_RE)) {
        const cls = ownClassName(clean, tag.index + tag[0].length);
        for (const m of cls?.text.matchAll(COLOR_CLASS_RE) ?? []) {
          counts.primitiveColor++;
          lines.primitiveColor.push({
            line: lineOf(clean, cls.from + m.index),
            text: `${tag[1]} ${m[0]}`,
          });
        }
      }
    }
  }

  TOKEN_RE.lastIndex = 0;
  let tokenHits = 0;
  while (TOKEN_RE.exec(clean) !== null) tokenHits++;
  if (tokenHits > 0) tokenCountByFile[rel] = tokenHits;

  const total = KINDS.reduce((sum, k) => sum + counts[k], 0);
  if (total > 0) {
    current[rel] = counts;
    offendersByFile[rel] = lines;
  }
}

if (hasFlag('--readiness')) {
  const folderFor = (rel) => {
    const parts = rel.split('/');
    if ((rel.startsWith('src/roles/') || rel.startsWith('src/shared/')) && parts.length >= 4) {
      return parts.slice(0, 3).join('/');
    }
    return parts.slice(0, Math.min(2, parts.length - 1)).join('/');
  };

  const groups = new Map();
  const allFiles = new Set([...Object.keys(current), ...Object.keys(tokenCountByFile)]);
  for (const rel of allFiles) {
    const folder = folderFor(rel);
    const entry = groups.get(folder) ?? { token: 0, hardcoded: 0 };
    const c = current[rel];
    entry.token += tokenCountByFile[rel] ?? 0;
    entry.hardcoded += c ? c.palette + c.arbitrary + c.hex : 0;
    groups.set(folder, entry);
  }

  const fmtPct = (tok, hard) => {
    const sum = tok + hard;
    return sum > 0 ? `${((tok / sum) * 100).toFixed(1)}%` : '-';
  };

  const rows = [...groups.entries()]
    .filter(([, v]) => v.token + v.hardcoded > 0)
    .sort(([a], [b]) => a.localeCompare(b));

  const folderWidth = Math.max(6, ...rows.map(([f]) => f.length));
  console.log(
    `${'folder'.padEnd(folderWidth)}  ${'token'.padStart(6)}  ${'hard'.padStart(6)}  ${'%token'.padStart(7)}`,
  );
  let totalToken = 0;
  let totalHard = 0;
  for (const [folder, { token, hardcoded }] of rows) {
    totalToken += token;
    totalHard += hardcoded;
    console.log(
      `${folder.padEnd(folderWidth)}  ${String(token).padStart(6)}  ${String(hardcoded).padStart(6)}  ${fmtPct(token, hardcoded).padStart(7)}`,
    );
  }
  console.log(
    `${'TOTAL'.padEnd(folderWidth)}  ${String(totalToken).padStart(6)}  ${String(totalHard).padStart(6)}  ${fmtPct(totalToken, totalHard).padStart(7)}`,
  );
  process.exit(0);
}

if (hasFlag('--report')) {
  // Đọc token v2.css để đánh dấu class trùng giá trị hex ở cả sáng và tối (nếu có)
  const v2Path = path.join(root, 'src', 'styles', 'themes', 'v2.css');
  const v2Css = fs.existsSync(v2Path) ? fs.readFileSync(v2Path, 'utf8') : '';
  const parseSection = (block) => {
    const map = new Map();
    for (const m of block.matchAll(/(--studio-[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g)) {
      const hex = m[2].toLowerCase();
      if (!map.has(hex)) map.set(hex, []);
      map.get(hex).push(m[1]);
    }
    return map;
  };
  const darkIdx = v2Css.indexOf(":root[data-theme='dark']");
  const lightTokens = parseSection(darkIdx >= 0 ? v2Css.slice(0, darkIdx) : v2Css);
  const darkTokens = parseSection(darkIdx >= 0 ? v2Css.slice(darkIdx) : '');

  const sorted = [...classFreq.entries()].sort((a, b) => b[1].count - a[1].count);
  console.log('class\tcount\tfiles\ttopDir\tv2ExactMatch');
  for (const [cls, info] of sorted) {
    const topDir = [...info.dirs.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    let match = '';
    const hexMatch = cls.match(/\[(#[0-9a-fA-F]{3,8})\]/);
    if (hexMatch) {
      const hex = hexMatch[1].toLowerCase();
      const l = lightTokens.get(hex);
      const d = darkTokens.get(hex);
      if (l && d) {
        const both = l.filter((t) => d.includes(t));
        if (both.length) match = both[0];
      }
    }
    console.log(`${cls}\t${info.count}\t${info.files.size}\t${topDir}\t${match}`);
  }
  process.exit(0);
}

const sortedObj = (obj) =>
  Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));

if (hasFlag('--init')) {
  fs.writeFileSync(baselinePath, JSON.stringify({ files: sortedObj(current) }, null, 2) + '\n');
  console.log(`Đã lập ui-debt-baseline.json: ${Object.keys(current).length} file.`);
  process.exit(0);
}

if (!fs.existsSync(baselinePath)) {
  console.error('Thiếu scripts/ui-debt-baseline.json. Chạy "npm run ui:debt -- --init" trước.');
  process.exit(1);
}

const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8')).files ?? {};

if (hasFlag('--add-primitive-color')) {
  if (Object.values(baseline).some((c) => 'primitiveColor' in c)) {
    console.error('Baseline đã có primitiveColor; chỉ được giảm bằng --update.');
    process.exit(1);
  }
  for (const [file, cur] of Object.entries(current)) {
    if (!cur.primitiveColor) continue;
    baseline[file] ??= { palette: 0, arbitrary: 0, hex: 0, rawElement: 0 };
    baseline[file].primitiveColor = cur.primitiveColor;
  }
  fs.writeFileSync(baselinePath, JSON.stringify({ files: sortedObj(baseline) }, null, 2) + '\n');
  console.log('Đã ghi primitiveColor vào baseline.');
  process.exit(0);
}

if (hasFlag('--add-css') || hasFlag('--update')) {
  const next = {};
  let lowered = 0;
  let removed = 0;
  let addedCss = 0;
  if (hasFlag('--update')) {
    for (const [file, baseCounts] of Object.entries(baseline)) {
      const cur = current[file];
      if (!cur) {
        removed++;
        continue;
      }
      const updated = {};
      for (const k of KINDS) {
        const base = baseCounts[k] ?? 0;
        if (cur[k] < base) lowered++;
        const min = Math.min(cur[k], base);
        if (min > 0 || k !== 'primitiveColor') updated[k] = min;
      }
      if (KINDS.some((k) => updated[k] > 0)) {
        next[file] = updated;
      } else {
        removed++;
      }
    }
  } else {
    Object.assign(next, baseline);
  }
  if (hasFlag('--add-css')) {
    for (const [file, cur] of Object.entries(current)) {
      if (file.endsWith('.css') && !next[file]) {
        next[file] = cur;
        addedCss++;
      }
    }
  }
  fs.writeFileSync(baselinePath, JSON.stringify({ files: sortedObj(next) }, null, 2) + '\n');
  console.log(
    `ui:debt — hạ ${lowered} mục, bỏ ${removed} file sạch nợ, thêm ${addedCss} file CSS, còn ${Object.keys(next).length} file.`,
  );
  process.exit(0);
}

const violations = [];
for (const [file, cur] of Object.entries(current)) {
  const base = baseline[file];
  if (!base) {
    violations.push({ file, reason: 'file mới có nợ UI', cur, base: null });
    continue;
  }
  const exceeded = KINDS.filter((k) => cur[k] > (base[k] ?? 0));
  if (exceeded.length) {
    violations.push({
      file,
      reason: `vượt baseline (${exceeded.join(', ')})`,
      cur,
      base,
      exceeded,
    });
  }
}

const totalOf = (k) => Object.values(current).reduce((sum, c) => sum + c[k], 0);

console.log(
  `ui:debt — ${Object.keys(current).length} file có nợ (${KINDS.map((k) => `${k}: ${totalOf(k)}`).join(', ')})`,
);

if (violations.length) {
  console.error(`\n❌ ${violations.length} file vượt baseline nợ UI:`);
  for (const v of violations) {
    console.error(`  ${v.file}: ${v.reason}`);
    const kinds = v.exceeded ?? KINDS;
    for (const k of kinds) {
      const hits = offendersByFile[v.file]?.[k] ?? [];
      if (hits.length) {
        const sample = hits
          .slice(0, 5)
          .map((h) => `L${h.line}:${h.text}`)
          .join(', ');
        console.error(`    [${k}] ${sample}${hits.length > 5 ? ` (+${hits.length - 5})` : ''}`);
      }
    }
  }
  process.exit(1);
}

console.log('✅ Không có file nào vượt baseline nợ UI.');
