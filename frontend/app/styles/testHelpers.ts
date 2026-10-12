import { readFileSync } from 'node:fs';
import path from 'node:path';

export const readApplicationStyles = (directory: string): string =>
  ['index.css', 'components.css']
    .map((filename) => readFileSync(path.join(directory, filename), 'utf8'))
    .join('\n');
