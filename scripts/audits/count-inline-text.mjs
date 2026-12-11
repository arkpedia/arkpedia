#!/usr/bin/env node
/*
 * Counts the reader-facing text still written inline in the site's components and pages:
 * text a language cannot replace until it moves onto the text layer (lib/i18n/siteText.ts).
 *
 *   node scripts/audits/count-inline-text.mjs            print the count per folder
 *   node scripts/audits/count-inline-text.mjs --write    rewrite lib/i18n/inline-text-count.json
 *   node scripts/audits/count-inline-text.mjs --list components/layout   name each string
 *
 * What is counted, per .tsx file: JSX text that holds a letter; a string given to one of
 * the attributes a reader sees or hears (TEXT_ATTRIBUTES); and a string, a template or a
 * choice between strings placed in JSX as `{...}`. It is a floor, not the whole: a label
 * built in plain code and handed to JSX as a variable is not seen here.
 *
 * Admin stays English (it is not reader-facing), so the dashboard is left out, as are
 * API routes and the catalogues themselves.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const COUNT_FILE = 'lib/i18n/inline-text-count.json';
const SOURCES = ['components', 'pages'];
const SKIPPED = [/^components\/dashboard\//, /^components\/dev\//, /^pages\/dashboard\//, /^pages\/api\//, /^pages\/admin-preview\.tsx$/,
  /^pages\/release-queue-preview\.tsx$/, /^pages\/dev\//, /(^|\/)strings\.tsx?$/];
const TEXT_ATTRIBUTES = new Set(['aria-label', 'aria-description', 'title', 'placeholder', 'alt', 'label']);
/** Any other prop counts when its string reads as prose (PROSE): a component's own text prop
 *  (`note`, `emptyText`, `description`) is as much a reader's text as a title. These props never
 *  hold one: they name a class, a target, an id or a value the code compares. */
const NEVER_TEXT_PROPS = new Set(['className', 'href', 'src', 'key', 'id', 'type', 'role', 'rel', 'target', 'name', 'value', 'as', 'kind',
  'variant', 'size', 'tone', 'mode', 'lang', 'htmlFor', 'method', 'action', 'loading', 'decoding', 'sizes', 'srcSet', 'autoComplete',
  'inputMode', 'pattern', 'd', 'viewBox', 'fill', 'stroke', 'transform', 'xmlns', 'section', 'tab', 'view', 'dir', 'align', 'placement',
  'side', 'layout', 'scope', 'format', 'sort', 'field', 'unit', 'icon', 'path', 'feature', 'area', 'storageKey', 'cacheKey', 'prefix']);
/** Prose: a capitalised word and at least one more word, as a sentence or a label is written,
 *  and nothing a path, a key or a template would hold. */
const PROSE = /^[A-Z][a-z’']+(?: [A-Za-z’'.,:;!?()…-]+)+$/;
const isProse = text => PROSE.test(text.trim()) && / [a-z]{3,}/.test(text) && !/[{}_/\\]|https?:/.test(text);
/** A variable that holds a reader's text by its name: `const label = '…'`, `emptyMessage = '…'`. */
const TEXT_NAMES = /(?:label|text|title|note|description|message|caption|heading|placeholder|hint|tooltip)$/i;
const LETTER = /\p{L}/gu;
/** The site's own name is the same in every language. */
const NAMES = new Set(['Arkpedia', 'ARKPEDIA']);

function files(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(entry => {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return files(relative);
    return entry.name.endsWith('.tsx') && !SKIPPED.some(rule => rule.test(relative)) ? [relative] : [];
  });
}

/** The strings an expression can become, where that is written out: a literal, a template,
 *  or a choice (`a ? 'x' : 'y'`, `a || 'x'`) between them. */
function literals(node) {
  if (ts.isParenthesizedExpression(node)) return literals(node.expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isTemplateExpression(node)) return [node.head.text + node.templateSpans.map(span => `{}${span.literal.text}`).join('')];
  if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
  if (ts.isBinaryExpression(node) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(node.operatorToken.kind)) {
    return [...(node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ? [] : literals(node.left)), ...literals(node.right)];
  }
  return [];
}

export function inlineText(relative) {
  const source = ts.createSourceFile(relative, fs.readFileSync(path.join(ROOT, relative), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const add = (node, text) => {
    // An entity (&lsaquo;) is a glyph, and one letter alone is a mark, not text.
    const value = text.replace(/&#?\w+;/g, '').replace(/\s+/g, ' ').trim();
    if ((value.match(LETTER)?.length ?? 0) > 1 && !NAMES.has(value)) found.push({ line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, text: value });
  };
  const visit = node => {
    // A key cap names a key: <kbd>Esc</kbd> is not a sentence to translate.
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === 'kbd') return;
    if (ts.isJsxText(node)) add(node, node.text);
    else if (ts.isJsxAttribute(node) && node.initializer && TEXT_ATTRIBUTES.has(node.name.getText())) {
      const value = node.initializer;
      for (const text of ts.isStringLiteral(value) ? [value.text] : value.expression ? literals(value.expression) : []) add(node, text);
      return;
    } else if (ts.isJsxAttribute(node) && node.initializer && !NEVER_TEXT_PROPS.has(node.name.getText())) {
      const value = node.initializer;
      for (const text of ts.isStringLiteral(value) ? [value.text] : value.expression ? literals(value.expression) : []) if (isProse(text)) add(node, text);
      return;
    } else if (ts.isVariableDeclaration(node) && node.initializer && TEXT_NAMES.test(node.name.getText())) {
      for (const text of literals(node.initializer)) if (isProse(text)) add(node, text);
    } else if (ts.isJsxExpression(node) && node.expression && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      for (const text of literals(node.expression)) add(node, text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** `components/layout/Sitenav.tsx` is counted under `components/layout`; a page under `pages`. */
const folderOf = relative => (relative.startsWith('pages/') ? 'pages' : relative.split('/').slice(0, 2).join('/'));

export function countInlineText() {
  const byFolder = {};
  for (const file of SOURCES.flatMap(files)) {
    const count = inlineText(file).length;
    if (count) byFolder[folderOf(file)] = (byFolder[folderOf(file)] ?? 0) + count;
  }
  const sorted = Object.fromEntries(Object.entries(byFolder).sort(([a], [b]) => a.localeCompare(b)));
  return { total: Object.values(sorted).reduce((sum, count) => sum + count, 0), byFolder: sorted };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const list = process.argv.indexOf('--list');
  if (list > 0) {
    const under = process.argv[list + 1] ?? '';
    for (const file of SOURCES.flatMap(files).filter(name => name.startsWith(under))) {
      for (const row of inlineText(file)) console.log(`${file}:${row.line}  ${row.text}`);
    }
  } else {
    const count = countInlineText();
    if (process.argv.includes('--write')) {
      fs.writeFileSync(path.join(ROOT, COUNT_FILE), `${JSON.stringify(count, null, 2)}\n`);
      console.log(`${COUNT_FILE}: ${count.total} inline strings in ${Object.keys(count.byFolder).length} folders`);
    } else console.log(JSON.stringify(count, null, 2));
  }
}
