import { readApplicationStyles } from './testHelpers';
import path from 'node:path';
import postcss, { type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

const stylesheetPath = path.join(__dirname, 'index.css');
const stylesheet = postcss.parse(readApplicationStyles(path.dirname(stylesheetPath)));

const rules = (): Rule[] => {
  const result: Rule[] = [];
  stylesheet.walkRules((rule) => {
    result.push(rule);
  });
  return result;
};

describe('HeroUI control style isolation', () => {
  it('does not repaint every nested native form control from app-content-shell', () => {
    const forbiddenProperties = new Set([
      'background',
      'border-color',
      'border-radius',
      'min-height',
    ]);
    const broadFormRules = rules().filter((rule) => {
      const selector = rule.selector;
      if (!selector.includes('.app-content-shell')) return false;
      if (!/(?:\binput\b|\bselect\b|\btextarea\b|\[role=['"]combobox['"]\])/.test(selector))
        return false;

      const properties = new Set(
        rule.nodes.filter((node) => node.type === 'decl').map((node) => node.prop),
      );
      return [...forbiddenProperties].filter((property) => properties.has(property)).length >= 3;
    });

    expect(
      broadFormRules.map((rule) => rule.selector),
      'Field chrome belongs to the shared HeroUI adapters, never a blanket descendant selector',
    ).toEqual([]);
  });

  it('keeps the native focus fallback away from HeroUI slots and marked adapters', () => {
    const focusRule = rules().find(
      (rule) => rule.selector.includes(':focus-visible') && rule.selector.includes('[role='),
    );

    expect(focusRule?.selector).toContain(':not([data-slot])');
    expect(focusRule?.selector).toContain(':not([data-ds-control])');
  });
});
