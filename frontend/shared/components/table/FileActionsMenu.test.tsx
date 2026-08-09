import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FileActionsMenu } from './FileActionsMenu';

/**
 * `handleImportPick` يفرّق بين نوعي المستهلك بعدد بارامترات الدالة:
 * دالة بلا بارامتر تُستدعى مباشرة (تفتح نافذة استيراد خاصة بالصفحة)، ودالة
 * تستقبل ملفاً تُفتح لها نافذة اختيار الملف ثم يُمرَّر الملف إليها.
 *
 * هذا السلوك هو ما يقرر إن كان «رفع ملف الكيلومترات» يعمل أصلاً، وكان مصدر عطل
 * حقيقي من قبل: ربط دالة بلا بارامتر بمسار الملف كان يفتح نافذة الاختيار ثم
 * يهمل الملف المختار تماماً ويطلبه من جديد. الاختباران أدناه يثبّتان الفرعين.
 */
function openMenu() {
  fireEvent.click(screen.getByRole('button', { name: 'إجراءات الملفات والبيانات' }));
}

describe('FileActionsMenu — مسار الاستيراد', () => {
  it('الدالة بلا بارامتر تُستدعى مباشرة ولا تفتح نافذة اختيار الملف', async () => {
    const openDialog = vi.fn(() => {});
    render(<FileActionsMenu onImportFile={openDialog} labels={{ import: 'رفع ملف الكيلومترات' }} />);

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, 'click');

    openMenu();
    fireEvent.click(await screen.findByText('رفع ملف الكيلومترات'));

    await waitFor(() => expect(openDialog).toHaveBeenCalledTimes(1));
    // الجوهر: لا تُفتح نافذة اختيار ملف لا يعرف هذا المستهلك ماذا يفعل بها.
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('الدالة التي تستقبل ملفاً تفتح نافذة الاختيار وتستلم الملف فعلاً', async () => {
    const onImportFile = vi.fn((_file: File) => {});
    render(<FileActionsMenu onImportFile={onImportFile} labels={{ import: 'استيراد Excel' }} />);

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, 'click');

    openMenu();
    fireEvent.click(await screen.findByText('استيراد Excel'));
    await waitFor(() => expect(clickSpy).toHaveBeenCalled());

    const file = new File(['x'], 'km.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    // الملف المختار يصل للمستهلك ولا يُهمل — العطل الذي ظهر سابقاً كـ«الرفع لا يعمل».
    await waitFor(() => expect(onImportFile).toHaveBeenCalledWith(file));
  });

  it('يخفي بند الاستيراد عندما لا يُمرَّر معالج له', () => {
    render(<FileActionsMenu onExport={vi.fn()} labels={{ import: 'استيراد Excel' }} />);
    openMenu();
    expect(screen.queryByText('استيراد Excel')).toBeNull();
  });
});
