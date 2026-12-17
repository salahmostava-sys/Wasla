import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import AddEmployeeModal from './AddEmployeeModal';

vi.mock('@shared/hooks/useSignedUrl', () => ({ useSignedUrl: () => null, extractStoragePath: () => null }));
vi.mock('@shared/hooks/useCommercialRecords', () => ({
  useCommercialRecords: () => ({ recordNames: [] }),
}));
vi.mock('@app/providers/LanguageContext', () => ({
  useLanguage: () => ({ isRTL: true, language: 'ar' }),
}));

it('keeps save reachable without scrolling and focuses the first invalid field', async () => {
  await i18n.changeLanguage('ar');
  const router = createMemoryRouter([{ path: '/', element: <AddEmployeeModal onClose={vi.fn()} /> }]);
  render(<RouterProvider router={router} />);
  for (const key of ['basicData', 'residencyAndDocuments', 'employeeDocumentsUploadTitle']) {
    expect(screen.getByRole('heading', { name: i18n.t(key) })).toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole('button', { name: 'حفظ المندوب' }));
  await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-invalid', 'true'));
});

it('reports an invalid email instead of failing the save silently', async () => {
  await i18n.changeLanguage('ar');
  const router = createMemoryRouter([{ path: '/', element: <AddEmployeeModal onClose={vi.fn()} /> }]);
  render(<RouterProvider router={router} />);
  const email = document.getElementById('employee-email') as HTMLInputElement;
  fireEvent.change(email, { target: { value: 'not-an-email' } });
  fireEvent.click(screen.getByRole('button', { name: 'حفظ المندوب' }));
  await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
});
