/** نماذج الخطابات — page, editor and letterhead settings strings. */
export const LETTER_TRANSLATIONS: readonly (readonly [string, string, string])[] = [
  // Letterhead settings (بيانات المنشأة › الخطابات الرسمية)
  ['letterheadSectionTitle', 'الخطابات الرسمية', 'Official letters'],
  ['letterheadSectionSubtitle', 'اسم المدير وختم الشركة وتوقيعه كما تظهر على الخطابات', 'Manager name, company stamp and signature as printed on letters'],
  ['letterheadManagerName', 'اسم المدير', 'Manager name'],
  ['letterheadManagerTitle', 'المسمى الوظيفي للمدير', 'Manager title'],
  ['letterheadStamp', 'ختم الشركة', 'Company stamp'],
  ['letterheadSignature', 'توقيع المدير', 'Manager signature'],
  ['letterheadImageHint', 'PNG بخلفية شفافة يفضَّل، حتى 1 ميجابايت', 'PNG with a transparent background preferred, up to 1 MB'],
  ['letterheadNoImage', 'لم تُرفع صورة بعد', 'No image uploaded yet'],
  ['letterheadRemoveImage', 'إزالة', 'Remove'],
  ['letterheadSave', 'حفظ بيانات الخطابات', 'Save letter settings'],
  ['letterheadSaved', 'تم حفظ بيانات الخطابات', 'Letter settings saved'],
  ['letterheadSaveError', 'تعذر حفظ بيانات الخطابات', 'Could not save letter settings'],
  ['letterheadLoadError', 'تعذر تحميل بيانات الخطابات', 'Could not load letter settings'],
  // Editor feedback
  ['letterSaved', 'تم حفظ الخطاب', 'Letter saved'],
  ['letterSaveError', 'تعذر حفظ الخطاب', 'Could not save the letter'],
  ['letterPrintError', 'تعذرت طباعة الخطاب', 'Could not print the letter'],
  ['letterPdfError', 'تعذر تنزيل ملف PDF للخطاب', 'Could not download the letter PDF'],
  ['letterCancelled', 'تم إلغاء الخطاب', 'Letter cancelled'],
  ['letterCancelError', 'تعذر إلغاء الخطاب', 'Could not cancel the letter'],
  ['letterLoadError', 'تعذر تحميل الخطاب', 'Could not load the letter'],
  ['letterAutofillError', 'تعذر جلب بيانات المندوب', 'Could not load the employee details'],
];
