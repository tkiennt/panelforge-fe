#!/usr/bin/env node
// Kiểm chữ giao diện theo skill ux-microcopy (panelforge-hub/.agents/skills/ux-microcopy) và plan 21 (UXC).
//
//   node scripts/check-copy.mjs                 báo cáo + chặn chuỗi MỚI vi phạm luật cứng
//   node scripts/check-copy.mjs --list <rule>   liệt kê mọi chuỗi vi phạm một luật (lọc thêm --ns <namespace>)
//   node scripts/check-copy.mjs --labels        liệt kê chuỗi dùng nhãn lệch khỏi sổ nhãn (copy-labels.json)
//   node scripts/check-copy.mjs --prune         xoá khỏi baseline những dòng đã sửa xong
//   node scripts/check-copy.mjs --json <file>   ghi báo cáo JSON
//   node scripts/check-copy.mjs --jsx           liệt kê chữ viết cứng trong .tsx để soát tay (plan 25)
//
// Luật cứng chặn lệnh (exit 1) nếu chuỗi vi phạm không nằm trong copy-baseline.json hay copy-allowlist.json.
// Luật độ dài và kiểu chữ chỉ cảnh báo. Baseline chỉ được thu nhỏ: sửa chuỗi rồi chạy --prune.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const localesDir = path.join(root, 'src', 'locales');
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, 'scripts', file), 'utf8'));

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] ?? true) : undefined;
};

// ---------- đọc locale ----------
const flatten = (obj, prefix = '', out = {}) => {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flatten(v, key, out);
    else if (typeof v === 'string') out[key] = v;
  }
  return out;
};
const strings = []; // { lang, ns, key, value }
for (const lang of ['vi', 'en']) {
  for (const file of fs.readdirSync(path.join(localesDir, lang)).filter((f) => f.endsWith('.json')).sort()) {
    const ns = file.slice(0, -5);
    const data = JSON.parse(fs.readFileSync(path.join(localesDir, lang, file), 'utf8'));
    for (const [key, value] of Object.entries(flatten(data))) strings.push({ lang, ns, key, value });
  }
}

// ---------- phân loại key ----------
const leaf = (k) => k.split('.').pop().toLowerCase();
const isSubtitle = (k) => /subtitle$/.test(leaf(k));
const isTitle = (k) => !isSubtitle(k) && (/(title|heading|header)$/.test(leaf(k)) || /\.(titles?|headings?)\./i.test(k));
const isOverlay = (k) => /(modal|dialog|drawer|sheet|confirm)/i.test(k);
// Khớp theo từ camelCase: `saveButton`, `cancel` là nút; `headerResubmit`, `paymentTransaction` thì không.
const isButton = (k) =>
  /^(button|btn|cta|action|submit|cancel)$|(Button|Btn|Cta|CTA|Action|Submit|Cancel)$/.test(k.split('.').pop()) ||
  /\.(buttons?|actions?|ctas?)\./i.test(k);
const isColumn = (k) => /\.(columns?|cols?|th)\./i.test(k);
const isEmpty = (k) => /empty/i.test(k);
const isLanding = (ns) => ns === 'landing' || ns === 'landingReader';

// vi đếm theo âm tiết (mỗi khoảng trắng một âm tiết), nên giới hạn vi = giới hạn từ của en × 1,5.
const tokens = (s) => s.replace(/\{[^}]*\}/g, 'X').trim().split(/\s+/).filter(Boolean).length;
const visible = (s) => s.replace(/\{[^}]*\}/g, 'X').length;
const LIMITS = {
  title: { en: 4, vi: 6, chars: 30 }, // Q2: tiêu đề trang, section 2–4 từ
  overlayTitle: { en: 6, vi: 9, chars: 40 }, // Q2: tiêu đề modal, drawer tối đa 6 từ
  button: { en: 3, vi: 5, chars: 18 },
  column: { en: 2, vi: 4 },
  empty: { en: 16, vi: 24 },
  sentence: { en: 25, vi: 35 },
};
const over = (s, lang, lim) => tokens(s) > lim[lang] || (lim.chars !== undefined && visible(s) > lim.chars);

// Q1: en dùng sentence case. Danh từ riêng và thuật ngữ sản phẩm được viết hoa.
const PROPER = new Set(
  'PanelForge Series Bible Canon Studio Producer Writer Artist Letterer Editor Publisher Admin Reader AI Gate Model Sheet Concept Art SFX Lettering Ink Pencil VND CBZ PDF Google Gemini OpenAI Cloudflare R2 English Vietnamese Japanese'.split(' '),
);
const titleCase = (s) => {
  const ws = s.replace(/\{[^}]*\}/g, '').split(/\s+/).filter((w) => /^[A-Za-z]/.test(w));
  return ws.length >= 3 && ws.slice(1).filter((w) => /^[A-Z][a-z]/.test(w) && !PROPER.has(w.replace(/[^A-Za-z0-9]/g, ''))).length >= 2;
};

const RULES = {
  // luật cứng
  doubleBrace: { hard: true, test: (s) => /\{\{/.test(s), hint: 'i18n dùng {x}, không dùng {{x}}' },
  internalCode: { hard: true, test: (s) => /\b(BR|SCR|UC|BC)-\d+|\bQ\d{1,2}\b|\bTASK-\d+/.test(s), hint: 'Q3: không hiện mã nội bộ; viết lý do bằng lời' },
  filler: {
    hard: true,
    test: (s, x) =>
      x.lang === 'vi'
        ? /(Vui lòng|Xin hãy|Bạn có thể|Hãy bấm|Nhấp vào|Hệ thống sẽ|Tiến hành)/i.test(s)
        : /\b(Please|Kindly|You can|Click here|In order to|Feel free)\b/.test(s),
    hint: 'bỏ chữ đệm, đi thẳng vào việc',
  },
  successWord: { hard: true, test: (s, x) => (x.lang === 'vi' ? /thành công/i.test(s) : /successfully/i.test(s)), hint: 'toast thành công dạng "Đã …" / "… saved"' },
  vagueError: {
    hard: true,
    test: (s, x) =>
      x.lang === 'vi'
        ? /(Đã có lỗi|Có lỗi xảy ra|Lỗi không xác định|Đã xảy ra lỗi)/i.test(s)
        : /(Something went wrong|An error (has )?occurred|Unknown error)/i.test(s),
    hint: 'lỗi theo mẫu [việc hỏng]. [lý do]. [làm gì]',
  },
  creativeJargon: {
    hard: true,
    test: (s, x) => ['writer', 'artist'].includes(x.ns) && JARGON.some((j) => j.re.test(s)),
    hint: 'màn sáng tác không hiện thuật ngữ kỹ thuật (xem JARGON)',
  },
  // Plan 25 (UCA): từ kiểu AI và chữ kỹ thuật lộ ra màn hình.
  aiVocab: {
    hard: true,
    test: (s, x) => (x.lang === 'vi' ? AI_VOCAB.vi : AI_VOCAB.en).test(s),
    hint: 'từ kiểu AI; dùng từ nghề trong plan 25 §4 (vd "liền mạch" → nói việc cụ thể)',
  },
  techLeak: {
    hard: true,
    test: (s) => TECH_LEAK.test(s),
    hint: 'không hiện mã HTTP, tên enum hay tên tầng kỹ thuật; viết điều người dùng thấy và cần làm',
  },
  // cảnh báo
  exclaim: {
    test: (s, x) => /!\s*$/.test(s) && !/(sample|placeholder|dialogue|preview|example|balloon)/i.test(x.key),
    hint: 'màn làm việc không dùng dấu "!" cuối câu',
  },
  viTitleCase: {
    test: (s, x) =>
      x.lang === 'vi' &&
      !/(sample|example|placeholder|name$|defaultSeriesTitle)/i.test(x.key) &&
      /^\p{L}/u.test(s) &&
      !/[.?!:;,{}]/.test(s) &&
      s.split(/\s+/).length <= 8 &&
      s
        .split(/\s+/)
        .slice(1)
        .filter((w) => /^\(?\p{Lu}\p{Ll}+\)?$/u.test(w) && /[^\x00-\x7F]/.test(w)).length >= 2,
    hint: 'tiếng Việt viết hoa chữ đầu câu, không viết hoa từng chữ ("Lưu thay đổi", không "Lưu Thay Đổi")',
  },
  slashJoin: { test: (s) => / \/ /.test(s), hint: 'không ghép hai ý bằng " / "' },
  emptyPrefix: { test: (s, x) => x.lang === 'vi' && isTitle(x.key) && /^(Danh sách|Quản lý|Thông tin|Trang) /i.test(s), hint: 'bỏ tiền tố rỗng ở tiêu đề' },
  longTitle: {
    test: (s, x) => !isLanding(x.ns) && isTitle(x.key) && over(s, x.lang, isOverlay(x.key) ? LIMITS.overlayTitle : LIMITS.title),
    hint: 'Q2: trang/section 2–4 từ ≤ 30 ký tự; modal/drawer ≤ 6 từ ≤ 40 ký tự',
  },
  longButton: { test: (s, x) => !isLanding(x.ns) && isButton(x.key) && over(s, x.lang, LIMITS.button), hint: 'nút 1–3 từ, ≤ 18 ký tự' },
  longColumn: { test: (s, x) => isColumn(x.key) && over(s, x.lang, LIMITS.column), hint: 'tiêu đề cột 1–2 từ' },
  longEmpty: { test: (s, x) => !isLanding(x.ns) && isEmpty(x.key) && over(s, x.lang, LIMITS.empty), hint: 'trạng thái rỗng: tiêu đề + một nút' },
  longSentence: { test: (s, x) => s.split(/[.!?](?:\s|$)/).some((p) => over(p, x.lang, LIMITS.sentence)), hint: 'câu quá dài; tách hoặc bỏ bớt' },
  titleCase: { test: (s, x) => x.lang === 'en' && (isTitle(x.key) || isButton(x.key)) && titleCase(s), hint: 'Q1: en dùng sentence case' },
  oldToneMark: {
    test: (s, x) => x.lang === 'vi' && /\b(kh|x|h)(óa|òa|ỏa|õa|ọa)\b|\b(h|th)(ủy|ụy)\b/i.test(s),
    hint: 'viết dấu kiểu glossary: khoá, xoá, hoà, huỷ',
  },
  labelAlias: { test: (s) => ALIAS.has(norm(s)), hint: 'đổi sang nhãn chuẩn trong copy-labels.json' },
};

// Plan 25 §4: từ điển thay từ AI bằng từ studio. Chỉ bắt cụm rõ là sáo rỗng; "nhanh", "dễ" đứng một mình không bắt.
const AI_VOCAB = {
  vi: /(liền mạch|khai phá|nâng tầm|đột phá|toàn diện|tối ưu hoá trải nghiệm|tối ưu hóa trải nghiệm|trải nghiệm đỉnh cao|mạnh mẽ|vượt trội|tiềm năng vô tận|sức mạnh của|một cách dễ dàng|một cách nhanh chóng|cách mạng hoá|tinh tế)/i,
  en: /\b(seamless(ly)?|unlock the power|elevate|empower(ing|s)?|delve|effortless(ly)?|robust|cutting-edge|next-level|supercharge|game-?chang\w*|revolutioni[sz]e|streamline[sd]?|leverage)\b/i,
};
// Phân biệt hoa thường: "Approved" trong câu en là chữ tiếng Anh; "(Approved)" sau nhãn vi là tên enum lộ ra.
const TECH_LEAK =
  /\b(40[0-9]|50[0-9])\s+(Conflict|Forbidden|Not Found|Bad Request|Unauthorized)\b|\((InProgress|NotStarted|ChangesRequested|InReview|PendingReview|Submitted|Approved|Draft|DRAFT|APPROVED|IN_REVIEW)\)|\((Active|NeedsChange|SUBMIT|APPROVE|REJECT)\)|\b(InProgress|NotStarted|ChangesRequested|InReview|DRAFT|APPROVED|IN_REVIEW)\b|^Đã (Accept|Reject)$|Backend Engine|\b[Pp]ayload\b|\b[Ee]ndpoint\b/;

// Gộp từ lint_creative_copy.cjs: thuật ngữ kỹ thuật cấm ở màn Writer, Artist, Letterer.
const JARGON = [
  { re: /System UUID/i, use: 'Mã tác giả / Mã lưu trữ' },
  { re: /Append-only/i, use: 'Bảo toàn lịch sử' },
  { re: /ECDSA\s*P?-?256/i, use: 'Chữ ký xác thực' },
  { re: /Đang tính mã SHA-256/i, use: 'Đang kiểm tra & nén ảnh...' },
  { re: /Mã định danh hệ thống \(ID\)/i, use: 'Mã lưu trữ' },
];

// ---------- sổ nhãn ----------
const labels = readJson('copy-labels.json');
// Bỏ emoji đầu nhãn; giữ hoa thường để 'Request Changes' là alias còn 'Request changes' là nhãn chuẩn.
const norm = (s) => s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim();
const ALIAS = new Map();
for (const group of ['actions', 'status']) {
  for (const [id, l] of Object.entries(labels[group])) {
    for (const lang of ['vi', 'en']) for (const a of l.aliases?.[lang] ?? []) ALIAS.set(norm(a), `common.${group}.${id}`);
  }
}

// ---------- allowlist, baseline ----------
const allow = readJson('copy-allowlist.json').entries;
for (const a of allow) if (!a.reason) throw new Error(`copy-allowlist.json: thiếu reason cho ${JSON.stringify(a)}`);
const allowed = (rule, x) =>
  allow.some(
    (a) =>
      a.rule === rule &&
      (!a.lang || a.lang === x.lang) &&
      (!a.ns || a.ns === x.ns) &&
      (!a.key || new RegExp(a.key).test(x.key)) &&
      (!a.value || new RegExp(a.value).test(x.value)),
  );
const baselinePath = path.join(root, 'scripts', 'copy-baseline.json');
const baseline = readJson('copy-baseline.json');
const id = (x) => `${x.lang}:${x.ns}:${x.key}`;

// ---------- chạy luật trên locale ----------
const hits = {}; // rule -> [x]
for (const x of strings) {
  for (const [name, rule] of Object.entries(RULES)) {
    if (rule.test(x.value, x) && !allowed(name, x)) (hits[name] ??= []).push(x);
  }
}

// Gộp từ lint_creative_copy.cjs: quét thêm .ts/.tsx của 3 vai sáng tác.
const sourceHits = [];
const walk = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
      const text = fs.readFileSync(p, 'utf8');
      for (const j of JARGON) if (j.re.test(text)) sourceHits.push(`${path.relative(root, p)}: "${j.re.source}" → dùng "${j.use}"`);
    }
  }
};
for (const role of ['writer', 'artist', 'letterer']) walk(path.join(root, 'src', 'roles', role));

// Plan 25 (UCA): t('key', 'chữ mặc định') mà key không có trong locale thì bản en hiện chữ mặc định tiếng Việt.
// Cách tra theo src/lib/i18n.tsx: đoạn đầu là namespace đã biết thì tra ở đó, không thì ghép namespace của useTranslation.
const nsData = {};
for (const x of strings) if (x.lang === 'vi') (nsData[x.ns] ??= new Set()).add(x.key);
const hasKey = (ns, k) => nsData[ns]?.has(k) || nsData[ns]?.has(`${k}_one`) || nsData[ns]?.has(`${k}_other`);
const srcFiles = [];
const collect = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'locales') collect(p);
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) srcFiles.push(p);
  }
};
collect(path.join(root, 'src'));
const missingKeys = [];
const jsxLiterals = [];
for (const p of srcFiles) {
  const text = fs.readFileSync(p, 'utf8');
  const rel = path.relative(root, p).split(path.sep).join('/');
  const nss = [...new Set([...text.matchAll(/useTranslation\(\s*['"](\w+)['"]/g)].map((m) => m[1]))];
  for (const m of text.matchAll(/\bt\w*\(\s*'([a-zA-Z0-9_.]+)'\s*,\s*'([^']+)'/g)) {
    const [first, ...rest] = m[1].split('.');
    // File nhận t qua tham số (hook tách từ view) không tự chọn namespace: chấp nhận key có ở namespace bất kỳ.
    const scope = nss.length ? nss : Object.keys(nsData);
    const ok = scope.some((n) => hasKey(n, m[1])) || (nsData[first] && hasKey(first, rest.join('.')));
    if (!ok) missingKeys.push(`${rel}: ${m[1]} = "${m[2]}"`);
  }
  if (!rel.endsWith('.tsx') || !opt('--jsx')) continue;
  text.split('\n').forEach((line, i) => {
    const node = /^\s*([A-Za-zÀ-ỹ][^<>{}=;()'"`]*[A-Za-zÀ-ỹ.:])\s*$/.exec(line);
    const inline = />\s*([A-ZÀ-Ỹ][^<>{}]*[a-zà-ỹ][^<>{}]*)</.exec(line);
    const attr = /\b(aria-label|title|placeholder|alt)='([^'{]*[A-Za-zÀ-ỹ]{3,}[^']*)'/.exec(line);
    // Bỏ dòng là biểu thức hoặc khai báo kiểu, không phải chữ hiện ra.
    const code = /&&|\|\||\?|=>|\bPromise\b|\bvoid\b|\binstanceof\b|^\s*[\w.]+\s*:|^case\b|^[A-Z0-9 _:-]+$/;
    const textNode = node && /[À-ỹ]|[a-z] [a-z]/i.test(node[1]) && !code.test(node[1]) ? node[1] : undefined;
    const hit = attr?.[2] ?? (inline && !code.test(inline[1]) ? inline[1] : undefined) ?? textNode;
    if (hit && !/^(import|export|const|let|return|type|interface|from)\b/.test(hit.trim()) && !/^\s*(\/\/|\*|\/\*)/.test(line))
      jsxLiterals.push(`${rel}:${i + 1}: ${hit.trim().slice(0, 90)}`);
  });
}
if (opt('--jsx')) {
  console.log(`Chữ viết cứng trong JSX (cần soát tay, có báo nhầm): ${jsxLiterals.length}`);
  for (const s of jsxLiterals) console.log(`  ${s}`);
  process.exit(0);
}

// ---------- các chế độ phụ ----------
if (opt('--prune')) {
  const still = new Set(Object.entries(hits).filter(([n]) => RULES[n].hard).flatMap(([n, xs]) => xs.map((x) => `${id(x)}|${n}`)));
  let removed = 0;
  for (const [k, rules] of Object.entries(baseline.entries)) {
    const keep = rules.filter((r) => still.has(`${k}|${r}`));
    removed += rules.length - keep.length;
    if (keep.length) baseline.entries[k] = keep;
    else delete baseline.entries[k];
  }
  fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n');
  console.log(`copy:check --prune: bỏ ${removed} vi phạm đã sửa khỏi baseline, còn ${Object.keys(baseline.entries).length} chuỗi.`);
  process.exit(0);
}
if (opt('--write-baseline')) {
  // Chỉ dùng khi lập baseline lần đầu (UXC-01). Không dùng để nuốt vi phạm mới.
  const entries = {};
  for (const [n, xs] of Object.entries(hits)) if (RULES[n].hard) for (const x of xs) (entries[id(x)] ??= []).push(n);
  baseline.entries = Object.fromEntries(Object.entries(entries).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n');
  console.log(`Đã ghi baseline: ${Object.keys(entries).length} chuỗi.`);
  process.exit(0);
}
const list = opt('--list');
if (list) {
  const ns = opt('--ns');
  for (const x of (hits[list] ?? []).filter((x) => ns === undefined || x.ns === ns)) console.log(`${id(x)} = ${x.value}`);
  process.exit(0);
}
if (opt('--labels')) {
  for (const group of ['actions', 'status']) {
    for (const [lid, l] of Object.entries(labels[group])) {
      const key = `common.${group}.${lid}`;
      const users = (hits.labelAlias ?? []).filter((x) => ALIAS.get(norm(x.value)) === key);
      const cur = strings.filter((x) => x.ns === 'common' && x.key === `${group}.${lid}`);
      const drift = cur.filter((x) => x.value !== l[x.lang]);
      if (!users.length && !drift.length && cur.length) continue;
      console.log(`\n${key}  →  ${l.vi} / ${l.en}`);
      if (!cur.length) console.log('  (chưa có key trong common.json)');
      for (const x of drift) console.log(`  common.json ${x.lang} hiện là "${x.value}"`);
      for (const x of users) console.log(`  ${id(x)} = ${x.value}`);
    }
  }
  process.exit(0);
}

// ---------- báo cáo ----------
const report = {};
const fresh = [];
for (const [name, xs] of Object.entries(hits)) {
  const byNs = {};
  for (const x of xs) byNs[x.ns] = (byNs[x.ns] ?? 0) + 1;
  report[name] = {
    hard: !!RULES[name].hard,
    vi: xs.filter((x) => x.lang === 'vi').length,
    en: xs.filter((x) => x.lang === 'en').length,
    byNs,
  };
  if (RULES[name].hard) for (const x of xs) if (!baseline.entries[id(x)]?.includes(name)) fresh.push([name, x]);
}
const stale = Object.entries(baseline.entries).flatMap(([k, rs]) => rs.filter((r) => !(hits[r] ?? []).some((x) => id(x) === k)).map((r) => `${k}|${r}`));

console.log('copy:check — luật ux-microcopy trên src/locales (plan 21 §1.1)');
console.log('luật            loại    vi     en   namespace nhiều nhất');
for (const [name, r] of Object.entries(report).sort((a, b) => b[1].hard - a[1].hard || b[1].vi + b[1].en - (a[1].vi + a[1].en))) {
  const top = Object.entries(r.byNs).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, c]) => `${n} ${c}`).join(', ');
  console.log(`${name.padEnd(15)} ${(r.hard ? 'chặn' : 'cảnh báo').padEnd(8)}${String(r.vi).padStart(4)} ${String(r.en).padStart(6)}   ${top}`);
}
console.log(`baseline: ${Object.keys(baseline.entries).length} chuỗi đang chờ sửa theo đợt UXC.`);
if (stale.length) console.log(`ℹ ${stale.length} vi phạm trong baseline đã được sửa. Chạy "npm run copy:check -- --prune" để thu nhỏ baseline.`);

if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify({ report, fresh: fresh.map(([n, x]) => ({ rule: n, ...x })) }, null, 2));

const errors = [...fresh.map(([n, x]) => `${n}: ${id(x)} = "${x.value}"\n    → ${RULES[n].hint}`), ...sourceHits.map((s) => `creativeJargon: ${s}`), ...missingKeys.map((s) => `missingKey: ${s}
    → thêm key vào cả vi và en; chữ mặc định chỉ hiện bằng tiếng Việt`)];
if (errors.length) {
  console.error(`\n❌ ${errors.length} chuỗi mới vi phạm luật cứng (skill ux-microcopy):`);
  for (const e of errors) console.error(`  ${e}`);
  console.error('Sửa chuỗi. Nếu là báo nhầm, thêm vào scripts/copy-allowlist.json kèm lý do.');
  process.exit(1);
}
console.log('✅ Không có chuỗi mới vi phạm luật cứng.');
