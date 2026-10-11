import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { publishFrontend } from './publish-frontend.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'wasla-publish-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'public'), { recursive: true });
  await writeFile(path.join(root, 'public', 'previous.txt'), 'previous build');
  return root;
}

test('publishes the built files and removes obsolete assets', async (t) => {
  const root = await fixture(t);
  await mkdir(path.join(root, 'frontend', 'dist', 'assets'), { recursive: true });
  await writeFile(path.join(root, 'frontend', 'dist', 'index.html'), '<html>built</html>');
  await writeFile(path.join(root, 'frontend', 'dist', 'assets', 'app.js'), 'built asset');
  await publishFrontend(root);
  assert.equal(
    await readFile(path.join(root, 'public', 'index.html'), 'utf8'),
    '<html>built</html>',
  );
  assert.equal(
    await readFile(path.join(root, 'public', 'assets', 'app.js'), 'utf8'),
    'built asset',
  );
  await assert.rejects(readFile(path.join(root, 'public', 'previous.txt')), { code: 'ENOENT' });
});

test('preserves the previous output when the build is missing', async (t) => {
  const root = await fixture(t);
  await assert.rejects(publishFrontend(root));
  assert.equal(await readFile(path.join(root, 'public', 'previous.txt'), 'utf8'), 'previous build');
});

test('restores previous output and retains staging when the replacement rename fails', async (t) => {
  const root = await fixture(t);
  await mkdir(path.join(root, 'frontend', 'dist'), { recursive: true });
  await writeFile(path.join(root, 'frontend', 'dist', 'index.html'), 'new build');
  const rename = fs.rename;
  t.mock.method(fs, 'rename', async (source, destination) => {
    if (path.basename(source) === 'next') throw new Error('Simulated replacement failure');
    return rename(source, destination);
  });

  await assert.rejects(publishFrontend(root), /Simulated replacement failure/);
  assert.equal(await readFile(path.join(root, 'public', 'previous.txt'), 'utf8'), 'previous build');
  const [retained] = await fs.readdir(path.join(root, '.tmp'));
  assert.equal(
    await readFile(path.join(root, '.tmp', retained, 'next', 'index.html'), 'utf8'),
    'new build',
  );
});

test('rejects a linked build directory before replacing the output', async (t) => {
  const root = await fixture(t);
  const external = await mkdtemp(path.join(os.tmpdir(), 'wasla-publish-external-'));
  t.after(() => rm(external, { recursive: true, force: true }));
  await writeFile(path.join(external, 'index.html'), 'external file');
  await mkdir(path.join(root, 'frontend'));
  await symlink(external, path.join(root, 'frontend', 'dist'), 'junction');
  await assert.rejects(publishFrontend(root), /symbolic link/i);
  assert.equal(await readFile(path.join(root, 'public', 'previous.txt'), 'utf8'), 'previous build');
  assert.equal(await readFile(path.join(external, 'index.html'), 'utf8'), 'external file');
});

test('rejects a linked output directory without changing its target', async (t) => {
  const root = await fixture(t);
  const external = await mkdtemp(path.join(os.tmpdir(), 'wasla-publish-external-'));
  t.after(() => rm(external, { recursive: true, force: true }));
  await writeFile(path.join(external, 'keep.txt'), 'untouched');
  await rm(path.join(root, 'public'), { recursive: true });
  await symlink(external, path.join(root, 'public'), 'junction');
  await mkdir(path.join(root, 'frontend', 'dist'), { recursive: true });
  await writeFile(path.join(root, 'frontend', 'dist', 'index.html'), 'built');
  await assert.rejects(publishFrontend(root), /symbolic link/i);
  assert.equal(await readFile(path.join(external, 'keep.txt'), 'utf8'), 'untouched');
});
