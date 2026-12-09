import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import LoginPage from '@modules/auth/pages/LoginPage';

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }));
// Control the authentication boundary; the real form hook and page run unchanged.
vi.mock('@app/providers/AuthContext', () => ({ useAuth: () => ({ signIn }) }));

function renderPage() {
  return render(<MemoryRouter><LoginPage /></MemoryRouter>);
}

describe('LoginPage backdrop', () => {
  beforeEach(() => {
    signIn.mockReset();
    localStorage.clear();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('null', {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }));
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('keeps the decorative tile band out of the accessibility tree', () => {
    renderPage();
    expect(screen.getByTestId('login-tile-band')).toHaveAttribute('aria-hidden', 'true');
  });

  it('runs the accent bar as a progress bar only while sign-in is pending', async () => {
    // The executor never settles, so the form stays pending for the assertions below.
    signIn.mockReturnValue(new Promise(vi.fn()));
    const { container } = renderPage();
    const bar = container.querySelector('.login-progress');
    expect(bar).toHaveAttribute('data-busy', 'false');

    fireEvent.change(screen.getByLabelText(/email|البريد/i, { selector: 'input' }), { target: { value: 'ahmad.alsayed@example.invalid' } });
    fireEvent.change(screen.getByLabelText(/password|كلمة المرور/i, { selector: 'input' }), { target: { value: 'UiReviewOnly123' } });
    fireEvent.submit(container.querySelector('form') as HTMLFormElement);

    expect(await screen.findByRole('button', { busy: true })).toBeDisabled();
    expect(bar).toHaveAttribute('data-busy', 'true');
  });
});
