#!/usr/bin/env node
// Tìm khoá ngôn ngữ không nơi nào gọi (plan 36, MIC-01).
//
//   node scripts/dead-keys.mjs                      đếm theo namespace
//   node scripts/dead-keys.mjs --list <ns|all>      liệt kê khoá không dùng
//   node scripts/dead-keys.mjs --delete <ns>        xoá khỏi vi và en (duyệt danh sách trước)
//   ... --also <thư mục>                            tính thêm nơi dùng ở thư mục khác (nhánh chưa gộp, backend); lặp lại được
//
// Nghi ngờ thì giữ: khoá còn sống nếu trùng một chuỗi bất kỳ trong mã, hoặc khớp một chuỗi ghép
// (`a.${x}.b`, prefix + 'b'). Phần ghép đứng đầu phải là chuỗi hay chuỗi ghép có thật trong mã.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const HOLE = '\u0000';
const KEYISH = /^[\w.:\u0000-]+$/;

export function collect(text, fileName, lits, pats) {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
  // Hằng chuỗi khai báo trong file được thay bằng giá trị, để `facts + x` thành `story.facts.${x}`.
  const consts = new Map();
  const scan = (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer)
      consts.set(n.name.text, consts.has(n.name.text) ? null : n.initializer);
    ts.forEachChild(n, scan);
  };
  scan(sf);
  const shape = (n, depth = 0) => {
    if (ts.isIdentifier(n) && depth >= 0 && depth < 5 && consts.get(n.text))
      return shape(consts.get(n.text), depth + 1);
    if (ts.isStringLiteralLike(n)) return n.text;
    if (ts.isParenthesizedExpression(n)) return shape(n.expression, depth);
    if (ts.isTemplateExpression(n))
      return (
        n.head.text +
        n.templateSpans.map((s) => shape(s.expression, depth) + s.literal.text).join('')
      );
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken)
      return shape(n.left, depth) + shape(n.right, depth);
    return HOLE;
  };
  const visit = (n) => {
    if (ts.isStringLiteralLike(n)) {
      const s = n.text.replace(':', '.');
      lits.add(s);
      if (/^[\w.-]+\.[\w.-]*\.$|^\w+\.$/.test(s)) pats.add(s + HOLE);
    } else if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name)) lits.add(n.name.text);
    else if (ts.isTemplateExpression(n) || ts.isBinaryExpression(n)) {
      // Cả dạng thay hằng lẫn dạng thô, vì tên hằng có thể bị tham số cùng tên che.
      for (const s of new Set([shape(n), shape(n, -1)].map((x) => x.replace(/\u0000+/g, HOLE)))) {
        if (KEYISH.test(s) && /[A-Za-z]/.test(s))
          (s.includes(HOLE) ? pats : lits).add(s.replace(':', '.'));
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

export function makeIsUsed(lits, pats, namespaces) {
  const esc = (s) => s.replace(/\./g, '\\.');
  const body = (s, hole = '[\\w.-]+') => s.split(HOLE).map(esc).join(hole);
  const anchored = [];
  const flat = [];
  const floating = [];
  const nsOnly = new Set(); // `common.${x}`: chỉ giữ khi x cũng là chuỗi có thật, nếu không thì cả namespace thành sống
  for (const p of pats) {
    if (p.startsWith(HOLE)) floating.push(new RegExp(`${body(p.slice(1))}$`));
    else if (
      p !== `errors.${HOLE}` &&
      namespaces.includes(p.slice(0, -2)) &&
      p.endsWith(`.${HOLE}`)
    )
      nsOnly.add(p.slice(0, -1));
    // Đầu chuỗi chưa tới dấu chấm (`p${n}`, thường là id hay class) chỉ khớp khoá cùng cấp.
    else
      (p.split(HOLE)[0].includes('.') ? anchored : flat).push(
        new RegExp(`^${body(p, p.split(HOLE)[0].includes('.') ? undefined : '[\\w-]+')}$`),
      );
  }
  const known = (s) =>
    lits.has(s) || lits.has(`${s}.`) || anchored.some((r) => r.test(s) || r.test(`${s}.`));
  const memo = new Map();
  const reach = (s) => {
    if (memo.has(s)) return memo.get(s);
    let ok = known(s);
    if (!ok)
      for (const r of floating) {
        const m = r.exec(s);
        if (m && m.index > 0 && reach(s.slice(0, m.index))) {
          ok = true;
          break;
        }
      }
    memo.set(s, ok);
    return ok;
  };
  const viaNs = (s) =>
    nsOnly.has(s.slice(0, s.indexOf('.') + 1)) && reach(s.slice(s.indexOf('.') + 1));
  return (ns, key) => {
    const k = key.replace(/_(one|other)$/, '');
    return [k, key].some(
      (x) => reach(x) || reach(`${ns}.${x}`) || viaNs(`${ns}.${x}`) || flat.some((r) => r.test(x)),
    );
  };
}

// Tự kiểm: mỗi cách gọi dưới đây phải giữ được khoá, và khoá lạ phải bị bắt.
{
  const l = new Set();
  const p = new Set();
  collect(
    "t('a.plain'); t(`a.st${x}`); id(`s${n}`); t(`a.${x}.end`); const pre='deep.box'; t(pre + '.leaf'); const q='solo'; t(`${q}.tip`); t(`${`m.${x}`}.z`); const fx='w.facts.'; t(fx + y); t(`n.${v}`); f('lab.el'); t(`${k}.${z}`); t(`ns.${v}`); const h = 'q'; const g = (h) => t(`one.two.${h}`); t(`grp.${v}`)",
    'x.tsx',
    l,
    p,
  );
  const used = makeIsUsed(l, p, ['n', 'ns']);
  for (const k of [
    'a.plain',
    'a.plain_one',
    'a.stOpen',
    'a.mid.end',
    'deep.box.leaf',
    'solo.tip',
    'm.k.z',
    'w.facts.v',
    'lab.el',
    'sTop',
    'one.two.any',
    'grp.v',
  ])
    assert(used('n', k), k);
  for (const k of ['lab.no', 'ns.unknown', 'a.other', 'solution.tip', 'deep.box.gone', 'nope.tip'])
    assert(!used('n', k), k);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const namespaces = fs
  .readdirSync(path.join(root, 'src/locales/vi'))
  .filter((x) => x.endsWith('.json'))
  .map((x) => x.slice(0, -5));
const args = process.argv.slice(2);
const opts = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));

const lits = new Set();
const pats = new Set();
const SKIP = new Set([
  'node_modules',
  'locales',
  'dist',
  'bin',
  'obj',
  '.git',
  '.worktrees',
  'Migrations',
]);
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP.has(e.name)) walk(p);
    } else if (/\.tsx?$/.test(e.name))
      collect(fs.readFileSync(p, 'utf8'), p, lits, /\.test\./.test(p) ? new Set() : pats);
    else if (/\.cs$/.test(e.name))
      for (const m of fs.readFileSync(p, 'utf8').matchAll(/"([\w.]+\.[\w.]+)"/g)) lits.add(m[1]);
  }
};
for (const dir of [path.join(root, 'src'), path.join(root, 'e2e'), ...opts('--also')])
  if (fs.existsSync(dir)) walk(dir);
// Nhãn chuẩn trong sổ nhãn được giữ dù chưa màn nào gọi.
const labels = JSON.parse(fs.readFileSync(path.join(root, 'scripts/copy-labels.json'), 'utf8'));
for (const group of ['actions', 'status'])
  for (const id of Object.keys(labels[group])) lits.add(`common.${group}.${id}`);
const isUsed = makeIsUsed(lits, pats, namespaces);

const file = (lang, ns) => path.join(root, 'src', 'locales', lang, `${ns}.json`);
const read = (lang, ns) => JSON.parse(fs.readFileSync(file(lang, ns), 'utf8'));
const leaves = (o, pre = '') =>
  Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' ? leaves(v, `${pre}${k}.`) : [`${pre}${k}`],
  );
const deadOf = (ns) =>
  [...new Set([...leaves(read('vi', ns)), ...leaves(read('en', ns))])].filter(
    (k) => !isUsed(ns, k),
  );

const [list] = opts('--list');
const del = opts('--delete');
if (list)
  for (const ns of list === 'all' ? namespaces : [list])
    for (const k of deadOf(ns)) console.log(`${ns}.${k}`);
else if (del.length)
  for (const ns of del) {
    const dead = new Set(deadOf(ns));
    const prune = (o, pre = '') => {
      for (const [k, v] of Object.entries(o)) {
        if (v && typeof v === 'object') {
          if (!Object.keys(v).length) continue;
          prune(v, `${pre}${k}.`);
          if (!Object.keys(v).length) delete o[k];
        } else if (dead.has(`${pre}${k}`)) delete o[k];
      }
      return o;
    };
    for (const lang of ['vi', 'en']) {
      const eol = fs.readFileSync(file(lang, ns), 'utf8').includes('\r\n') ? '\r\n' : '\n';
      const out = `${JSON.stringify(prune(read(lang, ns)), null, 2)}\n`;
      fs.writeFileSync(file(lang, ns), out.replaceAll('\n', eol));
    }
    console.log(`${ns}: xoá ${dead.size} khoá`);
  }
else {
  let total = 0;
  for (const ns of namespaces) {
    const n = deadOf(ns).length;
    total += n;
    if (n) console.log(`${ns.padEnd(16)} ${n}`);
  }
  console.log(`Khoá không nơi nào gọi: ${total}`);
}
