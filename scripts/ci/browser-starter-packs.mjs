// Starter JSON is read from disk or from shipped static assets, not via imports.
// Narrow only an edit to an existing pack whose keys still have known owners.
import ts from 'typescript';

const READERS = ['lib/i18n/starterPacks.ts', 'lib/i18n/review/privateReview.ts', 'components/dashboard/siteLanguagesDemo.ts'];
const OWNERS = new Map([
  ['dps', ['components/dps/strings.ts', 'DPS_TEXT']],
  ['dps-model', ['lib/dps/strings.ts', 'DPS_MODEL_TEXT']],
  ['trends', ['components/trends/strings.ts', 'TRENDS_TEXT']],
  ['schedule', ['components/schedule/strings.ts', 'SCHEDULE_TEXT']],
]);

function pack(file, read) {
  const source = read(file);
  let values;
  try { values = JSON.parse(source); } catch { throw new Error(`Malformed starter pack: ${file}`); }
  // In a flat string-to-string object every key and value is one JSON string.
  // Compare the token count before JSON.parse silently collapses duplicate keys.
  if (!values || typeof values !== 'object' || Array.isArray(values)
    || !Object.values(values).every(value => typeof value === 'string')
    || source.match(/"(?:[^"\\]|\\.)*"/g)?.length !== Object.keys(values).length * 2) {
    throw new Error(`Invalid or ambiguous starter pack: ${file}`);
  }
  return values;
}

// Inspect declarations without executing any code from the PR or its baseline.
function catalogue(read) {
  const files = new Map(), messages = new Map();
  function declaration(file, name) {
    if (!files.has(file)) {
      const source = read(file);
      if (!source) throw new Error(`Missing catalogue source: ${file}`);
      const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
      if (ast.parseDiagnostics.length) throw new Error(`Malformed catalogue source: ${file}`);
      files.set(file, ast.statements);
    }
    const bindings = files.get(file).filter(ts.isVariableStatement).flatMap(node => [...node.declarationList.declarations])
      .filter(node => ts.isIdentifier(node.name) && node.name.text === name);
    if (bindings.length !== 1 || !bindings[0].initializer) throw new Error(`Unknown catalogue declaration: ${file} (${name})`);
    return bindings[0].initializer;
  }
  const languages = declaration('lib/i18n/languages.ts', 'STARTER_LANGUAGES');
  if (!ts.isArrayLiteralExpression(languages) || !languages.elements.every(ts.isStringLiteral)) throw new Error('Unknown starter language registry');
  function keys(namespace, file, name) {
    const value = declaration(file, name);
    if (!ts.isCallExpression(value) || !ts.isIdentifier(value.expression) || value.expression.text !== 'defineText'
      || value.arguments.length !== 3 || !ts.isStringLiteral(value.arguments[0]) || value.arguments[0].text !== namespace) {
      throw new Error(`Unexpected catalogue definition: ${file}`);
    }
    const found = new Set();
    function collect(object, spread = false) {
      if (ts.isAsExpression(object)) object = object.expression;
      if (!ts.isObjectLiteralExpression(object)) throw new Error(`Dynamic catalogue keys: ${file}`);
      for (const property of object.properties) {
        if (ts.isPropertyAssignment(property) && (ts.isStringLiteral(property.name) || ts.isIdentifier(property.name))) {
          const key = property.name.text;
          if (found.has(key)) throw new Error(`Duplicate catalogue key: ${namespace}:${key}`);
          found.add(key);
        } else if (!spread && ts.isSpreadAssignment(property) && ts.isIdentifier(property.expression)) {
          // Model notes include plain message maps imported from sibling files.
          const id = property.expression.text;
          const modules = files.get(file).filter(ts.isImportDeclaration).filter(node => {
            const bindings = node.importClause?.namedBindings;
            return bindings && ts.isNamedImports(bindings) && bindings.elements.some(item => !item.propertyName && item.name.text === id);
          });
          const path = modules[0]?.moduleSpecifier.text;
          if (modules.length !== 1 || !/^\.\/[\w-]+$/.test(path)) throw new Error(`Unknown catalogue spread: ${id}`);
          collect(declaration(file.replace(/[^/]+$/, path.slice(2) + '.ts'), id), true);
        } else throw new Error(`Unknown catalogue key syntax: ${file}`);
      }
    }
    collect(value.arguments[2]);
    return found;
  }
  return {
    languages: new Set(languages.elements.map(item => item.text)),
    has(namespace, key, file, name) {
      if (!messages.has(namespace)) messages.set(namespace, keys(namespace, file, name));
      return messages.get(namespace).has(key);
    },
  };
}

export function starterPackOwners(changes, { dependencies, read, readAtBaseline }) {
  if (!read || !readAtBaseline) throw new Error('Cannot compare starter packs with baseline');
  const { starterReaders, consumers } = dependencies;
  if (starterReaders?.size !== READERS.length || READERS.some(file => !starterReaders.has(file)
    || !read(file) || read(file) !== readAtBaseline(file))) throw new Error('Changed or unknown starter pack reader');
  const before = catalogue(readAtBaseline), after = catalogue(read), owners = new Set();
  for (const { path, status } of changes) {
    const code = path.match(/^lib\/i18n\/starter\/([\w-]+)\.json$/)?.[1];
    if (status !== 'M' || !before.languages.has(code) || !after.languages.has(code) || consumers.get(path)?.size) {
      throw new Error(`Unverified starter pack or direct reader: ${path}`);
    }
    const old = pack(path, readAtBaseline), current = pack(path, read);
    let changed = false;
    for (const message of new Set([...Object.keys(old), ...Object.keys(current)])) {
      const was = Object.hasOwn(old, message), now = Object.hasOwn(current, message);
      if (was && now && old[message] === current[message]) continue;
      changed = true;
      const [namespace, key, ...tail] = message.split(':');
      const owner = OWNERS.get(namespace);
      if (!owner || !key || tail.length || !consumers.get(owner[0])?.has('lib/i18n/catalogues.ts')
        || was && !before.has(namespace, key, ...owner) || now && !after.has(namespace, key, ...owner)) {
        throw new Error(`Unknown changed starter key: ${path} (${message})`);
      }
      owners.add(owner[0]);
    }
    if (!changed) throw new Error(`No identifiable changed starter keys: ${path}`);
  }
  return owners;
}
