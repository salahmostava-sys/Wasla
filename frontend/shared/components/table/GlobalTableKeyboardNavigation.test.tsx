import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { GlobalTableKeyboardNavigation } from './GlobalTableKeyboardNavigation';

describe('GlobalTableKeyboardNavigation', () => {
  beforeEach(() => {
    document.documentElement.dir = 'rtl';
  });

  afterEach(() => {
    document.documentElement.dir = 'ltr';
  });

  it('navigates with arrow keys in RTL mode', () => {
    render(
      <>
        <GlobalTableKeyboardNavigation />
        <table>
          <thead>
            <tr>
              <th>H1</th>
              <th>H2</th>
              <th>H3</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td data-testid="c00">A1</td>
              <td data-testid="c01">B1</td>
              <td data-testid="c02">C1</td>
            </tr>
            <tr>
              <td data-testid="c10">A2</td>
              <td data-testid="c11">B2</td>
              <td data-testid="c12">C2</td>
            </tr>
          </tbody>
        </table>
      </>
    );

    const c00 = screen.getByTestId('c00');
    const c01 = screen.getByTestId('c01');
    const c10 = screen.getByTestId('c10');
    const c11 = screen.getByTestId('c11');

    // Click cell to focus
    fireEvent.mouseDown(c00);
    c00.focus();
    expect(document.activeElement).toBe(c00);

    // ArrowDown should move to c10 (row 1, col 0)
    fireEvent.keyDown(c00, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(c10);

    // ArrowLeft in RTL should move to c11 (row 1, col 1)
    fireEvent.keyDown(c10, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(c11);

    // ArrowUp should move to c01 (row 0, col 1)
    fireEvent.keyDown(c11, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(c01);

    // ArrowRight in RTL should move to c00 (row 0, col 0)
    fireEvent.keyDown(c01, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(c00);
  });

  it('navigates down on Enter in input cells (Excel-like behavior)', () => {
    render(
      <>
        <GlobalTableKeyboardNavigation />
        <table>
          <tbody>
            <tr>
              <td>
                <input data-testid="inp0" defaultValue="10" />
              </td>
            </tr>
            <tr>
              <td>
                <input data-testid="inp1" defaultValue="20" />
              </td>
            </tr>
          </tbody>
        </table>
      </>
    );

    const inp0 = screen.getByTestId('inp0');
    const inp1 = screen.getByTestId('inp1');

    inp0.focus();
    expect(document.activeElement).toBe(inp0);

    // In input, ArrowDown or Enter moves to the next row's input
    fireEvent.keyDown(inp0, { key: 'Enter' });
    expect(document.activeElement).toBe(inp1);

    // ArrowUp moves back
    fireEvent.keyDown(inp1, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(inp0);
  });

  it('ignores tables marked with data-custom-keyboard-nav', () => {
    render(
      <>
        <GlobalTableKeyboardNavigation />
        <table data-custom-keyboard-nav="true">
          <tbody>
            <tr>
              <td data-testid="custom-0">Custom A</td>
            </tr>
            <tr>
              <td data-testid="custom-1">Custom B</td>
            </tr>
          </tbody>
        </table>
      </>
    );

    const cell0 = screen.getByTestId('custom-0');
    cell0.focus();

    // ArrowDown should not be intercepted by GlobalTableKeyboardNavigation
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    cell0.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });
});
