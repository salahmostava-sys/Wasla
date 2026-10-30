import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import i18n from '@app/i18n';
import { FilePicker } from './file-picker';

function Harness() {
  const [file, setFile] = useState<File | null>(null);
  return (
    <>
      <label htmlFor="receipt">Receipt</label>
      <FilePicker id="receipt" file={file} onChange={setFile} />
    </>
  );
}

describe('FilePicker', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  it('keeps the caller label as the input name and shows the chosen file', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Receipt');
    expect(input).toHaveAccessibleName('Receipt');
    expect(screen.getByText('No file chosen')).toBeInTheDocument();

    fireEvent.change(input, { target: { files: [new File(['x'], 'invoice.pdf', { type: 'application/pdf' })] } });
    expect(screen.getByText('invoice.pdf')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
    expect(screen.getByText('No file chosen')).toBeInTheDocument();
  });
});
