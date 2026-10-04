import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const fixtures = new URL('./frontend-fixtures.mjs', import.meta.url).href;
const aliases = { '@app/': 'frontend/app/', '@services/': 'frontend/services/', '@shared/': 'frontend/shared/', '@modules/': 'frontend/modules/', '@core/': 'shared/' };

export async function resolve(specifier, context, nextResolve) {
  if (['@services/authService', '@shared/lib/logger', '@shared/hooks/useSessionManager', '@services/serverFunction'].includes(specifier)
      || (specifier === './supabase/client' && context.parentURL?.endsWith('/authService.ts'))) {
    return { url: fixtures, shortCircuit: true };
  }
  let candidate;
  for (const [alias, folder] of Object.entries(aliases)) {
    if (specifier.startsWith(alias)) candidate = path.join(root, folder, specifier.slice(alias.length));
  }
  if (!candidate && specifier.startsWith('.') && /\.(ts|tsx)$/.test(context.parentURL ?? '')) {
    candidate = fileURLToPath(new URL(specifier, context.parentURL));
  }
  if (candidate) {
    for (const suffix of ['', '.ts', '.tsx', '.js', '/index.ts', '/index.tsx']) {
      const found = candidate + suffix;
      if ((await stat(found).catch(() => null))?.isFile()) return { url: pathToFileURL(found).href, shortCircuit: true };
    }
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
