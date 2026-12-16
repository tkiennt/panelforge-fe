#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => fs.readFileSync(path.resolve(root, file), 'utf8');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const blocks = (css) => [...stripComments(css).matchAll(/([^{};]+)\{([^{}]*)\}/g)];
const vars = (body) => [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)]
  .map(([, name, value]) => [name, value.trim()]);
const themeVars = (css) => [...stripComments(css).matchAll(/@theme\b[^{}]*\{([^{}]*)/g)]
  .flatMap(([, body]) => vars(body));
const rootVars = (css, selector) => blocks(css)
  .filter(([, selectors]) => selectors.split(',').some((part) => part.trim() === selector))
  .flatMap(([, , body]) => vars(body));

const index = read('src/styles/index.css');
const v2 = read('src/styles/themes/v2.css');
const patches = read('src/styles/tokens/studio-tokens.css');
const darkRoot = ":root[data-theme='dark']";
const theme = new Map([...themeVars(read('node_modules/tailwindcss/theme.css')), ...themeVars(index)]);
const light = new Map([...theme, ...rootVars(v2, ':root')]);
const dark = new Map([...light, ...rootVars(v2, darkRoot), ...rootVars(patches, darkRoot)]);
const patchValues = new Map();
for (const [, selector, body] of blocks(patches)) {
  const match = selector.trim().match(/^:root\[data-theme='dark'\]\s+\.([\w\\/-]+):not\(\.pf-paper-light, \.pf-paper-light \*\)$/);
  if (!match) continue;
  const declaration = body.trim().match(/^(?:color|background-color|border-color):\s*([^;]+);$/);
  if (!declaration) throw new Error('Unsupported palette patch: ' + selector);
  patchValues.set(match[1].replace(/\\/g, ''), declaration[1]);
}

function resolve(input, env) {
  for (let depth = 0; input?.includes('var(') && depth < 32; depth++) {
    input = input.replace(/var\((--[\w-]+)(?:,\s*([^()]+))?\)/g,
      (whole, key, fallback) => env.get(key) ?? fallback ?? whole);
  }
  return input;
}

const percent = (value) => parseFloat(value) / (value.endsWith('%') ? 100 : 1);
const linear = (value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const srgb = (value) => value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
const byte = (value) => Math.round(Math.max(0, Math.min(1, value)) * 255);
const polar = ([l, a, b]) => [l, Math.hypot(a, b), Math.atan2(b, a) * 180 / Math.PI];
const cartesian = ([l, c, h]) => [l, c * Math.cos(h * Math.PI / 180), c * Math.sin(h * Math.PI / 180)];

function toOklab([r, g, b]) {
  const [x, y, z] = [r, g, b].map(linear);
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z);
  const m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z);
  const s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

function fromOklab([lightness, a, b]) {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ].map(srgb);
}

function color(value) {
  if (!value) return;
  if (value === 'transparent') return { rgb: [0, 0, 0], alpha: 0 };
  if (/^#[a-f\d]{3,8}$/i.test(value)) {
    let hex = value.slice(1);
    if (hex.length <= 4) hex = [...hex].map((digit) => digit.repeat(2)).join('');
    if (![6, 8].includes(hex.length)) return;
    const [r, g, b, alpha = 1] = hex.match(/../g).map((pair) => parseInt(pair, 16) / 255);
    return { rgb: [r, g, b], alpha };
  }

  const simple = value.match(/^(rgba?|oklch)\(([^()]+)\)$/);
  if (simple) {
    const [, space, components] = simple;
    const [first, second, third, opacity = '1'] = components.trim().split(/[\s,/]+/);
    const alpha = percent(opacity);
    if (space === 'oklch') {
      const lch = [percent(first), parseFloat(second), parseFloat(third)];
      return { rgb: fromOklab(cartesian(lch)), lch, alpha };
    }
    const rgb = [first, second, third].map((part) => parseFloat(part) / (part.endsWith('%') ? 100 : 255));
    return { rgb, alpha };
  }

  const mix = value.match(/^color-mix\(\s*in (oklab|oklch),\s*([\s\S]+?)\s+([\d.]+)%,\s*([\s\S]+)\)$/);
  if (!mix) return;
  const [, space, first, percentage, second] = mix;
  const a = color(first);
  const b = color(second);
  if (!a || !b) return;
  const weight = Number(percentage) / 100;
  const alpha = a.alpha * weight + b.alpha * (1 - weight);
  if (b.alpha === 0) return { ...a, alpha };
  if (a.alpha === 0) return { ...b, alpha };
  if (space !== 'oklch') return;

  const [l1, c1, h1] = a.lch ?? polar(toOklab(a.rgb));
  const [l2, c2, h2] = b.lch ?? polar(toOklab(b.rgb));
  const t = b.alpha * (1 - weight) / alpha;
  const hueDelta = ((h2 - h1 + 540) % 360) - 180;
  const lch = [l1 + (l2 - l1) * t, c1 + (c2 - c1) * t,
    c1 < 0.000004 ? h2 : c2 < 0.000004 ? h1 : h1 + hueDelta * t];
  return { rgb: fromOklab(cartesian(lch)), lch, alpha };
}

const normalize = (value, env, opacity = 1) => {
  const parsed = color(resolve(value, env));
  const channels = parsed && [...parsed.rgb, parsed.alpha * opacity];
  return channels?.every(Number.isFinite) ? channels.map(byte).join(',') : undefined;
};

const palette = /^(?:[a-z]+-(?:50|[1-9]00|950)|black|white)$/;
const prefixes = 'bg text border ring divide from via to fill stroke outline decoration accent caret shadow'.split(' ');
const utility = new RegExp('^(' + prefixes.join('|') + ')-([\\w-]+)(?:/(\\d+))?$');
const paletteNames = [...theme.keys()].filter((key) => key.startsWith('--color-'))
  .map((key) => key.slice(8)).filter((name) => palette.test(name));
const tokenNames = [...new Set(themeVars(index).map(([key]) => key)
  .filter((key) => key.startsWith('--color-studio-')).map((key) => key.slice(8)))];

const cache = new Map();
function matchClass(candidate, darkOnly = false, bypassPatch = false) {
  const key = JSON.stringify([candidate, darkOnly, bypassPatch]);
  if (!cache.has(key)) cache.set(key, findMatch(candidate, darkOnly, bypassPatch));
  return cache.get(key);
}

function findMatch(candidate, darkOnly, bypassPatch) {
  const match = candidate.match(utility);
  if (!match || !paletteNames.includes(match[2])) return;
  const [, prefix, raw, modifier] = match;
  const opacity = modifier === undefined ? 1 : Number(modifier) / 100;
  if (opacity < 0 || opacity > 1) return;
  const target = '--color-' + raw;
  const patch = !bypassPatch && patchValues.get(candidate);
  const rawLight = normalize(light.get(target), light, opacity);
  const rawDark = patch ? normalize(patch, dark) : normalize(dark.get(target), dark, opacity);
  if (!rawDark || (!darkOnly && !rawLight)) return;

  const token = tokenNames.find((name) => {
    const key = '--color-' + name;
    return rawDark === normalize(dark.get(key), dark, opacity) &&
      (darkOnly || rawLight === normalize(light.get(key), light, opacity));
  });
  if (token) return prefix + '-' + token + (modifier === undefined ? '' : '/' + modifier);
}

function* sourceFiles(directory, extension) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(file, extension);
    else if (entry.isFile() && extension.test(entry.name)) yield file;
  }
}

const relative = (file) => path.relative(root, file).split(path.sep).join('/');
const scoped = /\bpf-(?:admin|paper-light|band-dark)\b/;
const isAdmin = (file) => relative(file).startsWith('src/roles/admin/');

function scopeExclusions() {
  const files = new Map();
  const reasons = new Map();
  const pending = [];
  for (const file of sourceFiles(path.join(root, 'src'), /\.tsx$/)) {
    const text = fs.readFileSync(file, 'utf8');
    const reason = isAdmin(file) ? 'admin scope' : text.match(scoped)?.[0];
    const name = path.basename(file, '.tsx');
    if (reason) {
      pending.push([file, text, reason]);
      reasons.set(relative(file), reason);
    }
    if (!/^[A-Z][\w]*$/.test(name)) continue;
    const definitions = files.get(name) ?? [];
    definitions.push([file, text]);
    files.set(name, definitions);
  }
  // A shared component can render in a scoped subtree even without its own scope marker.
  for (const [, text, reason] of pending) {
    for (const [, name] of text.matchAll(/<([A-Z][\w]*)\b/g)) {
      for (const [file, body] of files.get(name) ?? []) {
        if (reasons.has(relative(file))) continue;
        reasons.set(relative(file), 'rendered by a component in ' + reason);
        pending.push([file, body, reason]);
      }
    }
  }
  return reasons;
}
const cssReferences = new Set();
for (const file of sourceFiles(path.join(root, 'src'), /\.css$/)) {
  for (const [, selector] of blocks(fs.readFileSync(file, 'utf8'))) {
    if (relative(file) === 'src/styles/tokens/studio-tokens.css' &&
        /^:root\[data-theme='dark'\]\s+\.[\w\\/-]+:not\(\.pf-paper-light, \.pf-paper-light \*\)$/.test(selector.trim())) continue;
    for (const match of selector.matchAll(/\.((?:[\w-]|\\[:/!])+)/g)) {
      cssReferences.add(match[1].replace(/\\/g, ''));
    }
  }
}

function classParts(word) {
  // Split variants outside brackets. Spaces inside arbitrary values are escaped by Tailwind authors.
  const parts = word.split(/:(?![^\[]*\])/);
  const tail = parts.pop();
  const base = tail.replace(/^!|!$/g, '');
  return { parts, base, important: tail !== base };
}

function rewrite(file, checker, exclusions) {
  const text = file.getFullText();
  const scope = isAdmin(file.fileName) ? 'admin scope' :
    exclusions.get(relative(file.fileName)) ?? text.match(scoped)?.[0];
  if (scope) return { skipped: scope };
  const edits = new Map();

  function collect(node, fragments, seen) {
    if (!node || seen.has(node)) return;
    seen.add(node);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      fragments.push([node.getStart(file) + 1, node.end - 1, false, false]);
    } else if (ts.isTemplateExpression(node)) {
      fragments.push([node.head.getStart(file) + 1, node.head.end - 2, false, true]);
      let preceding = node.head.text;
      for (const span of node.templateSpans) {
        const tail = span.literal.kind === ts.SyntaxKind.TemplateTail;
        const separatedBefore = /\s$/.test(preceding) || (span === node.templateSpans[0] && !preceding);
        const separatedAfter = /^\s/.test(span.literal.text) || (tail && !span.literal.text);
        if (separatedBefore && separatedAfter) collect(span.expression, fragments, seen);
        fragments.push([span.literal.getStart(file) + 1, span.literal.end - (tail ? 1 : 2), true, !tail]);
        preceding = span.literal.text;
      }
    } else if (ts.isConditionalExpression(node)) {
      collect(node.whenTrue, fragments, seen);
      collect(node.whenFalse, fragments, seen);
    } else if (ts.isBinaryExpression(node)) {
      if ([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)) {
        collect(node.left, fragments, seen);
      }
      if ([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken]
        .includes(node.operatorToken.kind)) collect(node.right, fragments, seen);
    } else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
               ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)) {
      collect(node.expression, fragments, seen);
    } else if (ts.isArrayLiteralExpression(node)) {
      node.elements.forEach((element) => collect(element, fragments, seen));
    } else if (ts.isCallExpression(node) && isHelper(node)) {
      node.arguments.forEach((argument, index) => {
        if (helperName(node) === 'cva' && index === 1) {
          collectVariants(argument, fragments, seen);
        } else if (ts.isObjectLiteralExpression(argument)) {
          for (const property of argument.properties) {
            if (property.name && ts.isStringLiteral(property.name)) collect(property.name, fragments, seen);
          }
        } else {
          collect(argument, fragments, seen);
        }
      });
    } else if (ts.isIdentifier(node) || ts.isElementAccessExpression(node) || ts.isPropertyAccessExpression(node)) {
      const receiver = ts.isIdentifier(node) ? node : node.expression;
      if (!ts.isIdentifier(receiver)) return;
      const declaration = checker.getSymbolAtLocation(receiver)?.valueDeclaration;
      if (!declaration || declaration.getSourceFile() !== file || !ts.isVariableDeclaration(declaration) ||
          !(declaration.parent.flags & ts.NodeFlags.Const) ||
          declaration.parent.parent.modifiers?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword)) return;
      let initializer = declaration.initializer;
      while (initializer && (ts.isAsExpression(initializer) || ts.isSatisfiesExpression(initializer))) {
        initializer = initializer.expression;
      }
      if (initializer && ts.isObjectLiteralExpression(initializer) && !ts.isIdentifier(node)) {
        for (const property of initializer.properties) {
          if (ts.isPropertyAssignment(property)) collect(property.initializer, fragments, seen);
        }
      } else {
        collect(initializer, fragments, seen);
      }
    }
  }

  const helperName = (call) => ts.isIdentifier(call.expression) ? call.expression.text : '';
  const isHelper = (call) => ['cn', 'clsx', 'cva', 'twMerge'].includes(helperName(call));

  function collectVariants(config, fragments, seen) {
    if (!ts.isObjectLiteralExpression(config)) return;
    for (const entry of config.properties) {
      if (!ts.isPropertyAssignment(entry)) continue;
      if (entry.name.getText(file).replace(/['"]/g, '') === 'variants' &&
          ts.isObjectLiteralExpression(entry.initializer)) {
        for (const variant of entry.initializer.properties) {
          if (!ts.isPropertyAssignment(variant) || !ts.isObjectLiteralExpression(variant.initializer)) continue;
          for (const option of variant.initializer.properties) {
            if (ts.isPropertyAssignment(option)) collect(option.initializer, fragments, seen);
          }
        }
      }
      if (entry.name.getText(file).replace(/['"]/g, '') === 'compoundVariants' &&
          ts.isArrayLiteralExpression(entry.initializer)) {
        for (const option of entry.initializer.elements) {
          if (!ts.isObjectLiteralExpression(option)) continue;
          for (const prop of option.properties) {
            if (ts.isPropertyAssignment(prop) && /^['"]?class(?:Name)?['"]?$/.test(prop.name.getText(file))) {
              collect(prop.initializer, fragments, seen);
            }
          }
        }
      }
    }
  }

  function process(node) {
    const fragments = [];
    collect(node, fragments, new Set());
    const words = fragments.flatMap(([start, end, partialStart, partialEnd]) =>
      [...text.slice(start, end).matchAll(/\S+/g)]
        .filter((match) => !(partialStart && match.index === 0) &&
          !(partialEnd && start + match.index + match[0].length === end))
        .map((match) => ({ word: match[0], start: start + match.index, ...classParts(match[0]) })));
    for (const item of words) {
      const { word, start, parts, base, important } = item;
      const target = matchClass(base, parts.includes('dark'), important || parts.length > 0);
      if (!target) continue;
      const offset = word.lastIndexOf(base);
      const replacement = word.slice(0, offset) + target + word.slice(offset + base.length);
      if (cssReferences.has(word) || cssReferences.has(replacement)) continue;
      const prefix = base.split('-')[0];
      // Equal colors can still change the winner if another utility sets the same property.
      const conflict = words.some((other) => other.word !== word &&
        (other.base.startsWith(prefix + '-') || other.base.startsWith('[')) &&
        (other.parts.join(':') === parts.join(':') || patchValues.has(base) || patchValues.has(other.base)) &&
        // Text size and alignment utilities do not set color.
        !(prefix === 'text' && /^text-(?:xs|sm|base|lg|xl|\d+xl|left|center|right|justify|start|end|wrap|nowrap|balance|pretty)(?:\/[\w.-]+)?$/.test(other.base)) &&
        !(prefix === 'bg' && /^bg-(?:cover|contain|center|no-repeat|repeat|fixed|local|scroll|clip-|origin-|size-|position-|linear-|gradient-|radial|conic)/.test(other.base)) &&
        !(prefix === 'border' && /^border(?:-[trblxyse])?-(?:\d+|solid|dashed|dotted|double|hidden|none)$/.test(other.base)));
      if (conflict) {
        edits.set(start, null);
        continue;
      }
      if (!edits.has(start)) {
        edits.set(start, { start: start + offset, end: start + offset + base.length, target });
      }
    }
  }

  function visit(node) {
    if (ts.isJsxAttribute(node) && node.name.getText(file) === 'className') {
      const initializer = node.initializer;
      process(initializer && ts.isJsxExpression(initializer) ? initializer.expression : initializer);
    } else if (ts.isCallExpression(node) && isHelper(node)) {
      process(node);
    } else if (ts.isPropertyAssignment(node) && /^['"]?className['"]?$/.test(node.name.getText(file))) {
      process(node.initializer);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  const replacements = [...edits.values()].filter(Boolean).sort((a, b) => b.start - a.start);
  let updated = text;
  for (const { start, end, target } of replacements) {
    updated = updated.slice(0, start) + target + updated.slice(end);
  }
  return { updated, count: replacements.length };
}

function regenerateMap(input, output) {
  const bytes = fs.readFileSync(input);
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf16le' : 'utf8';
  const original = bytes.toString(encoding).replace(/^\uFEFF/, '');
  const start = original.indexOf('| Class thô |');
  if (start < 0) throw new Error('Cannot find token table in ' + input);
  const heading = original.slice(0, start);
  const table = original.slice(start).match(/^(?:\|[^\n]*(?:\n|$))+/)?.[0];
  if (!table) throw new Error('Cannot read token table in ' + input);
  const tail = original.slice(start + table.length);
  const newline = heading.includes('\r\n') ? '\r\n' : '\n';
  let occurrences = 0;
  let matches = 0;
  let rows = 0;
  // The corrupted frequency rows contain embedded NULs and carriage returns.
  const lines = table.replace(/\0/g, '').replace(/\r/g, '').split('\n');
  const updated = lines.map((line, index) => {
    if (index < 2 || !line.startsWith('| ')) return line;
    const cells = line.split('|');
    if (cells[1]?.trim() === '``' && cells[2]?.trim() === 'undefined') return null;
    if (cells.length !== 9 || !/^\s*\d+\s*$/.test(cells[2])) {
      throw new Error('Cannot parse token table row: ' + line);
    }
    const raw = cells[1].trim().slice(1, -1);
    const target = matchClass(raw);
    rows++;
    occurrences += Number(cells[2]);
    if (target) matches++;
    cells[5] = target ? ' ' + String.fromCharCode(96) + target + String.fromCharCode(96) + ' ' : ' ';
    return cells.join('|');
  }).filter((line) => line !== null);
  const summary = heading.replace(/(\*\*Tổng hợp:\*\* )\d+( class thô duy nhất, )(?:NaN|\d+)( lần xuất hiện, )\d+/,
    (_, label, classes, count) => label + rows + classes + occurrences + count + matches);
  fs.writeFileSync(output, summary + updated.join(newline) + tail, 'utf8');
  console.log('Map: ' + matches + '/' + rows + ' rows match (' + occurrences + ' occurrences)');
}

const [mode, directory, output] = process.argv.slice(2);
if (![undefined, '--write', '--dry-run', '--update-map'].includes(mode)) {
  throw new Error('Usage: codemod-token-classes.mjs [--write <dir> | --dry-run [dir] | --update-map <markdown> [output]]');
}
const mapping = prefixes.flatMap((prefix) => paletteNames.map((name) => prefix + '-' + name))
  .flatMap((raw) => {
    const token = matchClass(raw);
    return token ? [[raw, token]] : [];
  });

console.log('Exact matches (light and dark): ' + mapping.length);
for (const [raw, token] of mapping) console.log(raw + ' -> ' + token);
const darkMatches = prefixes.flatMap((prefix) => paletteNames.flatMap((name) => {
  const raw = prefix + '-' + name;
  const token = matchClass(raw, true, true);
  return token ? [['dark:' + raw, 'dark:' + token]] : [];
}));
console.log('Dark variant matches: ' + darkMatches.length);
for (const [raw, token] of darkMatches) console.log(raw + ' -> ' + token);

if (mode === '--update-map') {
  if (!directory) throw new Error('--update-map requires the token map path');
  regenerateMap(directory, output ?? directory);
} else if (mode) {
  if (mode === '--write' && !directory) throw new Error('--write requires a directory');
  const requested = fs.realpathSync(path.resolve(directory ?? path.join(root, 'src')));
  const sourceRoot = fs.realpathSync(path.join(root, 'src'));
  const subpath = path.relative(sourceRoot, requested);
  if (path.isAbsolute(subpath) || subpath === '..' || subpath.startsWith('..' + path.sep)) {
    throw new Error('Directory must be inside src');
  }
  const files = [...sourceFiles(requested, /\.tsx?$/)].filter((file) => !/\.d\.ts$/.test(file));
  const program = ts.createProgram(files, { noResolve: true, noLib: true, types: [], jsx: ts.JsxEmit.Preserve });
  const exclusions = scopeExclusions();
  let count = 0;
  let skipped = 0;
  for (const file of files) {
    const result = rewrite(program.getSourceFile(file), program.getTypeChecker(), exclusions);
    if (result.skipped) {
      skipped++;
      console.log('Skip ' + relative(file) + ' (' + result.skipped + ')');
    } else if (result.count) {
      count += result.count;
      console.log(relative(file) + ': ' + result.count);
      if (mode === '--write') {
        const hasBom = read(file).startsWith('\uFEFF');
        const prefix = hasBom && !result.updated.startsWith('\uFEFF') ? '\uFEFF' : '';
        fs.writeFileSync(file, prefix + result.updated, 'utf8');
      }
    }
  }
  console.log(relative(requested) + ': ' + count + ' replacements, ' + skipped + ' skipped files');
}
