import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LanguageProvider } from './LanguageContext';

describe('LanguageProvider', () => {
  it('leaves the typeface to the --font-sans token instead of naming a family inline', () => {
    render(<LanguageProvider><span /></LanguageProvider>);
    expect(document.documentElement.style.fontFamily).toBe('var(--font-sans)');
  });
});
