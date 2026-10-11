import fs, { cp, lstat, mkdir, mkdtemp, readdir, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function assertUnlinkedTree(directory) {
  const info = await lstat(directory);
  if (info.isSymbolicLink()) throw new Error(`Refusing symbolic link: ${directory}`);
  if (!info.isDirectory()) throw new Error(`Expected a directory: ${directory}`);
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    await assertUnlinkedEntry(directory, entry);
  }
}

async function assertUnlinkedEntry(directory, entry) {
  const entryPath = path.join(directory, entry.name);
  if (entry.isSymbolicLink()) throw new Error(`Refusing symbolic link: ${entryPath}`);
  if (entry.isDirectory()) await assertUnlinkedTree(entryPath);
}

async function assertOutputDirectory(output) {
  try {
    const info = await lstat(output);
    if (info.isSymbolicLink()) throw new Error(`Refusing symbolic link: ${output}`);
    if (!info.isDirectory()) throw new Error(`Expected a directory: ${output}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function movePreviousOutput(output, previous) {
  try {
    await fs.rename(output, previous);
    return true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}

async function replaceOutput(staged, output, previous) {
  const hadPrevious = await movePreviousOutput(output, previous);
  try {
    await fs.rename(staged, output);
  } catch (error) {
    if (hadPrevious) await fs.rename(previous, output);
    throw error;
  }
}

/** Stage a complete build before replacing the generated public directory. */
export async function publishFrontend(workspaceRoot) {
  const root = await realpath(workspaceRoot);
  const frontend = path.join(root, 'frontend');
  const source = path.join(frontend, 'dist');
  const output = path.join(root, 'public');
  if ((await lstat(frontend)).isSymbolicLink()) throw new Error('Refusing symbolic link: frontend');
  await assertUnlinkedTree(source);
  if (!(await lstat(path.join(source, 'index.html'))).isFile()) {
    throw new Error('Frontend build is missing a regular index.html');
  }
  await assertOutputDirectory(output);
  const temporary = path.join(root, '.tmp');
  await mkdir(temporary, { recursive: true });
  if ((await realpath(temporary)) !== temporary)
    throw new Error('Refusing linked staging directory');
  const staging = await mkdtemp(path.join(temporary, 'publish-frontend-'));
  // On failure keep staging (including any previous output) available for recovery.
  await cp(source, path.join(staging, 'next'), { recursive: true });
  await replaceOutput(path.join(staging, 'next'), output, path.join(staging, 'previous'));
  await rm(staging, { recursive: true, force: true });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await publishFrontend(path.resolve(import.meta.dirname, '..'));
}
