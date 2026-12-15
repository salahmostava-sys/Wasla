import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const windowsTools = {
  git: ['C:/Program Files/Git/cmd/git.exe'],
  docker: [
    'C:/Program Files/Docker/Docker/resources/bin/docker.exe',
    join(homedir(), 'AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe'),
  ],
};

// Never search the working directory or inherited PATH for deployment tools.
export function systemTool(name) {
  if (!Object.hasOwn(windowsTools, name)) throw new Error('Unknown system tool');
  const locations = process.platform === 'win32'
    ? windowsTools[name]
    : ['/usr/bin', '/usr/local/bin', '/opt/homebrew/bin', '/snap/bin'].map(dir => join(dir, name));
  const executable = locations.find(file => existsSync(file));
  if (!executable) throw new Error('Missing system installation of ' + name);
  return executable;
}
