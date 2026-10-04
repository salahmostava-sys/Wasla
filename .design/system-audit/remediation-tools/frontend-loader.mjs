import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const fixtures = new URL('./frontend-fixtures.mjs', import.meta.url).href;
const aliases = { '@app/': 'frontend/app/', '@services/': 'frontend/services/', '@shared/': 'frontend/shared/', '@modules/': 'frontend/modules/', '@core/': 'shared/' };

function isFixture(specifier, parentURL) {
  return ['@services/authService', '@shared/lib/logger', '@shared/hooks/useSessionManager', '@services/serverFunction'].includes(specifier)
    || (specifier === './supabase/client' && parentURL?.endsWith('/authService.ts'));
}

function sourcePath(specifier, parentURL) {
  const alias = Object.entries(aliases).find(([prefix]) => specifier.startsWith(prefix));
  if (alias) return path.join(root, alias[1], specifier.slice(alias[0].length));
  if (specifier.startsWith('.') && /\.(ts|tsx)$/.test(parentURL ?? '')) {
    return fileURLToPath(new URL(specifier, parentURL));
  }
  return null;
}

async function existingModule(candidate) {
  for (const suffix of ['', '.ts', '.tsx', '.js', '/index.ts', '/index.tsx']) {
    const found = candidate + suffix;
    if ((await stat(found).catch(() => null))?.isFile()) return pathToFileURL(found).href;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (isFixture(specifier, context.parentURL)) {
    return { url: fixtures, shortCircuit: true };
  }
  const candidate = sourcePath(specifier, context.parentURL);
  if (candidate) {
    const url = await existingModule(candidate);
    if (url) return { url, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (/\.(ts|tsx)$/.test(url)) {
    const source = await readFile(new URL(url), 'utf8');
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
      fileName: fileURLToPath(url),
    }).outputText };
  }
  return nextLoad(url, context);
}
