/* Scratch probe */
import { writeFileSync } from 'node:fs';
import { render } from '@testing-library/react';
import { describe, it } from 'vitest';
import { Textarea } from './textarea';

describe('probe', () => {
  it('renders', () => {
    const r = render(<Textarea rows={6} placeholder="p" className="bg-muted/20" inputClassName="resize-y" />);
    writeFileSync('probe-out.txt', r.container.innerHTML, 'utf8');
  });
});
