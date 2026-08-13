# الصلاحيات — Wasla

**الحالة الحالية:** صلاحيات فعّالة لكل مستخدم (per-user effective permissions) **منشورة في الإنتاج**.

PostgreSQL (RLS و`has_permission`) هي خط الدفاع الفعلي. الواجهة (`PageGuard`، الشريط الجانبي) تتحكم في العرض فقط.

## ترتيب التقييم (Effective precedence)

1. مستخدم غير نشط → **رفض**
2. **Super Admin** (`profiles.is_super_admin`) → **سماح**
3. صف صريح في `user_permissions` → **سماح** أو **رفض**
4. لا يوجد صف → قالب الدور (role template)

## الوثائق الحالية

| الموضوع | الملف |
|---------|--------|
| حالة النظام | [CURRENT_SYSTEM_STATUS.md](../CURRENT_SYSTEM_STATUS.md) |
| تنفيذ الصلاحيات لكل مستخدم | [permissions/PER_USER_PERMISSIONS_IMPLEMENTATION.md](./permissions/PER_USER_PERMISSIONS_IMPLEMENTATION.md) |
| Super Admin | [permissions/SUPER_ADMIN_AUTHORIZATION.md](./permissions/SUPER_ADMIN_AUTHORIZATION.md) |
| استعادة Super Admin | [permissions/SUPER_ADMIN_RECOVERY.md](./permissions/SUPER_ADMIN_RECOVERY.md) |

## عند إضافة صفحة جديدة

1. أضف المسار في `App.tsx` مع `PageGuard` و`pageKey` ثابت.
2. أضف السطر في `routesManifest.ts` إن لزم الظهور في القائمة.
3. أضف **الصف** في `PERMISSION_PAGE_ENTRIES` (`shared/constants/permissionPages.ts`).
4. حدّث قوالب الأدوار في قاعدة البيانات و/أو `DEFAULT_PERMISSIONS` في `usePermissions.ts` عند الحاجة.
5. راجع **RLS** على الجداول التي تُستدعى من الصفحة.

## مصادر يجب أن تبقى متوافقة

| الغرض | الملف |
|--------|--------|
| مفاتيح الصفحات | `shared/constants/permissionPages.ts` |
| قوالب الأدوار (واجهة) | `shared/hooks/usePermissions.ts` |
| المسارات و`pageKey` | `app/App.tsx`, `app/routesManifest.ts` |
| التفويض وقت التشغيل | `user_permissions`, `has_permission()` |

بعد أي تغيير في الصلاحيات، شغّل `npm run verify` في `frontend/`.

## لقطات تاريخية (لا تُستخدم كحالة حالية)

نشر وتدقيق الصلاحيات (2026-08-13): [archive/permissions/2026-08-13/](../archive/permissions/2026-08-13/)
