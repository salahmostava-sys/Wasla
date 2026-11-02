# ملحق: كل المشاكل بالتفصيل (قوايم كاملة من الأدوات)

الملف ده **متولّد آلياً** من مخرجات الأدوات في الفحص (2026-11-02، الكوميت `d8972d44`). كل سطر مشكلة أو مرشح لمشكلة.
الشرح والترتيب بالخطورة في [ISSUES.md](ISSUES.md). نتايج الأدوات مرشحين: اتأكد من كل حاجة قبل ما تمسحها (`fallow dead-code --trace`).

## الفهرس

| القسم | المحتوى | العدد |
|---|---|---:|
| [A1](#a1) | دورات الاستيراد | 14 |
| [A2](#a2) | ملفات مش مستخدمة | 14 |
| [A3](#a3) | exports مش مستخدمة | 164 |
| [A4](#a4) | types مش مستخدمة | 75 |
| [A5](#a5) | exports متكررة (نفس الحاجة بأكتر من اسم أو في أكتر من مكان) | 4 |
| [A6](#a6) | أعضاء كلاسات مش مستخدمة | 1 |
| [A7](#a7) | مشاكل الاعتماديات | 8 |
| [A8](#a8) | دوال معقدة فوق الحد | 441 |
| [A9](#a9) | كود متكرر (مجموعات نسخ) | 159 |
| [A10](#a10) | التنسيقات والخروج عن الـ tokens | 328 |
| [A11](#a11) | مخالفات DESIGN.md من `npm run audit:ui` (كلها من غير baseline) | 185 |
| [A12](#a12) | نصوص فيها `...` بدل `…` | 106 |
| [A13](#a13) | استعلامات `select('*')` أو `select()` من غير أعمدة | 55 |
| [A14](#a14) | استعلامات `.limit(1000)` من غير صفحات | 2 |
| [A15](#a15) | `eslint-disable no-explicit-any` في الخدمات | 7 |
| [A16](#a16) | ألوان hex مكتوبة جوه ملفات tsx | 38 |
| [A17](#a17) | `rounded-2xl`/`rounded-3xl` (DESIGN.md بيقول الكروت 12px) | 40 |
| [A18](#a18) | `autoFocus` | 11 |
| [A19](#a19) | مكوّنات `.tsx` أطول من 200 سطر | 129 |
| [A20](#a20) | أهداف إعادة الهيكلة اللي fallow رتّبها | 135 |
| [A21](#a21) | أعلى 60 بؤرة ساخنة (تعقيد × كثرة تعديل) | 60 |
| | **الإجمالي** | **1976** |

<a id="a1"></a>

## A1 — دورات الاستيراد (14)

المصدر: `fallow architecture`. السهم معناه "بيستورد من".

| # | السلسلة | أول سطر |
|---:|---|---|
| 1 | frontend/shared/hooks/usePermissions.ts ← frontend/shared/lib/effectivePermissions.ts | `frontend/shared/hooks/usePermissions.ts:9` |
| 2 | server/lib/domains/telegram.js ← server/lib/domains/telegramCampaigns.js | `server/lib/domains/telegram.js:1568` |
| 3 | server/lib/domains/telegram.js ← server/lib/domains/telegramSalarySlips.js | `server/lib/domains/telegram.js:1572` |
| 4 | server/lib/domains/telegram.js ← server/lib/telegram/controlCenter.js ← server/lib/telegram/simulator.js ← server/lib/telegramRiderSelfService.js ← server/lib/domains/telegramCampaigns.js | `server/lib/domains/telegram.js:1491` |
| 5 | server/lib/domains/telegram.js ← server/lib/telegram/controlCenter.js ← server/lib/telegram/simulator.js ← server/lib/telegramWebhook.js ← server/lib/telegram/operations.js ← server/lib/telegramRiderSelfService.js ← server/lib/domains/telegramCampaigns.js | `server/lib/domains/telegram.js:1491` |
| 6 | server/lib/domains/telegram.js ← server/lib/telegram/controlCenter.js ← server/lib/telegram/simulator.js ← server/lib/telegramWebhook.js ← server/lib/telegramRiderSelfService.js ← server/lib/domains/telegramCampaigns.js | `server/lib/domains/telegram.js:1491` |
| 7 | server/lib/domains/telegram.js ← server/lib/telegram/controlCenter.js ← server/lib/telegramWebhook.js ← server/lib/telegram/operations.js ← server/lib/telegramRiderSelfService.js ← server/lib/domains/telegramCampaigns.js | `server/lib/domains/telegram.js:1491` |
| 8 | server/lib/domains/telegram.js ← server/lib/telegram/controlCenter.js ← server/lib/telegramWebhook.js ← server/lib/telegramRiderSelfService.js ← server/lib/domains/telegramCampaigns.js | `server/lib/domains/telegram.js:1491` |
| 9 | server/lib/domains/telegram.js ← server/lib/telegramRiderSelfService.js ← server/lib/domains/telegramCampaigns.js | `server/lib/domains/telegram.js:10` |
| 10 | server/lib/domains/telegram.js ← server/lib/telegramWebhook.js ← server/lib/telegram/operations.js ← server/lib/telegramRiderSelfService.js ← server/lib/domains/telegramCampaigns.js | `server/lib/domains/telegram.js:12` |
| 11 | server/lib/domains/telegram.js ← server/lib/telegramWebhook.js ← server/lib/telegramRiderSelfService.js ← server/lib/domains/telegramCampaigns.js | `server/lib/domains/telegram.js:12` |
| 12 | server/lib/telegram/operations.js ← server/lib/telegramRiderSelfService.js ← server/lib/telegramWebhook.js | `server/lib/telegram/operations.js:70` |
| 13 | server/lib/telegramFuelImport.js ← server/lib/telegramWebhook.js | `server/lib/telegramFuelImport.js:3` |
| 14 | server/lib/telegramRiderSelfService.js ← server/lib/telegramWebhook.js | `server/lib/telegramRiderSelfService.js:1749` |

<a id="a2"></a>

## A2 — ملفات مش مستخدمة (14)

المصدر: `fallow dead-code`. اتأكد بـ `--trace` قبل ما تمسح، ومنها سكربتات تاريخية CODE_HEALTH قال تفضل.

| # | الملف |
|---:|---|
| 1 | `frontend/modules/maintenance/lib/maintenanceStoredLabels.ts` |
| 2 | `scripts/database/acl-remediation.test.mjs` |
| 3 | `scripts/database/create-schema-only-evidence.mjs` |
| 4 | `scripts/database/create-schema-only-evidence.test.mjs` |
| 5 | `scripts/database/fix_all_rls.js` |
| 6 | `scripts/database/fix_auth_role.js` |
| 7 | `scripts/database/fix_remaining_auth_uid.js` |
| 8 | `scripts/database/generate_fk_indexes.js` |
| 9 | `scripts/database/generate_rls.js` |
| 10 | `scripts/database/generate_rls_v2.js` |
| 11 | `scripts/database/prepush-pending-attribution.test.mjs` |
| 12 | `scripts/database/schema-only-recovery.test.mjs` |
| 13 | `scripts/database/validate-backup-restore.test.mjs` |
| 14 | `scripts/profile-login.mjs` |

<a id="a3"></a>

## A3 — exports مش مستخدمة (164)

المصدر: `fallow dead-code` (الاختبارات بتتحسب استخدام). القايمة الأطول في وضع production موجودة في `raw/knip-production.txt` (391).

| # | المكان | الاسم |
|---:|---|---|
| 1 | `api/_originPolicy.js:111` | DEV_DEFAULT_ORIGINS |
| 2 | `api/_originPolicy.js:115` | requestOriginOf |
| 3 | `api/_originPolicy.js:116` | toOrigin |
| 4 | `frontend/app/i18n/arabicCounts.ts:32` | arabicCountedNoun |
| 5 | `frontend/modules/alerts/lib/alertsViewModel.ts:15` | alertTypeKeys |
| 6 | `frontend/modules/alerts/lib/alertsViewModel.ts:32` | workflowKeys |
| 7 | `frontend/modules/alerts/lib/alertsViewModel.ts:59` | severityPrintColors |
| 8 | `frontend/modules/attendance/lib/attendanceDomain.ts:71` | STATUS_AR_CHAR_MAP |
| 9 | `frontend/modules/dashboard/lib/performanceEngine.ts:239` | compareValues |
| 10 | `frontend/modules/employees/components/profile/employeeProfile.utils.ts:54` | MONTH_LABELS |
| 11 | `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:21` | DATE_FILTER_KEYS |
| 12 | `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:31` | getContrastTextColor |
| 13 | `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:51` | buildCityFilter |
| 14 | `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:98` | buildPlatformAppsFilter |
| 15 | `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:130` | buildSponsorshipFilter |
| 16 | `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:165` | buildDateRangeFilter |
| 17 | `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:188` | buildSelectFilter |
| 18 | `frontend/modules/employees/components/tiers/TierComponents.tsx:102` | SortIcon |
| 19 | `frontend/modules/employees/hooks/useAbscondedTierMonitor.ts:21` | findAbscondedTierAlertCandidates |
| 20 | `frontend/modules/employees/hooks/useEmployeeTierPageData.ts:11` | employeeTierQueryKeys |
| 21 | `frontend/modules/employees/lib/queryKeys.ts:4` | EMPLOYEE_IMPORT_AFFECTED_QUERY_ROOTS |
| 22 | `frontend/modules/finance/components/FinanceInsights.tsx:6` | PlatformProfitCard |
| 23 | `frontend/modules/finance/components/FinancePageSections.tsx:112` | FinanceBalanceCard |
| 24 | `frontend/modules/finance/components/FinancePageSections.tsx:186` | FinanceDeleteDescription |
| 25 | `frontend/modules/finance/components/FinancePageSections.tsx:345` | financeDeleteDescription |
| 26 | `frontend/modules/finance/components/FinanceTransactionTable.tsx:134` | transactionTableAppearance |
| 27 | `frontend/modules/finance/components/FinanceTransactionTable.tsx:151` | FinanceTransactionRow |
| 28 | `frontend/modules/fuel/lib/fuelAggregation.ts:14` | daysInMonthOf |
| 29 | `frontend/modules/fuel/lib/fuelAggregation.ts:30` | dayOfMonth |
| 30 | `frontend/modules/fuel/lib/fuelSpreadsheetImport.ts:23` | inferFirstHolderBeforeRecords |
| 31 | `frontend/modules/maintenance/components/VehicleReportCard.tsx:30` | DOC_LABELS |
| 32 | `frontend/modules/maintenance/components/VehicleReportCard.tsx:38` | docExpiryStatus |
| 33 | `frontend/modules/maintenance/components/VehicleReportCard.tsx:47` | getExpiryBadgeStyle |
| 34 | `frontend/modules/maintenance/components/VehicleReportCard.tsx:55` | ExpiryBadge |
| 35 | `frontend/modules/maintenance/components/VehicleReportSections.tsx:7` | TYPE_COLORS |
| 36 | `frontend/modules/maintenance/components/VehicleReportSections.tsx:17` | maintenanceDateLabel |
| 37 | `frontend/modules/maintenance/lib/invoiceComparison.ts:33` | normalizeInvoiceItemName |
| 38 | `frontend/modules/orders/components/ShiftsTab.tsx:521` | ATTENDANCE_LABELS |
| 39 | `frontend/modules/orders/components/TelegramOrdersSendDialog.tsx:61` | currentBusinessDate |
| 40 | `frontend/modules/orders/lib/import/sharedTypes.ts:18` | getEmployeeAssignedApps |
| 41 | `frontend/modules/orders/lib/shiftsGrid.ts:36` | parseCellToAttendance |
| 42 | `frontend/modules/orders/lib/shiftsGrid.ts:44` | resolveEmployeeId |
| 43 | `frontend/modules/orders/lib/spreadsheetImportModel.ts:17` | clearEmployeeAppMonthData |
| 44 | `frontend/modules/orders/lib/spreadsheetImportModel.ts:18` | resolveImportTargetAppsForEmployee |
| 45 | `frontend/modules/orders/lib/spreadsheetImportModel.ts:19` | validateCellValue |
| 46 | `frontend/modules/salaries/components/schemes/SchemeSnapshotPinPanel.tsx:15` | arabicMonths |
| 47 | `frontend/modules/salaries/components/schemes/SchemeSnapshotPinPanel.tsx:34` | monthNameOnly |
| 48 | `frontend/modules/salaries/components/schemes/SchemeSnapshotPinPanel.tsx:43` | SNAPSHOT_YEAR_MIN |
| 49 | `frontend/modules/salaries/components/schemes/SchemeSnapshotPinPanel.tsx:44` | SNAPSHOT_YEAR_MAX |
| 50 | `frontend/modules/salaries/components/schemes/SchemeSnapshotPinPanel.tsx:46` | snapshotYearOptions |
| 51 | `frontend/modules/salaries/lib/buildSalarySlipHTML.ts:24` | renderSalarySlipTemplateSection |
| 52 | `frontend/modules/salaries/lib/qiwaContract.ts:34` | QIWA_COMPONENT_KEYS |
| 53 | `frontend/modules/salaries/lib/salaryDomain.ts:802` | getCustomAdditionTotal |
| 54 | `frontend/modules/salaries/lib/salaryDomain.ts:805` | getTotalAdditions |
| 55 | `frontend/modules/salaries/lib/salaryExcelImport.ts:4` | SALARY_IO_COLUMNS |
| 56 | `frontend/modules/salaries/lib/salaryPdfLoaders.ts:7` | loadExcelJS |
| 57 | `frontend/modules/salaries/lib/schemeCurveCheck.ts:7` | UNBOUNDED_TIER_TO |
| 58 | `frontend/modules/salaries/lib/wpsExport.ts:107` | WPS_MIN_NET_RATIO |
| 59 | `frontend/modules/settings/lib/activityLog.ts:25` | UUID_PATTERN |
| 60 | `frontend/modules/settings/lib/activityLog.ts:27` | actionColors |
| 61 | `frontend/modules/settings/lib/activityLog.ts:160` | FIELD_LABELS |
| 62 | `frontend/modules/settings/lib/activityLog.ts:242` | TECHNICAL_FIELDS |
| 63 | `frontend/modules/settings/lib/activityLog.ts:316` | changedEntriesForKeys |
| 64 | `frontend/modules/settings/lib/activityLog.ts:340` | auditPayloadKeys |
| 65 | `frontend/modules/settings/lib/usersAndPermissions.ts:134` | getRoleDefaultValue |
| 66 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:22` | VEHICLE_STATUS_BADGE_CLASSES |
| 67 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:35` | VEHICLE_STATUS_ICONS |
| 68 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:44` | formatDateCell |
| 69 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:49` | formatNextRentalDueDate |
| 70 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:119` | MotorcycleIdentityCell |
| 71 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:143` | MotorcycleFuelChipCell |
| 72 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:187` | MotorcycleRiderCell |
| 73 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:210` | MotorcycleStatusCell |
| 74 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:261` | MotorcycleRentalCell |
| 75 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:293` | MotorcycleActionsCell |
| 76 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:341` | hasRentalDetails |
| 77 | `frontend/modules/vehicles/components/MotorcyclePrintTable.tsx:7` | MotorcyclePrintRow |
| 78 | `frontend/modules/vehicles/components/MotorcyclePrintTable.tsx:72` | MotorcyclePrintHeader |
| 79 | `frontend/modules/vehicles/components/VehicleColumnFilterControl.tsx:16` | VEHICLE_DATE_FILTER_KEYS |
| 80 | `frontend/modules/vehicles/components/VehicleColumnFilterControl.tsx:22` | VEHICLE_SELECT_FILTER_OPTIONS |
| 81 | `frontend/modules/vehicles/components/VehicleColumnFilterControl.tsx:41` | VehicleDateColumnFilter |
| 82 | `frontend/modules/vehicles/lib/import/columnMap.ts:15` | findColIndex |
| 83 | `frontend/modules/vehicles/lib/import/index.ts:5` | findColIndex |
| 84 | `frontend/modules/violations/lib/violationReviewFilters.ts:23` | RENTAL_LESSOR_MISSING_LABEL |
| 85 | `frontend/modules/violations/lib/violationReviewFilters.ts:24` | OWNED_VEHICLE_LABEL |
| 86 | `frontend/services/salaryService.ts:22` | MAX_SALARY_APPROVAL_BATCH_SIZE |
| 87 | `frontend/services/supabase/types.ts:4596` | Constants |
| 88 | `frontend/services/telegramService.ts:289` | getTelegramActorCandidates |
| 89 | `frontend/shared/components/sidebar/SidebarNav.tsx:20` | COLLAPSED_TOOLTIP_DELAY_MS |
| 90 | `frontend/shared/components/sidebar/SidebarNav.tsx:22` | navLinkClassName |
| 91 | `frontend/shared/components/sidebar/SidebarNav.tsx:38` | SidebarNavLink |
| 92 | `frontend/shared/components/sidebar/sidebarSectionState.ts:3` | SIDEBAR_SECTIONS_STORAGE_KEY |
| 93 | `frontend/shared/components/sidebar/useMobileDrawer.ts:13` | FOCUSABLE_SELECTOR |
| 94 | `frontend/shared/components/sidebar/useMobileDrawer.ts:22` | focusableWithin |
| 95 | `frontend/shared/components/sidebar/useMobileDrawer.ts:37` | focusFirstAvailable |
| 96 | `frontend/shared/components/table/DataTableActions.tsx:4` | DATA_TABLE_IMPORT_MAX_BYTES |
| 97 | `frontend/shared/components/ui/alert-dialog.tsx:158` | AlertDialogTrigger |
| 98 | `frontend/shared/components/ui/badge.tsx:40` | badgeVariants |
| 99 | `frontend/shared/components/ui/button.tsx:104` | buttonVariants |
| 100 | `frontend/shared/components/ui/date-picker-range.tsx:32` | isSameCivilDate |
| 101 | `frontend/shared/components/ui/date-picker-range.tsx:37` | isCivilDateBefore |
| 102 | `frontend/shared/components/ui/date-picker-range.tsx:48` | getTodayCivilDate |
| 103 | `frontend/shared/components/ui/date-picker-range.tsx:57` | getDaysInMonth |
| 104 | `frontend/shared/components/ui/date-picker-range.tsx:61` | getFirstDayOfWeekInMonth |
| 105 | `frontend/shared/components/ui/dialog.tsx:115` | DialogClose |
| 106 | `frontend/shared/components/ui/modal-shell.tsx:53` | splitTrigger |
| 107 | `frontend/shared/components/ui/pagination.tsx:104` | Pagination |
| 108 | `frontend/shared/components/ui/pagination.tsx:122` | PaginationContent |
| 109 | `frontend/shared/components/ui/pagination.tsx:131` | PaginationItem |
| 110 | `frontend/shared/components/ui/pagination.tsx:213` | PaginationEllipsis |
| 111 | `frontend/shared/components/ui/sheet.tsx:108` | SheetFooter |
| 112 | `frontend/shared/components/ui/steps.tsx:307` | DEFAULT_CHECKOUT_STAGES |
| 113 | `frontend/shared/hooks/useAlerts.ts:108` | isAlertSnoozedForNow |
| 114 | `frontend/shared/hooks/usePermissions.ts:187` | can |
| 115 | `frontend/shared/lib/banks.ts:9` | SAUDI_BANK_COLORS |
| 116 | `frontend/shared/lib/employeeVisibility.ts:13` | EXCLUDED_SPONSORSHIP_STATUSES |
| 117 | `frontend/shared/lib/employeeVisibility.ts:30` | isInventoryJobTitle |
| 118 | `frontend/shared/lib/printing.ts:33` | PRINT_COLORS |
| 119 | `frontend/shared/lib/salaryValidation.ts:2` | SALARY_MONTH_YEAR_REGEX |
| 120 | `scripts/database/application-backup-restore.mjs:29` | APPLICATION_OWNED_RELATIONS |
| 121 | `scripts/database/drift-baseline.mjs:5` | DRIFT_BASELINE_SCHEMA_VERSION |
| 122 | `scripts/database/drift-baseline.mjs:6` | APPROVED_DRIFT_BASELINE_STATUS |
| 123 | `scripts/database/drift-baseline.mjs:7` | CANDIDATE_DRIFT_BASELINE_STATUS |
| 124 | `scripts/database/prepush-ownership.mjs:4` | PLATFORM_MANAGED_SCHEMAS |
| 125 | `scripts/database/prepush-ownership.mjs:19` | PLATFORM_MANAGED_TRIGGERS |
| 126 | `scripts/database/prepush-sql-risk.mjs:87` | scanMigrationFileRisk |
| 127 | `scripts/database/prepush-sql-risk.mjs:92` | summarizeRiskFindings |
| 128 | `scripts/ui-audit/engine.mjs:23` | classifyFile |
| 129 | `server/lib/domains/telegram.js:277` | stripTelegramMarkdown |
| 130 | `server/lib/domains/telegram.js:521` | chunkEmployeeIds |
| 131 | `server/lib/domains/telegram.js:529` | readExistingSendEmployeeIds |
| 132 | `server/lib/domains/telegram.js:860` | executeViolationNoticePreview |
| 133 | `server/lib/domains/telegram.js:922` | executeViolationNoticeBatch |
| 134 | `server/lib/telegram/controlCenter.js:194` | listActorMappings |
| 135 | `server/lib/telegram/controlCenter.js:208` | listActorCandidates |
| 136 | `server/lib/telegram/controlCenter.js:214` | updateActorMapping |
| 137 | `server/lib/telegram/controlCenter.js:239` | readAlertConfig |
| 138 | `server/lib/telegram/controlCenter.js:246` | updateAlertConfig |
| 139 | `server/lib/telegram/core/botRoles.js:49` | isTelegramBotRole |
| 140 | `server/lib/telegram/core/botRoles.js:94` | roleAllowsChatType |
| 141 | `server/lib/telegram/core/client.js:2` | TELEGRAM_REQUEST_TIMEOUT_MS |
| 142 | `server/lib/telegram/core/client.js:4` | TELEGRAM_DELIVERY_OUTCOME |
| 143 | `server/lib/telegram/core/denyPolicy.js:48` | PAYROLL_CAPABILITY_PREFIXES |
| 144 | `server/lib/telegram/core/riderMenu.js:112` | riderMenuAction |
| 145 | `server/lib/telegram/core/riderMenu.js:183` | riderMenuLabels |
| 146 | `server/lib/telegram/core/riderMenu.js:224` | riderCommandNames |
| 147 | `server/lib/telegram/executive.js:54` | readExecutiveData |
| 148 | `server/lib/telegram/executive.js:119` | deliverExecutiveMessage |
| 149 | `server/lib/telegram/management.js:500` | TELEGRAM_MANAGEMENT_ROLES |
| 150 | `server/lib/telegram/operations.js:61` | readOperationsData |
| 151 | `server/lib/telegram/operations.js:113` | deliverOperationsMessage |
| 152 | `server/lib/telegram/operations.js:139` | operationsKeyboard |
| 153 | `server/lib/telegramFuelImport.js:53` | parseImportCommandText |
| 154 | `server/lib/telegramFuelImport.js:438` | telegramFuelImportInternals |
| 155 | `server/lib/telegramRiderSelfService.js:44` | riderSelfServiceKeyboard |
| 156 | `server/lib/telegramRiderSelfService.js:45` | riderSelfServiceCommands |
| 157 | `server/lib/telegramRiderSelfService.js:323` | telegramMessageInstant |
| 158 | `server/lib/telegramRiderSelfService.js:379` | readCurrentVehicle |
| 159 | `server/lib/telegramRiderSelfService.js:1801` | ADMIN_PENDING_LIST_LIMIT |
| 160 | `server/lib/telegramRiderSelfService.js:1802` | ADMIN_RIDERS_LIST_LIMIT |
| 161 | `server/lib/telegramRiderSelfService.js:1818` | getPendingRequestsSummary |
| 162 | `server/lib/telegramRiderSelfService.js:1856` | getRidersStatusOverview |
| 163 | `server/lib/telegramRiderSelfService.js:1904` | postgrestLikePattern |
| 164 | `shared/fuelImportCore.js:56` | findAssignmentsForPlate |

<a id="a4"></a>

## A4 — types مش مستخدمة (75)

المصدر: `fallow dead-code`.

| # | المكان | الاسم |
|---:|---|---|
| 1 | `frontend/modules/dashboard/components/DashboardPerformanceHeader.tsx:7` | DashboardPerformanceTabKey |
| 2 | `frontend/modules/dashboard/lib/performanceEngine.ts:26` | GrowthResult |
| 3 | `frontend/modules/orders/lib/dailyAppReportModel.ts:6` | DailyAppReportTarget |
| 4 | `frontend/modules/orders/lib/spreadsheetImportModel.ts:13` | ImportTargetResolution |
| 5 | `frontend/modules/salaries/lib/salaryExcelImport.ts:19` | SalaryIoKey |
| 6 | `frontend/modules/salaries/lib/salaryExcelImport.ts:21` | SalaryIoRecord |
| 7 | `frontend/modules/vehicles/lib/import/index.ts:7` | MotorcycleColumnMap |
| 8 | `frontend/modules/vehicles/lib/import/index.ts:8` | MotorcycleColumnMapResult |
| 9 | `frontend/modules/vehicles/lib/import/index.ts:15` | MotorcycleRowValidation |
| 10 | `frontend/modules/violations/types/violation.types.ts:101` | ViolationAdvanceStatusCellProps |
| 11 | `frontend/services/advanceService.ts:25` | InstallmentUpdate |
| 12 | `frontend/services/aiService.ts:10` | EmployeeRank |
| 13 | `frontend/services/aiService.ts:21` | BestEmployeeResponse |
| 14 | `frontend/services/aiService.ts:37` | SalaryForecastResponse |
| 15 | `frontend/services/aiService.ts:60` | PredictOrdersResponse |
| 16 | `frontend/services/aiService.ts:68` | DriverRank |
| 17 | `frontend/services/aiService.ts:78` | BestEmployeeResponse |
| 18 | `frontend/services/aiService.ts:83` | BestDriverResponse |
| 19 | `frontend/services/aiService.ts:87` | PlatformRank |
| 20 | `frontend/services/aiService.ts:95` | TopPlatformResponse |
| 21 | `frontend/services/aiService.ts:99` | Alert |
| 22 | `frontend/services/aiService.ts:107` | SmartAlertsResponse |
| 23 | `frontend/services/aiService.ts:111` | Anomaly |
| 24 | `frontend/services/aiService.ts:120` | AnomalyDetectionResponse |
| 25 | `frontend/services/alertsService.ts:7` | AlertsSummary |
| 26 | `frontend/services/alertsService.ts:12` | AlertWorkflowStatus |
| 27 | `frontend/services/alertsService.ts:24` | AlertWorkflowUpdate |
| 28 | `frontend/services/auditService.ts:5` | AdminActionLogPayload |
| 29 | `frontend/services/authService.ts:38` | AppRole |
| 30 | `frontend/services/authService.ts:46` | UserProfile |
| 31 | `frontend/services/authService.ts:55` | AdminCreateUserInput |
| 32 | `frontend/services/commercialRecordService.ts:19` | CommercialRecordCatalog |
| 33 | `frontend/services/dashboardService.ts:6` | DashboardKPIs |
| 34 | `frontend/services/dashboardService.ts:15` | AttendanceTrendPoint |
| 35 | `frontend/services/dashboardService.ts:22` | SupervisorPerformanceRow |
| 36 | `frontend/services/employeeProfileService.ts:57` | EmployeeProfileRelatedData |
| 37 | `frontend/services/employeeService.ts:31` | SalarySchemeOption |
| 38 | `frontend/services/financeService.ts:33` | FinancePlatformStat |
| 39 | `frontend/services/financeService.ts:41` | FinancePlatformStats |
| 40 | `frontend/services/fuelService.ts:7` | MileageDailyPayload |
| 41 | `frontend/services/fuelService.ts:15` | MileageMonthlyPayload |
| 42 | `frontend/services/orderService.ts:24` | BulkUpsertFailure |
| 43 | `frontend/services/orderService.ts:35` | MonthTarget |
| 44 | `frontend/services/orderService.ts:41` | OrderFilter |
| 45 | `frontend/services/permissionService.ts:24` | PagePermission |
| 46 | `frontend/services/permissionService.ts:24` | PagePermissionRow |
| 47 | `frontend/services/permissionService.ts:24` | PermissionMap |
| 48 | `frontend/services/permissionService.ts:26` | PermissionAction |
| 49 | `frontend/services/residencyFineService.ts:28` | ResidencyFineInput |
| 50 | `frontend/services/salaryService.ts:24` | SalaryRecordPayload |
| 51 | `frontend/services/salaryService.ts:40` | SalaryPaymentResult |
| 52 | `frontend/services/salaryService.ts:51` | SalaryRpcParams |
| 53 | `frontend/services/salaryService.ts:126` | SalaryCalculationResult |
| 54 | `frontend/services/settingsHubService.ts:39` | TradeRegisterSettings |
| 55 | `frontend/services/supabase/types.ts:4562` | Enums |
| 56 | `frontend/services/supabase/types.ts:4579` | CompositeTypes |
| 57 | `frontend/services/vehicleService.ts:45` | VehicleDocumentPayload |
| 58 | `frontend/services/vehicleService.ts:54` | VehicleAssignmentPayload |
| 59 | `frontend/services/vehicleService.ts:65` | VehicleRentalAssignmentPayload |
| 60 | `frontend/services/violationService.ts:18` | ViolationImportResult |
| 61 | `frontend/services/walletService.ts:4` | WalletBalance |
| 62 | `frontend/shared/components/ResponsiveTabBar.tsx:7` | ResponsiveTabOption |
| 63 | `frontend/shared/components/ui/alert-dialog.tsx:38` | AlertDialogTriggerProps |
| 64 | `frontend/shared/components/ui/modal-shell.tsx:44` | ClickableElement |
| 65 | `frontend/shared/components/ui/pagination.tsx:17` | PaginationRangeItem |
| 66 | `frontend/shared/components/ui/pagination.tsx:100` | PaginationProps |
| 67 | `frontend/shared/components/ui/sonner.tsx:39` | ToastId |
| 68 | `frontend/shared/components/ui/sonner.tsx:41` | AppToastOptions |
| 69 | `frontend/shared/components/ui/steps.tsx:15` | StepState |
| 70 | `frontend/shared/context/UndoContext.tsx:5` | UndoAction |
| 71 | `frontend/shared/hooks/useMonthlyActiveEmployeeIds.ts:7` | MonthlyActiveEmployeeIdsResult |
| 72 | `frontend/shared/hooks/usePermissions.ts:188` | PermissionAction |
| 73 | `frontend/shared/lib/nameMatching.ts:6` | NameMatchSuggestion |
| 74 | `frontend/shared/lib/nameMatching.ts:6` | NameMatchingOptions |
| 75 | `frontend/shared/lib/nameMatching.ts:6` | UnmatchedEmployeeName |

<a id="a5"></a>

## A5 — exports متكررة (نفس الحاجة بأكتر من اسم أو في أكتر من مكان) (4)

| # | الاسم | الأماكن |
|---:|---|---|
| 1 | AppRole | frontend/services/authService.ts:38 ، frontend/shared/hooks/usePermissions.ts:192 |
| 2 | BestEmployeeResponse | frontend/services/aiService.ts:21 ، frontend/services/aiService.ts:78 |
| 3 | employeeCitySummary | frontend/modules/employees/components/profile/employeeProfile.utils.ts:8 ، frontend/modules/employees/lib/employeeUtils.ts:37 |
| 4 | getDaysInMonth | frontend/modules/orders/lib/dateMonth.ts:4 ، frontend/modules/orders/lib/shiftsGrid.ts:32 |

<a id="a6"></a>

## A6 — أعضاء كلاسات مش مستخدمة (1)

| # | المكان | الاسم |
|---:|---|---|
| 1 | `frontend/shared/lib/session/sessionManager.ts:106` | resetTimer |

<a id="a7"></a>

## A7 — مشاكل الاعتماديات (8)

ملحوظة: الـ optionalDependencies بتاعة linux موجودة عشان Vercel، فاتأكد قبل ما تشيلها.

| # | النوع | الحزمة | المكان |
|---:|---|---|---|
| 1 | مستخدمة ومش متعرّفة | @tanstack/query-core | server/lib/api-tests/dataApiRetryBudget.test.js:4 |
| 2 | مستخدمة ومش متعرّفة | exceljs | server/lib/telegramFuelImport.js:7 |
| 3 | مستخدمة ومش متعرّفة | express-rate-limit | api/_requestGuard.js:3 |
| 4 | devDependency مش مستخدمة من الـ root | tailwind-merge | package.json:15 |
| 5 | optionalDependency مش مستخدمة | @esbuild/linux-x64 | package.json:53 |
| 6 | optionalDependency مش مستخدمة | @rolldown/binding-linux-x64-gnu | package.json:54 |
| 7 | optionalDependency مش مستخدمة | @rollup/rollup-linux-x64-gnu | package.json:55 |
| 8 | override مش بيطبق على حاجة | postcss-selector-parser | package.json:65 |

<a id="a8"></a>

## A8 — دوال معقدة فوق الحد (441)

المصدر: `fallow health`. الحد: cyclomatic ‏20، cognitive ‏15، الطول 60 سطر، CRAP ‏30. الخطورة من fallow: critical/high/moderate.

| # | المكان | الدالة | cyc | cog | سطور | الخطورة |
|---:|---|---|---|---|---|---|
| 1 | `server/lib/telegramWebhook.js:497` | processTelegramUpdate | 111 | 159 | 419 | critical |
| 2 | `frontend/e2e/ui-review/inPageAudit.ts:37` | inPageAudit | 80 | 111 | 267 | critical |
| 3 | `scripts/ui-audit/source.mjs:19` | splitCodeAndComments | 40 | 92 | 102 | critical |
| 4 | `frontend/services/performanceService.ts:228` | mapRpcToDashboardResponse | 77 | 48 | 182 | critical |
| 5 | `frontend/modules/salaries/components/SalaryRowCells.tsx:66` | SalaryRowCells | 55 | 67 | 219 | critical |
| 6 | `scripts/database/prepush-gate.mjs:554` | printReport | 52 | 49 | 147 | critical |
| 7 | `frontend/modules/salaries/pages/SalariesPage.tsx:81` | Salaries | 26 | 71 | 533 | critical |
| 8 | `frontend/modules/employees/components/add-modal/addEmployee.utils.tsx:209` | buildEmployeeDefaultValues | 59 | 31 | 40 | critical |
| 9 | `frontend/modules/salaries/lib/salaryDomain.ts:482` | buildEmployeeSalaryRow | 49 | 31 | 179 | critical |
| 10 | `scripts/database/schema-only-recovery.mjs:154` | validateSchemaOnlyEvidence | 51 | 27 | 60 | critical |
| 11 | `server/lib/domains/telegram.js:1470` | executeTelegramAction | 38 | 39 | 107 | critical |
| 12 | `frontend/modules/settings/components/UsersAndPermissions.tsx:63` | UsersAndPermissions | 17 | 60 | 621 | critical |
| 13 | `scripts/check-migration-history.mjs:45` | splitSqlStatements | 26 | 49 | 82 | critical |
| 14 | `scripts/database/prepush-ownership.mjs:134` | normalizeSqlCommentsAndWhitespace | 27 | 47 | 94 | critical |
| 15 | `frontend/modules/salaries/components/SalaryTableHeader.tsx:21` | SalaryTableHeader | 34 | 37 | 116 | high |
| 16 | `frontend/modules/settings/pages/SalarySchemesPage.tsx:86` | SalarySchemes | 25 | 45 | 562 | critical |
| 17 | `frontend/modules/vehicles/components/VehicleFormModal.tsx:71` | VehicleFormModal | 35 | 34 | 284 | high |
| 18 | `frontend/modules/alerts/pages/AlertsPage.tsx:73` | Alerts | 14 | 54 | 393 | critical |
| 19 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx:418` | SalarySlipTelegramSendPanel | 22 | 44 | 273 | critical |
| 20 | `frontend/modules/settings/components/ProfileSettingsContent.tsx:77` | ProfileSettingsContent | 27 | 38 | 293 | critical |
| 21 | `frontend/modules/settings/components/TelegramAudiencePanel.tsx:95` | TelegramAudiencePanel | 27 | 38 | 343 | critical |
| 22 | `scripts/database/prepush-ownership.mjs:559` | compareWaslaCatalogs | 27 | 36 | 58 | high |
| 23 | `scripts/database/prepush-ownership.mjs:433` | compareOwnedEntry | 24 | 39 | 50 | critical |
| 24 | `frontend/shared/lib/alertsBuilder.ts:484` | pushPersistedDbAlerts | 33 | 29 | 50 | critical |
| 25 | `frontend/modules/attendance/lib/attendanceDomain.ts:136` | parseAttendanceImportMatrix | 26 | 36 | 85 | high |
| 26 | `frontend/modules/settings/components/TelegramBotSetupDialog.tsx:327` | TelegramBotSetupDialog | 25 | 37 | 300 | critical |
| 27 | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:25` | useSpreadsheetGrid | 7 | 55 | 488 | critical |
| 28 | `frontend/modules/orders/components/TelegramOrdersSendDialog.tsx:183` | TelegramOrdersSendDialog | 26 | 35 | 336 | high |
| 29 | `frontend/services/vehicleReportService.ts:105` | getVehicleReport | 25 | 35 | 178 | high |
| 30 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx:90` | TelegramCampaignsPanel | 20 | 40 | 435 | critical |
| 31 | `scripts/database/prepush-gate-lib.mjs:155` | parseLintOutput | 25 | 34 | 42 | high |
| 32 | `shared/fuelImportCore.js:351` | parseFuelMatrix | 27 | 31 | 185 | high |
| 33 | `scripts/database/drift-baseline.mjs:106` | validateShape | 24 | 34 | 49 | critical |
| 34 | `frontend/shared/components/AppSidebar.tsx:114` | AppSidebar | 22 | 36 | 241 | critical |
| 35 | `frontend/modules/employees/components/EmployeeProfile.tsx:42` | EmployeeProfile | 27 | 29 | 234 | critical |
| 36 | `frontend/modules/orders/components/ShiftsTab.tsx:57` | ShiftsTab | 16 | 40 | 463 | critical |
| 37 | `frontend/modules/employees/components/CommercialRecordsManager.tsx:81` | CommercialRecordsManager | 24 | 31 | 377 | high |
| 38 | `frontend/modules/employees/components/profile/EmployeeBasicDetails.tsx:25` | EmployeeBasicDetails | 25 | 29 | 94 | high |
| 39 | `frontend/modules/maintenance/components/MaintenanceLogsTab.tsx:133` | MaintenanceLogsTab | 20 | 34 | 219 | critical |
| 40 | `frontend/modules/salaries/components/SalaryTable.tsx:91` | SalaryTable | 11 | 43 | 432 | critical |
| 41 | `frontend/shared/components/NotificationCenter.tsx:118` | NotificationCenter | 24 | 29 | 234 | critical |
| 42 | `frontend/modules/salaries/components/SalaryTableCells.tsx:178` | PlatformOrderCell | 25 | 27 | 98 | high |
| 43 | `frontend/modules/attendance/pages/AttendancePage.tsx:81` | handleImportAttendance | 23 | 29 | 109 | critical |
| 44 | `frontend/modules/vehicles/components/VehicleDetailsModal.tsx:46` | VehicleDetailsModal | 21 | 31 | 251 | high |
| 45 | `shared/fuelImportCore.js:374` | <arrow> | 40 | 11 | 38 | critical |
| 46 | `frontend/modules/employees/hooks/useEmployeeTable.ts:214` | <arrow> | 26 | 25 | 28 | critical |
| 47 | `frontend/modules/salaries/components/SalaryTableFooter.tsx:19` | SalaryTableFooter | 25 | 26 | 88 | high |
| 48 | `server/lib/telegramRiderSelfService.js:1729` | resolveRiderRequest | 26 | 24 | 71 | moderate |
| 49 | `frontend/modules/fuel/components/FuelImportDialog.tsx:165` | FuelImportDialog | 18 | 32 | 283 | high |
| 50 | `scripts/database/create-schema-only-evidence.mjs:123` | validateCurrentGate | 30 | 18 | 22 | critical |
| 51 | `frontend/modules/maintenance/components/VehicleReportCard.tsx:77` | VehicleCard | 26 | 22 | 214 | moderate |
| 52 | `frontend/modules/salaries/lib/buildSalarySlipFields.ts:33` | buildSlipFieldsFromRow | 25 | 23 | 108 | moderate |
| 53 | `frontend/modules/salaries/components/PayslipModal.tsx:37` | PayslipModal | 17 | 31 | 169 | critical |
| 54 | `frontend/modules/orders/components/OrdersSpreadsheetToolbar.tsx:79` | OrdersSpreadsheetToolbar | 25 | 22 | 267 | moderate |
| 55 | `frontend/modules/salaries/components/schemes/SchemeFormModal.tsx:59` | SchemeFormModal | 19 | 28 | 313 | high |
| 56 | `frontend/modules/attendance/components/PendingAttendanceRequestsBanner.tsx:89` | PendingAttendanceRequestsBanner | 17 | 30 | 423 | high |
| 57 | `frontend/modules/vehicles/hooks/useMotorcycleFileActions.ts:33` | exportVehicleCell | 30 | 16 | 23 | critical |
| 58 | `scripts/database/create-schema-only-evidence.mjs:193` | buildSchemaOnlyEvidence | 28 | 18 | 64 | critical |
| 59 | `frontend/modules/salaries/components/SalarySlipModal.tsx:27` | SalaryDetailDialog | 23 | 23 | 176 | critical |
| 60 | `scripts/database/prepush-ownership.mjs:484` | compareSemanticNamedSection | 19 | 27 | 59 | high |
| 61 | `frontend/modules/settings/components/CompanySettingsContent.tsx:32` | CompanySettingsContent | 16 | 30 | 171 | high |
| 62 | `frontend/modules/violations/components/ViolationSearchTab.tsx:40` | ViolationSearchTab | 15 | 31 | 306 | high |
| 63 | `frontend/modules/employees/pages/EmployeesPage.tsx:115` | Employees | 5 | 41 | 303 | critical |
| 64 | `scripts/database/create-t4-schema-only-evidence.mjs:82` | assertGate | 28 | 17 | 17 | critical |
| 65 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:115` | exportToExcel | 18 | 27 | 48 | high |
| 66 | `scripts/ui-audit/ui-audit.mjs:165` | printReport | 18 | 27 | 39 | critical |
| 67 | `frontend/modules/maintenance/components/SparePartsTab.tsx:270` | SparePartsTab | 16 | 29 | 308 | critical |
| 68 | `server/lib/domains/dataGateway.js:49` | dataGatewayHandler | 21 | 23 | 41 | moderate |
| 69 | `server/lib/telegram/executive.js:54` | readExecutiveData | 21 | 23 | 64 | critical |
| 70 | `frontend/modules/attendance/components/MonthlyRecord.tsx:185` | MonthlyRecord | 19 | 25 | 350 | high |
| 71 | `frontend/modules/settings/components/TelegramDashboardOverview.tsx:26` | TelegramDashboardOverview | 25 | 18 | 89 | critical |
| 72 | `frontend/modules/employees/components/add-modal/AddEmployeeComponents.tsx:72` | UploadArea | 15 | 28 | 199 | high |
| 73 | `frontend/modules/settings/components/TelegramBotRolesPanel.tsx:357` | renderRoleCard | 24 | 18 | 168 | critical |
| 74 | `frontend/modules/settings/components/PermissionsMatrixTab.tsx:72` | MatrixHeader | 20 | 22 | 83 | critical |
| 75 | `scripts/ui-audit/ui-audit.mjs:43` | parseArgs | 20 | 22 | 25 | critical |
| 76 | `frontend/modules/attendance/lib/attendanceDomain.ts:80` | mapCharToAttendanceStatus | 27 | 14 | 13 | moderate |
| 77 | `frontend/modules/salaries/lib/salaryExcelExport.ts:105` | getBasicRowValue | 27 | 14 | 19 | critical |
| 78 | `frontend/modules/settings/pages/SalarySchemesPage.tsx:442` | <arrow> | 21 | 20 | 139 | critical |
| 79 | `frontend/services/vehicleReportService.ts:251` | <arrow> | 21 | 20 | 31 | critical |
| 80 | `frontend/shared/components/ui/select.tsx:137` | Select | 21 | 20 | 102 | moderate |
| 81 | `frontend/shared/lib/filterUtils.ts:14` | matchesRangeCondition | 20 | 21 | 25 | critical |
| 82 | `frontend/modules/settings/components/UsersManagementTab.tsx:97` | UserTableRow | 18 | 23 | 116 | high |
| 83 | `frontend/shared/components/table/FileActionsMenu.tsx:45` | FileActionsMenu | 15 | 26 | 155 | high |
| 84 | `scripts/database/schema-only-recovery.mjs:101` | validateBackupIdentity | 24 | 16 | 19 | critical |
| 85 | `server/lib/telegram/executive.js:144` | handleExecutiveUpdate | 21 | 19 | 53 | moderate |
| 86 | `frontend/modules/vehicles/components/VehicleFormModal.tsx:103` | onSave | 20 | 20 | 37 | critical |
| 87 | `scripts/database/prepush-ownership.mjs:389` | comparePolicy | 19 | 21 | 43 | high |
| 88 | `frontend/modules/violations/pages/ViolationResolverPage.tsx:33` | ViolationResolverPage | 16 | 24 | 274 | critical |
| 89 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:173` | VehicleReportsTab | 14 | 26 | 426 | high |
| 90 | `frontend/modules/salaries/components/schemes/SchemeFormModal.tsx:236` | <arrow> | 25 | 14 | 94 | critical |
| 91 | `frontend/modules/employees/components/CommercialRecordsManager.tsx:343` | <arrow> | 20 | 19 | 74 | critical |
| 92 | `server/lib/telegram/alerts.js:103` | sendOperationsAlerts | 20 | 19 | 49 | moderate |
| 93 | `server/lib/telegramRiderSelfService.js:1910` | searchRiderForAdmin | 20 | 19 | 75 | moderate |
| 94 | `scripts/database/prepush-gate-lib.mjs:63` | validateMigrationHistory | 18 | 21 | 52 | moderate |
| 95 | `server/lib/telegramRiderSelfService.js:1986` | formatAdminRiderCard | 18 | 21 | 48 | moderate |
| 96 | `frontend/shared/components/ui/date-picker-range.tsx:403` | DateRangePickerPopover | 17 | 22 | 106 | moderate |
| 97 | `scripts/baseline/compare-catalog.mjs:20` | collectDifferences | 16 | 23 | 29 | high |
| 98 | `frontend/modules/violations/hooks/useViolationTable.ts:40` | useViolationTable | 1 | 38 | 659 | high |
| 99 | `frontend/shared/components/table/GlobalTableKeyboardNavigation.tsx:129` | onKeyDown | 20 | 18 | 58 | critical |
| 100 | `frontend/modules/advances/components/AdvanceTransactionsModal.tsx:34` | TransactionsModal | 13 | 25 | 170 | high |
| 101 | `frontend/modules/settings/components/ProjectSettings.tsx:202` | ProjectSettings | 8 | 30 | 371 | high |
| 102 | `scripts/database/deploy-guard.mjs:425` | validateBackupEvidence | 21 | 16 | 38 | moderate |
| 103 | `scripts/database/prepush-pending-attribution.mjs:197` | statementExplains | 18 | 19 | 31 | high |
| 104 | `server/lib/telegram/simulator.js:40` | simulateRider | 18 | 19 | 49 | moderate |
| 105 | `frontend/modules/finance/components/TreasuryTab.tsx:42` | TreasuryTab | 13 | 24 | 353 | moderate |
| 106 | `frontend/modules/violations/components/SendUnpaidViolationsDialog.tsx:85` | SendUnpaidViolationsDialog | 13 | 24 | 329 | moderate |
| 107 | `frontend/modules/employees/components/EmployeeActionsBar.tsx:39` | EmployeeActionsBar | 11 | 26 | 183 | high |
| 108 | `frontend/modules/salaries/hooks/useSalaryTable.ts:49` | getSortValue | 24 | 12 | 45 | critical |
| 109 | `frontend/modules/salaries/components/schemes/SchemeFormModal.tsx:113` | onSave | 19 | 17 | 39 | high |
| 110 | `frontend/modules/salaries/lib/salaryExcelExport.ts:193` | <arrow> | 19 | 17 | 35 | high |
| 111 | `server/lib/telegram/actors.js:133` | verifyTelegramLinkChallenge | 17 | 19 | 81 | moderate |
| 112 | `frontend/modules/apps/pages/AppSettingsPage.tsx:20` | AppSettingsPage | 12 | 24 | 179 | moderate |
| 113 | `frontend/modules/settings/components/TelegramBotRolesPanel.tsx:198` | TelegramBotRolesPanel | 12 | 24 | 395 | moderate |
| 114 | `frontend/modules/orders/components/OrdersGridTable.tsx:67` | OrdersGridTable | 5 | 31 | 305 | high |
| 115 | `server/lib/telegram/delivery.js:20` | buildTelegramDeliveryRow | 21 | 14 | 32 | moderate |
| 116 | `frontend/modules/salaries/components/SalaryTable.tsx:302` | handleTableKeyDown | 18 | 17 | 66 | high |
| 117 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx:428` | <arrow> | 17 | 18 | 66 | high |
| 118 | `frontend/services/dashboardService.ts:282` | getSupervisorPerformance | 16 | 19 | 80 | high |
| 119 | `frontend/modules/apps/components/AppCard.tsx:28` | AppCard | 15 | 20 | 157 | moderate |
| 120 | `frontend/modules/salaries/hooks/useSalaryData.ts:68` | useSalaryData | 13 | 22 | 170 | moderate |
| 121 | `frontend/modules/finance/hooks/useTreasury.ts:17` | useTreasury | 12 | 23 | 168 | moderate |
| 122 | `frontend/services/performanceService.ts:238` | mapEntry | 23 | 11 | 13 | critical |
| 123 | `frontend/modules/salaries/hooks/useSalaryActions.ts:231` | <arrow> | 20 | 14 | 44 | critical |
| 124 | `frontend/modules/dashboard/components/DashboardPerformanceOverviewTab.tsx:137` | DashboardPerformanceOverviewTab | 18 | 16 | 303 | moderate |
| 125 | `frontend/modules/orders/components/BulkDeleteOrdersDialog.tsx:42` | BulkDeleteOrdersDialog | 14 | 20 | 148 | critical |
| 126 | `frontend/modules/maintenance/components/AddMaintenanceModal.tsx:50` | AddMaintenanceModal | 12 | 22 | 328 | moderate |
| 127 | `frontend/modules/orders/hooks/useMonthSummaryTab.ts:22` | useMonthSummaryTab | 5 | 29 | 250 | high |
| 128 | `frontend/modules/salaries/components/SalaryCardsView.tsx:70` | <arrow> | 20 | 13 | 79 | critical |
| 129 | `frontend/modules/violations/hooks/useViolationTable.ts:80` | <arrow> | 18 | 15 | 25 | high |
| 130 | `frontend/modules/salaries/lib/salaryPrintTemplate.ts:50` | buildRowHtml | 17 | 16 | 44 | critical |
| 131 | `scripts/database/prepush-ownership.mjs:544` | classifyPresence | 17 | 16 | 14 | high |
| 132 | `frontend/modules/employees/lib/employeeUtils.ts:149` | <arrow> | 16 | 17 | 26 | high |
| 133 | `frontend/modules/settings/components/TelegramBotSetupDialog.tsx:214` | TelegramTokenField | 14 | 19 | 112 | high |
| 134 | `scripts/ui-audit/engine.mjs:35` | auditSource | 12 | 21 | 43 | moderate |
| 135 | `frontend/shared/components/GlobalSearch.tsx:20` | GlobalSearch | 11 | 22 | 185 | moderate |
| 136 | `frontend/modules/violations/components/ViolationTable.tsx:36` | ViolationTable | 10 | 23 | 198 | moderate |
| 137 | `frontend/app/providers/AuthContext.tsx:61` | AuthProvider | 1 | 32 | 407 | high |
| 138 | `scripts/audit-supabase-usage.mjs:62` | classifyObject | 18 | 14 | 21 | critical |
| 139 | `frontend/modules/violations/hooks/useViolationTable.ts:196` | handleSearch | 17 | 15 | 121 | high |
| 140 | `frontend/modules/dashboard/components/DashboardTargetPacingCard.tsx:130` | DashboardTargetPacingCard | 15 | 17 | 175 | moderate |
| 141 | `frontend/services/orderService.ts:420` | replaceMonthData | 15 | 17 | 51 | high |
| 142 | `frontend/services/leaveService.ts:129` | extractLeaveAndTicketMaps | 14 | 18 | 34 | high |
| 143 | `scripts/check-migration-history.mjs:316` | evaluateBaselineChanges | 13 | 19 | 45 | moderate |
| 144 | `scripts/database/prepush-ownership.mjs:229` | splitSqlList | 13 | 19 | 27 | moderate |
| 145 | `frontend/modules/violations/components/ViolationReviewQueue.tsx:50` | ViolationReviewQueue | 11 | 21 | 228 | moderate |
| 146 | `frontend/services/performanceService.ts:288` | ordersByApp | 21 | 10 | 12 | critical |
| 147 | `frontend/modules/finance/components/TreasuryLedgerTable.tsx:27` | TreasuryLedgerRow | 18 | 13 | 77 | high |
| 148 | `frontend/modules/attendance/components/PendingAttendanceRequestsBanner.tsx:331` | <arrow> | 16 | 15 | 98 | high |
| 149 | `frontend/modules/vehicles/components/VehicleFormModal.tsx:48` | buildDefaultValues | 16 | 15 | 22 | high |
| 150 | `frontend/modules/violations/components/ViolationReviewQueue.tsx:230` | <arrow> | 16 | 15 | 27 | high |
| 151 | `frontend/modules/violations/components/ViolationTable.tsx:170` | <arrow> | 16 | 15 | 41 | high |
| 152 | `frontend/modules/employees/lib/employeeArabicTemplateImport.ts:251` | buildPayload | 15 | 16 | 53 | high |
| 153 | `server/lib/telegramRiderSelfService.js:231` | documentUpdateAction | 15 | 16 | 21 | high |
| 154 | `server/lib/domains/telegramSalarySlips.js:120` | readSlipCandidates | 14 | 17 | 30 | high |
| 155 | `frontend/shared/lib/xlsx.ts:108` | worksheetToMatrix | 13 | 18 | 36 | moderate |
| 156 | `scripts/check-migration-history.mjs:128` | findMatchingParenthesis | 11 | 20 | 27 | moderate |
| 157 | `scripts/database/prepush-pending-attribution.mjs:91` | stripSqlNoise | 10 | 21 | 40 | moderate |
| 158 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:299` | TelegramRequestsTable | 6 | 25 | 184 | high |
| 159 | `frontend/modules/salaries/components/SalaryActionsBar.tsx:68` | SalaryActionsBar | 2 | 29 | 156 | high |
| 160 | `scripts/database/pending-conflict-allowance.mjs:71` | matchesExactAllowance | 18 | 12 | 27 | high |
| 161 | `scripts/database/deploy-guard.mjs:606` | processViolation | 17 | 13 | 15 | high |
| 162 | `scripts/database/prepush-ownership.mjs:81` | ownershipForEntry | 16 | 14 | 13 | high |
| 163 | `frontend/modules/settings/components/TelegramBotSetupDialog.tsx:138` | TelegramConnectionStatusPanel | 15 | 15 | 52 | high |
| 164 | `frontend/shared/components/ui/steps.tsx:105` | StepsItem | 14 | 16 | 68 | moderate |
| 165 | `scripts/database/deploy-guard.mjs:565` | npxSupabaseArgs | 14 | 16 | 21 | high |
| 166 | `frontend/modules/salaries/lib/salaryUtils.ts:111` | getPlatformActivitySummary | 13 | 17 | 20 | moderate |
| 167 | `frontend/modules/salaries/lib/salaryUtils.ts:132` | getPlatformActivityCompactSummary | 13 | 17 | 20 | moderate |
| 168 | `api/_sharedPermits.js:38` | takePermit | 12 | 18 | 18 | moderate |
| 169 | `frontend/modules/employees/components/tiers/TierFormDialog.tsx:40` | TierFormDialog | 12 | 18 | 114 | moderate |
| 170 | `frontend/modules/violations/components/RentalViolationChargesTab.tsx:65` | RentalViolationChargesTab | 12 | 18 | 225 | moderate |
| 171 | `server/lib/domains/telegramSalarySlips.js:346` | sendSlipToEmployee | 12 | 18 | 77 | moderate |
| 172 | `frontend/modules/advances/components/AdvanceTable.tsx:43` | AdvanceTable | 10 | 20 | 151 | moderate |
| 173 | `frontend/modules/settings/components/TelegramRiderSimulatorPanel.tsx:31` | TelegramRiderSimulatorPanel | 10 | 20 | 49 | moderate |
| 174 | `frontend/modules/settings/components/TelegramSentHistoryPanel.tsx:91` | TelegramSentHistoryPanel | 9 | 21 | 78 | moderate |
| 175 | `frontend/modules/apps/hooks/useAppsPage.ts:18` | useAppsPage | 7 | 23 | 205 | moderate |
| 176 | `frontend/modules/maintenance/components/InvoicesWorkspaceTab.tsx:32` | InvoicesWorkspaceTab | 7 | 23 | 240 | moderate |
| 177 | `frontend/modules/advances/pages/AdvancesPage.tsx:68` | Advances | 4 | 26 | 240 | high |
| 178 | `scripts/database/create-schema-only-evidence.mjs:76` | collectBackupArtifacts | 18 | 11 | 45 | critical |
| 179 | `frontend/modules/maintenance/components/MaintenanceLogsTab.tsx:43` | LogCard | 16 | 13 | 89 | critical |
| 180 | `frontend/modules/orders/components/MonthSummaryStats.tsx:70` | <arrow> | 15 | 14 | 103 | high |
| 181 | `frontend/modules/dashboard/components/DashboardPerformanceAlertsRadar.tsx:90` | <arrow> | 14 | 15 | 70 | high |
| 182 | `frontend/modules/dashboard/lib/aiInsightsEngine.ts:108` | buildInsights | 14 | 15 | 109 | high |
| 183 | `frontend/modules/employees/lib/employeeArabicTemplateImport.ts:92` | parseEnumValue | 14 | 15 | 10 | high |
| 184 | `scripts/database/prepush-gate.mjs:351` | verifyDrift | 14 | 15 | 105 | high |
| 185 | `scripts/ui-audit/ui-audit.mjs:137` | applyBaseline | 14 | 15 | 20 | critical |
| 186 | `frontend/shared/components/ui/resizable-textarea.tsx:24` | ResizableTextarea | 12 | 17 | 77 | moderate |
| 187 | `scripts/ui-audit/source.mjs:163` | readJsxOpeningTag | 12 | 17 | 17 | moderate |
| 188 | `server/lib/telegram/operations.js:61` | readOperationsData | 12 | 17 | 51 | moderate |
| 189 | `frontend/modules/auth/hooks/useLoginForm.ts:103` | useLoginForm | 9 | 20 | 87 | moderate |
| 190 | `frontend/modules/attendance/components/BulkAttendanceDialog.tsx:35` | BulkAttendanceDialog | 8 | 21 | 190 | moderate |
| 191 | `frontend/modules/salaries/components/SalarySlipTemplateEditor.tsx:81` | SalarySlipTemplateEditor | 7 | 22 | 366 | moderate |
| 192 | `frontend/modules/fuel/hooks/useFuelPage.ts:40` | useFuelPage | 2 | 27 | 310 | high |
| 193 | `frontend/shared/components/ui/date-picker-range.tsx:253` | <arrow> | 19 | 9 | 35 | high |
| 194 | `frontend/modules/finance/components/TreasuryTab.tsx:96` | handleConfirmEdit | 15 | 13 | 25 | high |
| 195 | `frontend/modules/finance/components/TreasuryTab.tsx:122` | handleAddTransaction | 15 | 13 | 30 | high |
| 196 | `frontend/modules/salaries/components/WpsExportDialog.tsx:36` | WpsExportDialog | 15 | 13 | 108 | critical |
| 197 | `scripts/database/deploy-guard.mjs:365` | verifyRestoreArtifact | 15 | 13 | 28 | high |
| 198 | `frontend/modules/apps/pages/AppsPage.tsx:30` | AppRemovalDialog | 14 | 14 | 55 | high |
| 199 | `frontend/modules/attendance/components/MonthlyRecord.tsx:108` | CellEditorDialog | 12 | 16 | 74 | moderate |
| 200 | `frontend/modules/orders/components/DailyAppReportTab.tsx:156` | <arrow> | 12 | 16 | 52 | critical |
| 201 | `frontend/modules/settings/components/AppWorkTypeSettings.tsx:37` | AppWorkTypeSettings | 12 | 16 | 173 | moderate |
| 202 | `server/lib/telegramRiderSelfService.js:1183` | notifyCheckInAdmin | 11 | 17 | 40 | moderate |
| 203 | `frontend/modules/vehicles/pages/VehicleAssignmentPage.tsx:58` | VehicleAssignment | 5 | 23 | 284 | moderate |
| 204 | `frontend/modules/salaries/lib/salaryDomain.ts:181` | <arrow> | 14 | 13 | 21 | high |
| 205 | `frontend/modules/apps/pages/AppsPage.tsx:86` | AppsPage | 13 | 14 | 138 | moderate |
| 206 | `frontend/modules/settings/pages/SalarySchemesPage.tsx:105` | queryFn | 13 | 14 | 34 | moderate |
| 207 | `frontend/modules/salaries/lib/salaryExcelImport.ts:167` | parseSalaryImportWorkbook | 12 | 15 | 46 | critical |
| 208 | `frontend/modules/violations/components/ViolationImportDialog.tsx:72` | ViolationImportDialog | 12 | 15 | 241 | critical |
| 209 | `frontend/services/treasuryService.ts:153` | getAccountBalances | 12 | 15 | 40 | moderate |
| 210 | `frontend/services/attendanceService.ts:36` | getDailyAttendanceBase | 11 | 16 | 57 | moderate |
| 211 | `server/lib/api-tests/_lib.test.js:34` | loadSetCors | 11 | 16 | 45 | moderate |
| 212 | `frontend/modules/alerts/components/AlertsPageSections.tsx:200` | AlertsListContent | 8 | 19 | 74 | moderate |
| 213 | `frontend/modules/orders/components/OrdersSummaryTable.tsx:190` | OrdersSummaryTable | 6 | 21 | 200 | moderate |
| 214 | `frontend/modules/salaries/components/OrderDetailsModal.tsx:94` | <arrow> | 18 | 8 | 42 | high |
| 215 | `frontend/modules/finance/components/FinanceInsights.tsx:6` | PlatformProfitCard | 14 | 12 | 63 | high |
| 216 | `frontend/modules/maintenance/components/SparePartsTab.tsx:462` | <arrow> | 14 | 12 | 72 | critical |
| 217 | `frontend/services/dashboardService.ts:367` | getAdditionalMetrics | 14 | 12 | 36 | high |
| 218 | `frontend/modules/settings/components/UsersAndPermissions.tsx:433` | saveEditUser | 13 | 13 | 64 | moderate |
| 219 | `frontend/services/salaryService.ts:514` | getMonthRecordsForSalaryContext | 13 | 13 | 66 | moderate |
| 220 | `scripts/database/deploy-guard.mjs:293` | verifyArtifact | 13 | 13 | 17 | moderate |
| 221 | `frontend/modules/employees/hooks/useEmployeeImport.ts:55` | runImportFile | 12 | 14 | 79 | moderate |
| 222 | `frontend/shared/components/sidebar/SidebarNav.tsx:38` | SidebarNavLink | 12 | 14 | 58 | moderate |
| 223 | `frontend/modules/dashboard/components/RiderProfilePerformanceCard.tsx:151` | RiderProfilePerformanceCard | 11 | 15 | 228 | critical |
| 224 | `frontend/modules/finance/hooks/useFinance.ts:10` | useFinance | 10 | 16 | 98 | moderate |
| 225 | `frontend/modules/alerts/components/AlertWorkflowDialog.tsx:49` | AlertWorkflowDialog | 9 | 17 | 134 | moderate |
| 226 | `server/lib/domains/telegram.js:568` | readTelegramAudienceRows | 9 | 17 | 30 | moderate |
| 227 | `frontend/modules/advances/hooks/useAdvanceTable.ts:88` | <arrow> | 14 | 11 | 23 | high |
| 228 | `frontend/modules/attendance/components/PendingAttendanceRequestsBanner.tsx:175` | handleApproveAll | 13 | 12 | 49 | moderate |
| 229 | `frontend/modules/salaries/hooks/useSalaryPersistence.ts:425` | approveAllUnlocked | 12 | 13 | 164 | moderate |
| 230 | `frontend/shared/components/ui/date-picker-range.tsx:328` | commit | 12 | 13 | 17 | moderate |
| 231 | `frontend/modules/maintenance/components/SparePartsTab.tsx:76` | PurchaseModal | 11 | 14 | 191 | critical |
| 232 | `frontend/e2e/ui-review/inPageAudit.ts:85` | selectorOf | 10 | 15 | 17 | moderate |
| 233 | `server/lib/domains/telegramSalarySlips.js:166` | readDeliveryRows | 10 | 15 | 22 | moderate |
| 234 | `frontend/services/ordersSpreadsheetService.ts:18` | getEmployeesWithAssignments | 9 | 16 | 37 | moderate |
| 235 | `scripts/database/prepush-pending-attribution.mjs:238` | attributePendingDifferences | 9 | 16 | 70 | moderate |
| 236 | `frontend/modules/fuel/types/fuel.types.ts:136` | <arrow> | 17 | 7 | 14 | high |
| 237 | `scripts/database/deploy-guard.mjs:594` | runSupabaseViolation | 17 | 7 | 11 | high |
| 238 | `frontend/modules/settings/components/ProfileSettingsContent.tsx:117` | <arrow> | 15 | 9 | 15 | high |
| 239 | `frontend/e2e/ui-review/inPageAudit.ts:275` | nameOf | 14 | 10 | 18 | high |
| 240 | `frontend/modules/employees/components/EmployeePageDialogs.tsx:34` | EmployeePageDialogs | 14 | 10 | 89 | critical |
| 241 | `frontend/modules/orders/components/OrdersImportHistorySummary.tsx:96` | <arrow> | 14 | 10 | 83 | high |
| 242 | `frontend/modules/orders/components/OrdersGridTable.tsx:182` | <arrow> | 13 | 11 | 154 | moderate |
| 243 | `frontend/shared/components/ErrorBoundary.tsx:15` | extractCauseMessage | 13 | 11 | 22 | critical |
| 244 | `server/lib/domains/telegramCampaigns.js:225` | sendCampaign | 13 | 11 | 60 | moderate |
| 245 | `frontend/modules/maintenance/components/SparePartsTab.tsx:112` | handleSave | 12 | 12 | 35 | critical |
| 246 | `frontend/services/attendanceService.ts:214` | getMonthlyEmployeesAndAttendance | 12 | 12 | 56 | moderate |
| 247 | `frontend/services/fuelService.ts:193` | upsertDailyMileage | 12 | 12 | 28 | moderate |
| 248 | `server/lib/domains/telegramCampaigns.js:83` | createCampaign | 12 | 12 | 38 | moderate |
| 249 | `shared/fuelImportCore.js:466` | <arrow> | 12 | 12 | 61 | moderate |
| 250 | `frontend/modules/orders/components/OrdersSummaryTable.tsx:157` | resolveEmployeeTarget | 11 | 13 | 32 | moderate |
| 251 | `frontend/shared/lib/alertsBuilder.ts:398` | pushVehicleExpiryAlerts | 10 | 14 | 42 | moderate |
| 252 | `frontend/modules/orders/lib/shiftsGrid.ts:36` | parseCellToAttendance | 15 | 8 | 7 | critical |
| 253 | `frontend/modules/salaries/components/SalaryTable.tsx:242` | <arrow> | 15 | 8 | 35 | high |
| 254 | `frontend/modules/violations/hooks/useViolationTable.ts:293` | rows | 14 | 9 | 20 | high |
| 255 | `frontend/shared/lib/logger.ts:58` | track | 14 | 9 | 36 | high |
| 256 | `scripts/database/deploy-production.mjs:94` | buildMigrationBatchSnapshot | 14 | 9 | 20 | high |
| 257 | `scripts/database/schema-only-recovery.mjs:133` | validateRestore | 14 | 9 | 12 | high |
| 258 | `frontend/modules/employees/components/add-modal/useEmployeeDocumentUploads.ts:57` | <arrow> | 12 | 11 | 16 | moderate |
| 259 | `frontend/modules/violations/lib/violationImport.test.ts:15` | row | 12 | 11 | 13 | moderate |
| 260 | `frontend/shared/components/table/GlobalTableKeyboardNavigation.tsx:63` | shouldIgnoreKeyNavigation | 12 | 11 | 11 | moderate |
| 261 | `server/lib/telegram/management.js:471` | walk | 11 | 12 | 23 | moderate |
| 262 | `frontend/services/dashboardService.ts:30` | getOverviewRpc | 10 | 13 | 40 | moderate |
| 263 | `frontend/modules/employees/components/EmployeeKPIs.tsx:20` | EmployeeKPIs | 9 | 14 | 230 | high |
| 264 | `frontend/modules/orders/lib/shiftsGrid.ts:48` | processImportRows | 9 | 14 | 32 | high |
| 265 | `frontend/modules/fuel/pages/FuelPage.tsx:124` | FuelPageTopToolbar | 6 | 17 | 104 | moderate |
| 266 | `frontend/modules/settings/components/ActivityLogContent.tsx:52` | ActivityLogContent | 4 | 19 | 253 | moderate |
| 267 | `frontend/modules/salaries/lib/salaryExcelExport.ts:251` | getBasicTotalValue | 21 | 1 | 28 | critical |
| 268 | `frontend/modules/leaves/components/LeaveRequestsTable.tsx:119` | render | 13 | 9 | 98 | critical |
| 269 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:111` | <arrow> | 13 | 9 | 56 | moderate |
| 270 | `frontend/modules/salaries/components/SalaryTable.tsx:36` | handleZoomShortcut | 13 | 9 | 23 | moderate |
| 271 | `frontend/modules/violations/hooks/useViolationTable.ts:484` | handleConvertToAdvance | 12 | 10 | 89 | moderate |
| 272 | `server/lib/domains/telegram.js:226` | updateTelegramSettings | 12 | 10 | 29 | moderate |
| 273 | `server/lib/telegramFuelImport.test.js:57` | applyFilter | 12 | 10 | 16 | moderate |
| 274 | `frontend/modules/maintenance/components/AddMaintenanceModal.tsx:127` | handleSave | 11 | 11 | 56 | moderate |
| 275 | `frontend/shared/components/AppUserMenu.tsx:69` | AppUserMenu | 11 | 11 | 64 | critical |
| 276 | `scripts/database/prepush-ownership.mjs:352` | semanticSignature | 11 | 11 | 32 | moderate |
| 277 | `frontend/modules/alerts/components/AlertsPageSections.tsx:50` | AlertsFiltersBar | 4 | 18 | 103 | moderate |
| 278 | `frontend/modules/finance/pages/FinancePage.tsx:29` | FinancePage | 4 | 18 | 240 | moderate |
| 279 | `frontend/services/maintenanceService.ts:172` | <arrow> | 16 | 5 | 12 | high |
| 280 | `frontend/modules/settings/components/UsersAndPermissions.tsx:255` | updateRole | 12 | 9 | 32 | moderate |
| 281 | `frontend/services/appService.ts:106` | getAppDependencies | 12 | 9 | 21 | moderate |
| 282 | `frontend/modules/dashboard/components/DashboardTargetPacingCard.tsx:34` | calculatePacingTimeline | 11 | 10 | 36 | moderate |
| 283 | `frontend/modules/dashboard/lib/performanceEngine.ts:293` | <arrow> | 11 | 10 | 38 | moderate |
| 284 | `frontend/modules/employees/hooks/useTierRowEditor.ts:154` | saveNew | 11 | 10 | 36 | moderate |
| 285 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:105` | RequestDetailsCell | 11 | 10 | 54 | moderate |
| 286 | `frontend/modules/settings/components/UsersAndPermissions.tsx:175` | loadMatrix | 11 | 10 | 19 | moderate |
| 287 | `frontend/modules/vehicles/hooks/useMotorcycleFileActions.ts:105` | importFile | 11 | 10 | 40 | moderate |
| 288 | `frontend/services/maintenanceService.ts:132` | isMissingFleetMaintenanceSchemaError | 11 | 10 | 21 | moderate |
| 289 | `frontend/services/serviceError.ts:20` | sanitizePostgresMessage | 11 | 10 | 26 | moderate |
| 290 | `scripts/database/drift-baseline.mjs:88` | validateMetadata | 11 | 10 | 17 | moderate |
| 291 | `scripts/ui-audit/ui-audit.mjs:205` | main | 11 | 10 | 31 | critical |
| 292 | `server/lib/domains/admin.js:18` | handleCreateUser | 11 | 10 | 32 | moderate |
| 293 | `frontend/modules/employees/components/EmployeeKPIs.tsx:375` | SponsorshipBar | 10 | 11 | 24 | critical |
| 294 | `frontend/modules/violations/lib/violationImport.ts:224` | classifyViolationRow | 10 | 11 | 33 | moderate |
| 295 | `server/lib/telegramFuelImport.js:53` | parseImportCommandText | 10 | 11 | 26 | moderate |
| 296 | `frontend/modules/employees/components/tiers/TierEditableTable.tsx:141` | TierEditableTable | 5 | 16 | 170 | moderate |
| 297 | `frontend/modules/maintenance/components/InvoiceUploadModal.tsx:30` | InvoiceUploadModal | 5 | 16 | 257 | moderate |
| 298 | `frontend/modules/leaves/components/LeaveRequestDialog.tsx:63` | LeaveRequestDialog | 3 | 18 | 234 | moderate |
| 299 | `frontend/modules/advances/hooks/useAdvanceTable.ts:115` | result | 12 | 8 | 10 | moderate |
| 300 | `scripts/database/create-schema-only-evidence.mjs:291` | createSchemaOnlyEvidence | 12 | 8 | 54 | critical |
| 301 | `api/_aiTools.js:260` | _toolOrdersSummary | 11 | 9 | 20 | moderate |
| 302 | `frontend/e2e/ui-review/inPageAudit.ts:73` | isVisible | 11 | 9 | 11 | moderate |
| 303 | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts:402` | handleBulkDelete | 11 | 9 | 27 | moderate |
| 304 | `frontend/modules/orders/lib/import/listStrategy.ts:29` | processRow | 11 | 9 | 61 | moderate |
| 305 | `frontend/modules/salaries/lib/salaryDomain.ts:310` | <arrow> | 11 | 9 | 9 | moderate |
| 306 | `frontend/services/performanceService.ts:303` | alerts | 11 | 9 | 12 | moderate |
| 307 | `scripts/database/deploy-production.mjs:162` | verifyBackupEvidence | 11 | 9 | 42 | moderate |
| 308 | `server/lib/telegramWebhook.js:421` | replyToLinkedRider | 11 | 9 | 47 | moderate |
| 309 | `scripts/profile-login.mjs:15` | server | 10 | 10 | 18 | critical |
| 310 | `frontend/modules/employees/components/profile/EmployeeProfileOverview.tsx:113` | EmployeeProfileOverview | 8 | 12 | 85 | high |
| 311 | `frontend/modules/salaries/hooks/useSalaryPersistence.ts:120` | useSalaryPersistence | 1 | 19 | 548 | moderate |
| 312 | `frontend/modules/fuel/hooks/useFuelPage.ts:295` | saveMetricCell | 12 | 7 | 21 | moderate |
| 313 | `frontend/modules/vehicles/pages/VehicleAssignmentPage.tsx:114` | filtered | 12 | 7 | 13 | critical |
| 314 | `frontend/app/providers/AuthContext.tsx:196` | task | 11 | 8 | 34 | moderate |
| 315 | `frontend/modules/orders/lib/spreadsheetFileOps.ts:433` | <arrow> | 11 | 8 | 28 | moderate |
| 316 | `frontend/modules/violations/lib/violationImport.ts:172` | <arrow> | 11 | 8 | 47 | moderate |
| 317 | `scripts/database/deploy-production.mjs:205` | verifyRiskControls | 11 | 8 | 36 | moderate |
| 318 | `frontend/modules/dashboard/lib/performanceEngine.ts:333` | calculateTargetProjections | 10 | 9 | 39 | moderate |
| 319 | `frontend/modules/salaries/components/SalarySlipTemplateEditor.tsx:139` | handleSave | 10 | 9 | 44 | moderate |
| 320 | `frontend/modules/salaries/lib/salaryDomain.ts:734` | readLocalSalaryDraftMap | 10 | 9 | 20 | moderate |
| 321 | `frontend/modules/salaries/lib/wpsExport.ts:111` | toWpsRow | 10 | 9 | 34 | moderate |
| 322 | `frontend/modules/settings/components/TelegramSentHistoryPanel.tsx:102` | requestFilters | 10 | 9 | 11 | moderate |
| 323 | `frontend/services/dashboardService.ts:405` | getKPIs | 10 | 9 | 25 | moderate |
| 324 | `frontend/services/orderService.ts:266` | getMonthPaged | 10 | 9 | 45 | moderate |
| 325 | `frontend/services/salaryService.ts:265` | calculateTierSalary | 10 | 9 | 27 | moderate |
| 326 | `frontend/services/settingsHubService.ts:199` | getAuditLogsForExport | 10 | 9 | 37 | moderate |
| 327 | `frontend/shared/components/sidebar/useMobileDrawer.ts:74` | onKeyDown | 10 | 9 | 16 | moderate |
| 328 | `frontend/shared/hooks/use-toast.ts:11` | nodeToText | 10 | 9 | 12 | moderate |
| 329 | `frontend/shared/lib/filterUtils.ts:46` | <arrow> | 10 | 9 | 17 | moderate |
| 330 | `frontend/shared/lib/sortTableIndicators.ts:48` | <arrow> | 10 | 9 | 13 | moderate |
| 331 | `scripts/database/deploy-guard.mjs:177` | updateFinding | 10 | 9 | 18 | moderate |
| 332 | `scripts/database/validate-backup-restore.mjs:62` | validatedManifest | 10 | 9 | 16 | moderate |
| 333 | `server/lib/domains/telegram.js:922` | executeViolationNoticeBatch | 10 | 9 | 46 | moderate |
| 334 | `frontend/modules/violations/components/ViolationImportDialog.tsx:113` | handleFile | 9 | 10 | 50 | high |
| 335 | `frontend/modules/advances/pages/AdvancesPage.tsx:341` | AdvancePageDialogs | 2 | 17 | 66 | moderate |
| 336 | `server/lib/domains/ai.js:22` | classifyAiUpstreamError | 13 | 5 | 16 | moderate |
| 337 | `server/lib/domains/telegram.js:1128` | getTelegramDashboardStats | 13 | 5 | 26 | moderate |
| 338 | `frontend/modules/vehicles/pages/VehicleAssignmentPage.tsx:157` | rows | 11 | 7 | 9 | critical |
| 339 | `api/_requestGuard.js:98` | guard | 10 | 8 | 27 | moderate |
| 340 | `frontend/modules/settings/components/CompanySettingsContent.tsx:59` | <arrow> | 10 | 8 | 13 | moderate |
| 341 | `frontend/modules/violations/components/ViolationReviewQueue.tsx:178` | <arrow> | 10 | 8 | 8 | moderate |
| 342 | `frontend/modules/violations/components/ViolationSearchTab.tsx:272` | <arrow> | 10 | 8 | 56 | moderate |
| 343 | `frontend/shared/components/PresenceAvatars.tsx:25` | <arrow> | 9 | 9 | 24 | high |
| 344 | `frontend/modules/orders/components/ShiftsTabWrapper.tsx:21` | ShiftsTabWrapper | 2 | 16 | 131 | moderate |
| 345 | `frontend/modules/apps/lib/appsModel.ts:160` | <arrow> | 12 | 5 | 17 | moderate |
| 346 | `scripts/database/deploy-production.mjs:139` | replaySchemaOnlyRestore | 12 | 5 | 22 | moderate |
| 347 | `frontend/modules/alerts/pages/AlertsPage.tsx:176` | handleResolve | 11 | 6 | 37 | moderate |
| 348 | `frontend/modules/salaries/lib/salaryExcelExport.ts:125` | getComputedRowValue | 11 | 6 | 10 | moderate |
| 349 | `frontend/modules/fuel/components/FuelSummaryTable.tsx:122` | <arrow> | 10 | 7 | 20 | moderate |
| 350 | `frontend/shared/hooks/useSafeAction.ts:70` | run | 10 | 7 | 18 | moderate |
| 351 | `server/lib/telegram/executive.js:119` | deliverExecutiveMessage | 10 | 7 | 24 | moderate |
| 352 | `server/lib/telegramRiderSelfService.js:265` | checkInAction | 10 | 7 | 19 | moderate |
| 353 | `frontend/modules/salaries/lib/salaryExcelImport.ts:142` | formatPayload | 9 | 8 | 15 | high |
| 354 | `frontend/modules/orders/components/DailyAppReportTab.tsx:15` | DailyAppReportTab | 7 | 10 | 214 | high |
| 355 | `frontend/shared/components/AppLayout.tsx:32` | AppLayoutInner | 7 | 10 | 102 | high |
| 356 | `frontend/shared/hooks/usePagePresence.ts:77` | usePagePresence | 7 | 10 | 92 | high |
| 357 | `frontend/modules/alerts/lib/alertsViewModel.ts:262` | <arrow> | 11 | 5 | 10 | moderate |
| 358 | `scripts/baseline/compare-catalog.mjs:6` | readCatalog | 10 | 6 | 13 | moderate |
| 359 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx:194` | describeSendResultRow | 9 | 7 | 9 | high |
| 360 | `frontend/modules/salaries/hooks/useWpsExport.ts:124` | downloadWps | 8 | 8 | 29 | high |
| 361 | `frontend/modules/employees/hooks/useEmployeeTierPageData.ts:16` | useEmployeeTierPageData | 7 | 9 | 39 | high |
| 362 | `frontend/modules/auth/pages/LoginPage.tsx:73` | PasswordField | 6 | 10 | 59 | moderate |
| 363 | `frontend/modules/leaves/components/OpeningBalanceImport.tsx:44` | OpeningBalanceImport | 6 | 10 | 240 | moderate |
| 364 | `frontend/modules/maintenance/pages/MaintenancePage.tsx:23` | MaintenancePage | 6 | 10 | 56 | moderate |
| 365 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx:348` | RecipientSelector | 6 | 10 | 49 | moderate |
| 366 | `api/_sharedPermits.js:22` | <arrow> | 11 | 4 | 13 | moderate |
| 367 | `frontend/services/leaveService.ts:182` | balances | 10 | 5 | 16 | moderate |
| 368 | `frontend/shared/lib/alertsBuilder.ts:170` | getResidencyRenewalCost | 10 | 5 | 31 | moderate |
| 369 | `scripts/database/pending-conflict-allowance.mjs:17` | reviewedPendingConflicts | 10 | 5 | 17 | moderate |
| 370 | `frontend/modules/orders/components/ShiftsTab.tsx:375` | <arrow> | 7 | 8 | 56 | high |
| 371 | `frontend/modules/alerts/lib/alertsViewModel.ts:219` | matchesTypeFilter | 10 | 4 | 10 | moderate |
| 372 | `server/lib/domains/telegram.js:216` | publicTelegramSettings | 10 | 4 | 9 | moderate |
| 373 | `frontend/modules/salaries/lib/salaryExcelImport.ts:66` | parseApproved | 9 | 5 | 12 | high |
| 374 | `scripts/database/create-t4-schema-only-evidence.mjs:237` | createT4SchemaOnlyEvidence | 8 | 6 | 24 | high |
| 375 | `frontend/modules/orders/lib/shiftsGrid.ts:119` | buildGridFromShifts | 6 | 8 | 15 | moderate |
| 376 | `scripts/database/acl-remediation.test.mjs:47` | tableGrantMap | 6 | 8 | 15 | moderate |
| 377 | `frontend/shared/hooks/usePagePresence.ts:52` | collectPresenceState | 5 | 9 | 24 | moderate |
| 378 | `frontend/modules/salaries/components/SalarySlipModal.tsx:80` | <arrow> | 8 | 5 | 19 | high |
| 379 | `frontend/modules/salaries/components/SalarySlipModal.tsx:165` | <arrow> | 8 | 5 | 15 | high |
| 380 | `scripts/database/approve-drift-baseline.mjs:67` | main | 7 | 6 | 41 | high |
| 381 | `scripts/database/review-drift-baseline.mjs:87` | executeBaselineReview | 7 | 6 | 15 | high |
| 382 | `frontend/modules/vehicles/components/AssignmentRecordModals.tsx:15` | ReturnModal | 6 | 7 | 64 | moderate |
| 383 | `frontend/shared/components/AppUserMenu.tsx:34` | UserAvatar | 6 | 7 | 34 | moderate |
| 384 | `scripts/ui-audit/ui-audit.mjs:78` | walk | 5 | 8 | 10 | moderate |
| 385 | `frontend/modules/salaries/hooks/useSalaryActions.ts:97` | buildGroupedMetrics | 8 | 4 | 24 | high |
| 386 | `frontend/modules/salaries/hooks/useWpsExport.ts:36` | toEstablishment | 8 | 4 | 8 | high |
| 387 | `frontend/shared/hooks/usePagePresence.ts:152` | trackRow | 8 | 4 | 12 | high |
| 388 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx:222` | <arrow> | 7 | 5 | 9 | high |
| 389 | `frontend/modules/salaries/lib/salaryExcelImport.ts:79` | parseMappedCell | 7 | 5 | 21 | high |
| 390 | `frontend/modules/maintenance/components/SparePartsTab.tsx:92` | <arrow> | 6 | 6 | 16 | moderate |
| 391 | `frontend/modules/orders/components/ShiftsTab.tsx:181` | handleImportFile | 6 | 6 | 26 | moderate |
| 392 | `frontend/modules/salaries/lib/salaryExcelImport.ts:123` | parseRawRow | 6 | 6 | 11 | moderate |
| 393 | `scripts/system-audit.mjs:28` | getPythonCommand | 6 | 6 | 18 | moderate |
| 394 | `frontend/modules/vehicles/components/AssignmentRecordModals.tsx:86` | EditStartDateModal | 5 | 7 | 59 | moderate |
| 395 | `frontend/modules/employees/components/EmployeeKPIs.tsx:315` | AlertCard | 6 | 5 | 25 | moderate |
| 396 | `frontend/modules/leaves/components/OpeningBalanceImport.tsx:122` | handleFile | 6 | 5 | 41 | moderate |
| 397 | `frontend/modules/violations/components/ViolationImportDialog.tsx:184` | confirmImport | 6 | 5 | 32 | moderate |
| 398 | `scripts/database/create-schema-only-evidence.mjs:155` | readApprovedBaseline | 6 | 5 | 12 | moderate |
| 399 | `frontend/modules/employees/components/AddEmployeeModal.tsx:308` | NextButton | 5 | 6 | 21 | moderate |
| 400 | `frontend/modules/orders/lib/shiftsGrid.ts:135` | gridToShiftRows | 5 | 6 | 22 | moderate |
| 401 | `frontend/shared/components/ThemeToggle.tsx:16` | ThemeToggle | 5 | 6 | 42 | moderate |
| 402 | `scripts/database/acl-remediation.test.mjs:63` | test("intended ACL matrix is complete, least-p...") | 5 | 6 | 39 | moderate |
| 403 | `frontend/shared/hooks/usePagePresence.ts:91` | <arrow> | 7 | 3 | 12 | high |
| 404 | `frontend/modules/salaries/components/SalaryCardsView.tsx:31` | SalaryCardsView | 6 | 4 | 123 | moderate |
| 405 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx:567` | <arrow> | 6 | 4 | 25 | moderate |
| 406 | `scripts/database/review-drift-baseline.mjs:44` | resolveCandidatePath | 6 | 4 | 9 | moderate |
| 407 | `frontend/modules/auth/pages/LoginPage.tsx:186` | LoginSubmitButton | 5 | 5 | 19 | moderate |
| 408 | `frontend/modules/employees/components/EmployeeProfile.tsx:59` | handleTestTelegram | 5 | 5 | 16 | moderate |
| 409 | `frontend/modules/leaves/components/LeaveRequestsTable.tsx:243` | LeaveFlightTicketCell | 5 | 5 | 31 | moderate |
| 410 | `frontend/modules/salaries/components/SalarySchemeSelector.tsx:6` | SalarySchemeSelector | 5 | 5 | 36 | moderate |
| 411 | `frontend/modules/vehicles/components/AssignmentRecordModals.tsx:159` | handleSave | 5 | 5 | 27 | moderate |
| 412 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:261` | MotorcycleRentalCell | 5 | 5 | 31 | moderate |
| 413 | `frontend/modules/vehicles/pages/VehicleAssignmentPage.tsx:362` | <arrow> | 6 | 3 | 19 | moderate |
| 414 | `scripts/database/create-t4-schema-only-evidence.mjs:155` | buildEvidence | 6 | 3 | 58 | moderate |
| 415 | `frontend/modules/employees/pages/EmployeesPage.tsx:197` | onVis | 5 | 4 | 7 | moderate |
| 416 | `frontend/modules/leaves/pages/LeavesPage.tsx:260` | renderLeavePageActions | 5 | 4 | 57 | moderate |
| 417 | `frontend/modules/orders/components/BulkDeleteOrdersDialog.tsx:50` | handleConfirm | 5 | 4 | 22 | moderate |
| 418 | `frontend/modules/orders/components/ShiftsTab.tsx:49` | getAttendanceExportLabel | 5 | 4 | 7 | moderate |
| 419 | `frontend/modules/orders/components/ShiftsTab.tsx:464` | <arrow> | 5 | 4 | 23 | moderate |
| 420 | `frontend/modules/orders/lib/shiftsGrid.ts:81` | getSelectValue | 5 | 4 | 7 | moderate |
| 421 | `frontend/modules/orders/lib/shiftsGrid.ts:91` | getShiftCellDisplay | 5 | 4 | 7 | moderate |
| 422 | `frontend/modules/orders/lib/shiftsGrid.ts:99` | getShiftCellClassName | 5 | 4 | 19 | moderate |
| 423 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx:205` | describeBatchResult | 5 | 4 | 7 | moderate |
| 424 | `frontend/modules/salaries/lib/salaryExcelImport.ts:135` | resolveMonthYear | 5 | 4 | 6 | moderate |
| 425 | `frontend/shared/components/ErrorBoundary.tsx:38` | extractErrorMessage | 5 | 4 | 9 | moderate |
| 426 | `scripts/database/approve-drift-baseline.mjs:27` | resolveApprovedPath | 5 | 4 | 7 | moderate |
| 427 | `scripts/database/validate-backup-restore.test.mjs:92` | runDocker | 5 | 4 | 18 | moderate |
| 428 | `scripts/database/validate-backup-restore.test.mjs:144` | runDocker | 5 | 4 | 9 | moderate |
| 429 | `scripts/validate-supabase-assets.mjs:42` | validateSupabaseAssets | 5 | 4 | 75 | moderate |
| 430 | `frontend/modules/vehicles/components/AssignmentRecordModals.tsx:96` | <arrow> | 6 | 2 | 3 | moderate |
| 431 | `frontend/modules/salaries/hooks/useSalaryIO.ts:157` | onSalaryToolbarImportChange | 5 | 3 | 15 | moderate |
| 432 | `frontend/modules/salaries/hooks/useSalaryPrint.ts:62` | handlePrintTable | 5 | 3 | 28 | moderate |
| 433 | `frontend/modules/salaries/hooks/useWpsExport.ts:63` | openWpsDialog | 5 | 3 | 59 | moderate |
| 434 | `frontend/modules/salaries/pages/SalariesPage.tsx:209` | <arrow> | 5 | 3 | 26 | moderate |
| 435 | `frontend/vite.config.ts:39` | resolveVendorChunk | 5 | 3 | 21 | moderate |
| 436 | `frontend/modules/leaves/pages/LeavesPage.tsx:356` | LeavePageLedger | 5 | 2 | 15 | moderate |
| 437 | `frontend/modules/maintenance/components/MaintenanceLogsTab.tsx:119` | <arrow> | 5 | 2 | 8 | moderate |
| 438 | `frontend/modules/salaries/hooks/useSalaryActions.ts:81` | <arrow> | 5 | 2 | 2 | moderate |
| 439 | `frontend/modules/vehicles/pages/VehicleAssignmentPage.tsx:457` | assignmentExportVehicle | 5 | 2 | 6 | moderate |
| 440 | `frontend/modules/violations/components/ViolationImportDialog.tsx:101` | assignmentHistory | 5 | 2 | 7 | moderate |
| 441 | `frontend/shared/hooks/usePagePresence.ts:129` | <arrow> | 5 | 2 | 11 | moderate |

<a id="a9"></a>

## A9 — كود متكرر (مجموعات نسخ) (159)

المصدر: `fallow dupes`. مجموعات `frontend/services/supabase/types.ts` مولّدة آلياً وتتجاهل.

| # | السطور | الأماكن |
|---:|---|---|
| 1 | 58 | frontend/services/supabase/types.ts:1100-1157 ، frontend/services/supabase/types.ts:1158-1215 ، frontend/services/supabase/types.ts:1216-1273 |
| 2 | 5 | frontend/services/bulkDeleteService.ts:8-12 ، frontend/services/bulkDeleteService.ts:28-32 ، frontend/services/bulkDeleteService.ts:49-53 ، frontend/services/orderService.ts:113-117 ، frontend/services/orderService.ts:167-171 ، frontend/services/orderService.ts:185-189 ، frontend/services/orderService.ts:347-351 ، frontend/services/shiftService.ts:113-117 |
| 3 | 12 | frontend/services/bulkDeleteService.ts:9-19 ، frontend/services/bulkDeleteService.ts:29-40 ، frontend/services/bulkDeleteService.ts:50-60 ، frontend/services/orderService.ts:168-179 ، frontend/services/orderService.ts:186-192 ، frontend/services/orderService.ts:274-279 ، frontend/services/orderService.ts:348-358 ، frontend/services/shiftService.ts:114-124 |
| 4 | 13 | frontend/services/bulkDeleteService.ts:8-19 ، frontend/services/bulkDeleteService.ts:28-40 ، frontend/services/bulkDeleteService.ts:49-60 ، frontend/services/orderService.ts:167-179 ، frontend/services/orderService.ts:185-192 ، frontend/services/orderService.ts:347-358 ، frontend/services/shiftService.ts:113-124 |
| 5 | 8 | frontend/modules/employees/lib/employeeArabicTemplateImport.ts:52-59 ، frontend/modules/employees/lib/employeeUtils.ts:21-28 ، frontend/services/orderService.ts:79-86 ، frontend/shared/lib/chunkLoadRecovery.ts:5-12 ، frontend/shared/lib/employeeTierExcel.ts:77-84 ، frontend/shared/lib/salaryValidation.ts:4-11 ، frontend/shared/lib/text.ts:9-16 |
| 6 | 9 | frontend/modules/employees/lib/employeeArabicTemplateImport.ts:52-60 ، frontend/modules/employees/lib/employeeUtils.ts:21-29 ، frontend/shared/lib/chunkLoadRecovery.ts:5-13 ، frontend/shared/lib/employeeTierExcel.ts:77-85 ، frontend/shared/lib/salaryValidation.ts:4-12 ، frontend/shared/lib/text.ts:9-17 |
| 7 | 25 | frontend/services/supabase/types.ts:1299-1323 ، frontend/services/supabase/types.ts:1324-1348 ، frontend/services/supabase/types.ts:1349-1373 |
| 8 | 27 | frontend/services/supabase/types.ts:2308-2334 ، frontend/services/supabase/types.ts:2335-2361 ، frontend/services/supabase/types.ts:2362-2388 |
| 9 | 13 | frontend/services/bulkDeleteService.ts:8-19 ، frontend/services/orderService.ts:167-179 ، frontend/services/orderService.ts:347-358 ، frontend/services/shiftService.ts:113-124 |
| 10 | 15 | frontend/services/supabase/types.ts:463-477 ، frontend/services/supabase/types.ts:478-492 ، frontend/services/supabase/types.ts:493-507 ، frontend/services/supabase/types.ts:3942-3956 ، frontend/services/supabase/types.ts:3966-3980 |
| 11 | 17 | frontend/modules/salaries/components/SalaryTableFooter.tsx:34-50 ، frontend/modules/salaries/components/SalaryTableHeader.tsx:40-51 |
| 12 | 22 | frontend/services/supabase/types.ts:3454-3475 ، frontend/services/supabase/types.ts:3476-3497 ، frontend/services/supabase/types.ts:3498-3519 |
| 13 | 11 | scripts/baseline/bootstrap-fresh-db.mjs:553-561 ، scripts/baseline/generate-legacy-manifest.mjs:165-175 ، scripts/database/prepush-gate.mjs:785-793 ، scripts/npm-audit-retry.mjs:79-87 |
| 14 | 22 | frontend/modules/orders/lib/riderBatchReport.ts:86-107 ، frontend/modules/violations/lib/violationNoticeReport.ts:80-101 |
| 15 | 9 | scripts/database/approve-drift-baseline.mjs:106-114 ، scripts/database/create-schema-only-evidence.mjs:351-359 ، scripts/database/create-t4-schema-only-evidence.mjs:266-274 ، scripts/database/review-drift-baseline.mjs:128-136 |
| 16 | 13 | frontend/modules/salaries/components/SalaryTable.tsx:247-257 ، frontend/modules/salaries/lib/salaryExcelExport.ts:199-211 |
| 17 | 8 | frontend/services/orderService.ts:167-174 ، frontend/services/orderService.ts:347-354 ، frontend/services/shiftService.ts:113-120 |
| 18 | 9 | frontend/modules/vehicles/components/AssignmentRecordModals.tsx:57-64 ، frontend/modules/vehicles/components/AssignmentRecordModals.tsx:121-129 ، frontend/modules/vehicles/components/AssignmentRecordModals.tsx:248-256 |
| 19 | 20 | frontend/services/supabase/types.ts:1406-1425 ، frontend/services/supabase/types.ts:1426-1445 ، frontend/services/supabase/types.ts:1446-1465 |
| 20 | 20 | frontend/services/supabase/types.ts:156-175 ، frontend/services/supabase/types.ts:176-195 ، frontend/services/supabase/types.ts:196-215 |
| 21 | 15 | frontend/shared/components/ui/combobox.tsx:74-88 ، frontend/shared/components/ui/date-picker-range.tsx:421-431 ، frontend/shared/components/ui/multi-select.tsx:292-303 |
| 22 | 12 | server/lib/telegramWebhook.js:762-773 ، server/lib/telegramWebhook.js:823-834 |
| 23 | 19 | frontend/services/supabase/types.ts:234-252 ، frontend/services/supabase/types.ts:253-271 ، frontend/services/supabase/types.ts:272-290 |
| 24 | 22 | frontend/shared/components/ui/combobox.tsx:74-95 ، frontend/shared/components/ui/date-picker-range.tsx:421-433 ، frontend/shared/components/ui/overflow-menu.tsx:38-50 |
| 25 | 11 | frontend/modules/orders/lib/spreadsheetFileOps.ts:159-169 ، frontend/modules/orders/lib/spreadsheetFileOps.ts:206-215 |
| 26 | 19 | frontend/services/supabase/types.ts:1491-1509 ، frontend/services/supabase/types.ts:1510-1528 ، frontend/services/supabase/types.ts:1529-1547 |
| 27 | 19 | frontend/modules/attendance/components/BulkAttendanceDialog.tsx:129-147 ، frontend/modules/attendance/components/MonthlyRecord.tsx:156-171 |
| 28 | 10 | frontend/modules/maintenance/components/VehicleReportsTab.tsx:315-324 ، frontend/modules/maintenance/components/VehicleReportsTab.tsx:367-376 |
| 29 | 19 | frontend/services/supabase/types.ts:1893-1911 ، frontend/services/supabase/types.ts:1912-1930 ، frontend/services/supabase/types.ts:1931-1949 |
| 30 | 9 | scripts/baseline/bootstrap-fresh-db.mjs:553-561 ، scripts/baseline/generate-legacy-manifest.mjs:167-175 ، scripts/npm-audit-retry.mjs:79-87 |
| 31 | 17 | frontend/services/supabase/types.ts:2625-2641 ، frontend/services/supabase/types.ts:2642-2658 ، frontend/services/supabase/types.ts:2659-2675 |
| 32 | 11 | frontend/modules/vehicles/components/AssignmentFormModal.tsx:56-66 ، frontend/modules/vehicles/components/AssignmentRecordModals.tsx:43-53 ، frontend/modules/vehicles/components/AssignmentRecordModals.tsx:234-244 |
| 33 | 9 | frontend/services/orderService.ts:396-401 ، frontend/services/shiftService.ts:37-44 ، frontend/services/shiftService.ts:101-109 |
| 34 | 10 | frontend/services/bulkDeleteService.ts:8-17 ، frontend/services/bulkDeleteService.ts:28-37 |
| 35 | 24 | frontend/modules/vehicles/components/AssignmentRecordModals.tsx:15-26 ، frontend/modules/vehicles/components/AssignmentRecordModals.tsx:86-94 ، frontend/modules/vehicles/components/AssignmentRecordModals.tsx:217-240 |
| 36 | 24 | frontend/shared/components/ui/multi-select.tsx:496-519 ، frontend/shared/components/ui/multi-select.tsx:554-575 |
| 37 | 7 | frontend/services/orderService.ts:229-235 ، frontend/services/orderService.ts:250-256 ، frontend/services/shiftService.ts:26-32 |
| 38 | 14 | frontend/modules/attendance/components/BulkAttendanceDialog.tsx:117-130 ، frontend/modules/attendance/components/MonthlyRecord.tsx:145-158 |
| 39 | 16 | frontend/services/supabase/types.ts:1667-1682 ، frontend/services/supabase/types.ts:1683-1698 ، frontend/services/supabase/types.ts:1699-1714 |
| 40 | 10 | frontend/services/bulkDeleteService.ts:28-37 ، frontend/services/bulkDeleteService.ts:49-58 |
| 41 | 9 | frontend/services/orderService.ts:167-175 ، frontend/services/orderService.ts:347-355 |
| 42 | 16 | frontend/services/supabase/types.ts:1559-1574 ، frontend/services/supabase/types.ts:1575-1590 ، frontend/services/supabase/types.ts:1591-1606 |
| 43 | 11 | frontend/services/orderService.ts:246-256 ، frontend/services/shiftService.ts:22-32 |
| 44 | 11 | scripts/database/create-schema-only-evidence.mjs:349-359 ، scripts/database/create-t4-schema-only-evidence.mjs:264-274 |
| 45 | 23 | frontend/services/supabase/types.ts:3941-3963 ، frontend/services/supabase/types.ts:3965-3987 |
| 46 | 29 | frontend/modules/employees/lib/employeeUtils.ts:21-33 ، frontend/shared/lib/employeeTierExcel.ts:77-105 ، frontend/shared/lib/salaryValidation.ts:4-18 |
| 47 | 15 | frontend/services/supabase/types.ts:3013-3027 ، frontend/services/supabase/types.ts:3028-3042 ، frontend/services/supabase/types.ts:3043-3057 |
| 48 | 9 | server/lib/telegram/executive.js:153-161 ، server/lib/telegram/operations.js:157-165 |
| 49 | 14 | frontend/services/employeeService.ts:314-322 ، frontend/services/fuelService.ts:173-186 ، frontend/services/salaryService.ts:500-507 |
| 50 | 15 | frontend/services/supabase/types.ts:2108-2122 ، frontend/services/supabase/types.ts:2123-2137 ، frontend/services/supabase/types.ts:2138-2152 |
| 51 | 6 | server/lib/domains/telegramSalarySlips.js:456-461 ، server/lib/domains/telegramSalarySlips.js:503-508 |
| 52 | 14 | frontend/modules/vehicles/components/AssignmentRecordModals.tsx:108-121 ، frontend/modules/vehicles/components/AssignmentRecordModals.tsx:180-193 |
| 53 | 14 | scripts/database/generate_rls.js:4-17 ، scripts/database/generate_rls_v2.js:4-17 |
| 54 | 9 | frontend/services/orderService.ts:395-401 ، frontend/services/shiftService.ts:36-44 |
| 55 | 23 | server/lib/telegramRiderSelfService.js:1196-1218 ، server/lib/telegramRiderSelfService.js:1268-1281 |
| 56 | 22 | frontend/shared/components/ui/combobox.tsx:74-95 ، frontend/shared/components/ui/date-picker-range.tsx:421-433 |
| 57 | 41 | server/lib/domains/telegram.js:959-989 ، server/lib/domains/telegram.js:1113-1153 |
| 58 | 14 | frontend/modules/vehicles/components/AssignmentRecordModals.tsx:43-56 ، frontend/modules/vehicles/components/AssignmentRecordModals.tsx:234-247 |
| 59 | 11 | frontend/modules/settings/components/UsersAndPermissions.tsx:307-317 ، frontend/modules/settings/components/UsersAndPermissions.tsx:356-365 |
| 60 | 27 | frontend/services/supabase/types.ts:3533-3559 ، frontend/services/supabase/types.ts:3560-3586 |
| 61 | 14 | frontend/services/supabase/types.ts:410-423 ، frontend/services/supabase/types.ts:424-437 ، frontend/services/supabase/types.ts:438-451 |
| 62 | 14 | frontend/services/supabase/types.ts:1754-1767 ، frontend/services/supabase/types.ts:1768-1781 ، frontend/services/supabase/types.ts:1782-1795 |
| 63 | 14 | frontend/services/supabase/types.ts:2540-2553 ، frontend/services/supabase/types.ts:2554-2567 ، frontend/services/supabase/types.ts:2568-2581 |
| 64 | 13 | frontend/services/supabase/types.ts:2914-2926 ، frontend/services/supabase/types.ts:2927-2939 ، frontend/services/supabase/types.ts:2940-2952 |
| 65 | 12 | frontend/modules/settings/components/CreateUserDialog.tsx:82-93 ، frontend/modules/settings/components/EditUserDialog.tsx:58-63 ، frontend/modules/settings/components/UsersManagementTab.tsx:149-160 |
| 66 | 14 | frontend/services/supabase/types.ts:613-626 ، frontend/services/supabase/types.ts:627-640 ، frontend/services/supabase/types.ts:641-654 |
| 67 | 14 | frontend/services/supabase/types.ts:1961-1974 ، frontend/services/supabase/types.ts:1975-1988 ، frontend/services/supabase/types.ts:1989-2002 |
| 68 | 8 | frontend/modules/dashboard/lib/executiveReportExport.ts:62-69 ، frontend/modules/fuel/lib/fuelExcelExport.ts:139-146 |
| 69 | 12 | frontend/modules/advances/components/AdvanceWriteOffDialogs.tsx:28-39 ، frontend/modules/advances/components/AdvanceWriteOffDialogs.tsx:77-88 |
| 70 | 20 | frontend/services/supabase/types.ts:3540-3559 ، frontend/services/supabase/types.ts:3567-3586 ، frontend/services/supabase/types.ts:3636-3655 |
| 71 | 13 | frontend/services/supabase/types.ts:3196-3208 ، frontend/services/supabase/types.ts:3209-3221 ، frontend/services/supabase/types.ts:3222-3234 |
| 72 | 13 | frontend/services/supabase/types.ts:2006-2018 ، frontend/services/supabase/types.ts:2019-2031 ، frontend/services/supabase/types.ts:2032-2044 |
| 73 | 8 | frontend/services/orderService.ts:239-246 ، frontend/services/shiftService.ts:15-22 |
| 74 | 13 | frontend/services/supabase/types.ts:1610-1622 ، frontend/services/supabase/types.ts:1623-1635 ، frontend/services/supabase/types.ts:1636-1648 |
| 75 | 8 | frontend/services/fuelService.ts:145-152 ، frontend/services/orderService.ts:296-303 |
| 76 | 10 | scripts/baseline/bootstrap-fresh-db.mjs:553-561 ، scripts/baseline/generate-legacy-manifest.mjs:166-175 |
| 77 | 7 | frontend/modules/orders/components/DailyAppReportTab.tsx:97-103 ، frontend/modules/orders/components/DailyAppReportTab.tsx:112-118 |
| 78 | 11 | frontend/modules/settings/components/CompanySettingsContent.tsx:20-30 ، frontend/modules/settings/components/ProfileSettingsContent.tsx:38-48 |
| 79 | 9 | frontend/services/settingsHubService.ts:131-139 ، frontend/services/settingsHubService.ts:199-206 |
| 80 | 5 | frontend/services/financeService.ts:55-59 ، frontend/services/orderService.ts:114-118 |
| 81 | 6 | frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx:692-697 ، frontend/modules/settings/components/TelegramCampaignsPanel.tsx:81-86 |
| 82 | 11 | server/lib/telegramRiderSelfService.js:1224-1234 ، server/lib/telegramRiderSelfService.js:1287-1295 |
| 83 | 9 | frontend/modules/orders/hooks/useMonthSummaryTab.ts:168-176 ، frontend/modules/orders/hooks/useMonthSummaryTab.ts:189-197 |
| 84 | 13 | frontend/modules/orders/lib/import/listStrategy.ts:97-109 ، frontend/modules/orders/lib/import/matrixStrategy.ts:59-69 |
| 85 | 11 | frontend/services/salaryService.ts:172-179 ، frontend/services/salaryService.ts:189-199 |
| 86 | 9 | frontend/modules/settings/components/CompanySettingsContent.tsx:20-26 ، frontend/modules/settings/components/PayslipTemplateContent.tsx:9-17 |
| 87 | 5 | frontend/modules/salaries/components/SalaryRowCells.tsx:30-34 ، frontend/modules/salaries/components/SalarySlipModal.tsx:16-20 |
| 88 | 21 | frontend/modules/employees/lib/employeeArabicTemplateImport.ts:50-60 ، frontend/shared/lib/employeeTierExcel.ts:65-85 |
| 89 | 14 | frontend/modules/vehicles/lib/import/rowMapping.ts:6-19 ، frontend/modules/vehicles/types.ts:6-19 |
| 90 | 7 | api/telegram-operations-alerts.js:1-7 ، api/telegram-rider-alerts.js:1-7 |
| 91 | 17 | server/lib/telegramWebhook.js:690-705 ، server/lib/telegramWebhook.js:781-797 |
| 92 | 16 | frontend/modules/vehicles/components/VehicleAssignmentTable.tsx:133-148 ، frontend/modules/vehicles/components/VehicleAssignmentTable.tsx:211-226 |
| 93 | 10 | frontend/modules/alerts/pages/AlertsPage.tsx:186-195 ، frontend/modules/alerts/pages/AlertsPage.tsx:231-239 |
| 94 | 5 | frontend/services/financeService.ts:54-58 ، frontend/services/orderService.ts:273-277 |
| 95 | 23 | frontend/services/supabase/types.ts:653-675 ، frontend/services/supabase/types.ts:3596-3618 |
| 96 | 5 | frontend/modules/fuel/components/FuelSummaryTable.tsx:122-126 ، frontend/modules/fuel/lib/fuelExcelExport.ts:49-53 |
| 97 | 8 | frontend/services/settingsHubService.ts:140-147 ، frontend/services/settingsHubService.ts:207-211 |
| 98 | 5 | frontend/modules/salaries/components/SalaryTableFooter.tsx:86-90 ، frontend/modules/salaries/components/SalaryTableFooter.tsx:93-97 |
| 99 | 22 | scripts/database/create-schema-only-evidence.mjs:170-191 ، scripts/database/create-t4-schema-only-evidence.mjs:108-128 |
| 100 | 17 | frontend/modules/salaries/components/PayslipModal.tsx:71-87 ، frontend/modules/salaries/lib/buildBatchSlipHTML.ts:30-45 |
| 101 | 13 | frontend/modules/employees/components/EmployeeInlineEditors.tsx:101-113 ، frontend/modules/employees/components/EmployeeInlineEditors.tsx:179-191 |
| 102 | 6 | frontend/modules/salaries/components/SalaryTableHeader.tsx:114-119 ، frontend/modules/salaries/components/SalaryTableHeader.tsx:122-127 |
| 103 | 9 | frontend/modules/maintenance/pages/VehicleReportPage.tsx:119-127 ، frontend/modules/maintenance/pages/VehicleReportPage.tsx:135-143 |
| 104 | 17 | frontend/services/supabase/types.ts:3988-4004 ، frontend/services/supabase/types.ts:4006-4022 |
| 105 | 7 | server/lib/domains/telegramCampaigns.js:229-235 ، server/lib/domains/telegramCampaigns.js:295-301 |
| 106 | 29 | frontend/shared/lib/employeeTierExcel.ts:77-105 ، frontend/shared/lib/salaryValidation.ts:4-18 |
| 107 | 14 | frontend/services/fuelService.ts:173-186 ، frontend/services/salaryService.ts:500-507 |
| 108 | 5 | server/lib/domains/ai.js:56-59 ، server/lib/domains/salary.js:78-82 |
| 109 | 20 | frontend/modules/employees/lib/employeeArabicTemplateImport.ts:52-68 ، frontend/shared/lib/chunkLoadRecovery.ts:5-24 |
| 110 | 13 | frontend/modules/employees/components/add-modal/addEmployee.types.ts:20-32 ، frontend/modules/employees/types/employee.types.ts:28-40 |
| 111 | 18 | frontend/modules/settings/components/CreateUserDialog.tsx:77-94 ، frontend/modules/settings/components/EditUserDialog.tsx:57-64 |
| 112 | 8 | frontend/shared/hooks/usePermissions.ts:63-70 ، frontend/shared/hooks/usePermissions.ts:113-120 |
| 113 | 7 | frontend/modules/fuel/lib/fuelAggregation.ts:37-43 ، frontend/modules/fuel/lib/fuelAggregation.ts:53-59 |
| 114 | 7 | frontend/modules/settings/pages/SalarySchemesPage.tsx:231-237 ، frontend/modules/settings/pages/SalarySchemesPage.tsx:244-250 |
| 115 | 16 | frontend/modules/maintenance/components/MaintenanceLogsTab.tsx:334-349 ، frontend/modules/maintenance/components/SparePartsTab.tsx:560-575 |
| 116 | 13 | frontend/modules/maintenance/components/MaintenanceLogsTab.tsx:259-269 ، frontend/modules/maintenance/components/SparePartsTab.tsx:400-412 |
| 117 | 10 | scripts/database/fix_auth_role.js:22-31 ، scripts/database/fix_remaining_auth_uid.js:27-36 |
| 118 | 7 | frontend/modules/salaries/lib/buildBatchSlipHTML.ts:18-24 ، frontend/modules/salaries/lib/buildSalarySlipFields.ts:145-151 |
| 119 | 6 | frontend/services/dashboardService.ts:374-379 ، frontend/services/dashboardService.ts:408-413 |
| 120 | 5 | api/_aiTools.js:260-264 ، api/_aiTools.js:299-303 |
| 121 | 10 | frontend/modules/vehicles/components/AssignmentFormModal.tsx:21-30 ، frontend/modules/vehicles/components/AssignmentRecordModals.tsx:18-27 |
| 122 | 17 | frontend/services/supabase/types.ts:3899-3915 ، frontend/services/supabase/types.ts:3917-3931 |
| 123 | 5 | scripts/ui-audit/rules.mjs:368-372 ، scripts/ui-audit/rules.mjs:381-385 |
| 124 | 5 | frontend/modules/employees/components/profile/EmployeeOrdersSection.tsx:19-23 ، frontend/modules/employees/components/profile/EmployeeProfileOverview.tsx:121-125 |
| 125 | 6 | frontend/modules/settings/components/PermissionsMatrixTab.tsx:190-195 ، frontend/modules/settings/components/PermissionsMatrixTab.tsx:269-274 |
| 126 | 5 | scripts/database/prepush-gate-lib.mjs:28-32 ، scripts/database/prepush-gate-lib.mjs:159-163 |
| 127 | 8 | frontend/modules/settings/components/ProfileSettingsContent.tsx:140-147 ، frontend/modules/settings/components/ProjectSettings.tsx:237-244 |
| 128 | 12 | frontend/modules/apps/pages/AppSettingsPage.tsx:87-98 ، frontend/modules/apps/pages/AppSettingsPage.tsx:116-127 |
| 129 | 11 | frontend/modules/settings/components/EditUserDialog.tsx:76-86 ، frontend/modules/settings/components/EditUserDialog.tsx:89-98 |
| 130 | 11 | frontend/modules/employees/components/add-modal/addEmployee.types.ts:9-19 ، frontend/modules/employees/types/employee.types.ts:18-28 |
| 131 | 17 | scripts/database/application-backup-restore.mjs:11-27 ، scripts/database/validate-backup-restore.mjs:24-32 |
| 132 | 7 | frontend/services/dashboardService.ts:92-98 ، frontend/services/salaryService.ts:707-713 |
| 133 | 48 | frontend/modules/fuel/lib/fuelSpreadsheetImport.ts:113-160 ، shared/fuelImportCore.d.ts:105-114 |
| 134 | 9 | frontend/modules/attendance/components/PendingAttendanceRequestsBanner.tsx:142-150 ، frontend/modules/settings/components/TelegramRequestsTable.tsx:334-342 |
| 135 | 10 | frontend/modules/employees/components/add-modal/addEmployee.schema.ts:89-98 ، frontend/modules/employees/lib/employeeArabicTemplateImport.ts:241-248 |
| 136 | 11 | frontend/modules/employees/components/EmployeeInlineEditors.tsx:103-113 ، frontend/modules/employees/components/EmployeeInlineEditors.tsx:299-309 |
| 137 | 8 | frontend/modules/employees/lib/employeeUtils.ts:82-89 ، frontend/modules/employees/lib/employeeUtils.ts:93-100 |
| 138 | 6 | frontend/services/dashboardService.ts:126-131 ، frontend/services/dashboardService.ts:176-181 |
| 139 | 5 | scripts/ui-audit/source.mjs:73-77 ، scripts/ui-audit/source.mjs:96-100 |
| 140 | 7 | frontend/shared/components/ui/combobox.tsx:68-74 ، frontend/shared/components/ui/multi-select.tsx:284-286 |
| 141 | 7 | frontend/modules/orders/hooks/useMonthSummaryTab.ts:169-174 ، frontend/modules/orders/lib/gridHelpers.ts:60-66 |
| 142 | 5 | frontend/modules/orders/components/OrdersGridTable.tsx:242-246 ، frontend/modules/orders/components/OrdersGridTable.tsx:314-318 |
| 143 | 5 | server/lib/telegramWebhook.js:1025-1029 ، server/lib/telegramWebhook.js:1058-1062 |
| 144 | 8 | frontend/shared/components/ui/popover.tsx:44-51 ، frontend/shared/components/ui/tooltip.tsx:31-38 |
| 145 | 8 | server/lib/telegram/executive.js:188-195 ، server/lib/telegram/operations.js:188-195 |
| 146 | 13 | frontend/modules/fuel/components/FuelFilters.tsx:16-28 ، frontend/modules/leaves/pages/LeavesPage.tsx:271-283 |
| 147 | 76 | frontend/modules/maintenance/pages/VehicleReportPage.tsx:355-430 ، frontend/modules/maintenance/pages/VehicleReportPage.tsx:437-480 |
| 148 | 11 | server/lib/domains/telegramSalarySlips.js:241-251 ، server/lib/domains/telegramSalarySlips.js:446-451 |
| 149 | 9 | frontend/modules/apps/pages/AppSettingsPage.tsx:139-147 ، frontend/modules/apps/pages/AppSettingsPage.tsx:161-164 |
| 150 | 8 | frontend/services/fuelService.ts:29-35 ، frontend/services/fuelService.ts:97-104 |
| 151 | 16 | frontend/modules/settings/components/TelegramBotRolesPanel.tsx:340-355 ، frontend/modules/settings/components/TelegramBotSetupDialog.tsx:237-251 |
| 152 | 13 | frontend/services/supabase/types.ts:3260-3272 ، frontend/services/supabase/types.ts:3273-3285 |
| 153 | 9 | frontend/modules/orders/hooks/useMonthSummaryTab.ts:95-103 ، frontend/modules/orders/hooks/useSpreadsheetQueries.ts:62-70 |
| 154 | 7 | frontend/modules/employees/components/AddEmployeeModal.tsx:74-80 ، frontend/modules/maintenance/components/InvoiceUploadModal.tsx:55-61 |
| 155 | 11 | frontend/services/maintenanceService.ts:7-17 ، frontend/services/maintenanceService.ts:54-64 |
| 156 | 7 | frontend/modules/settings/components/UserPermissionConfirmDialogs.tsx:13-19 ، frontend/modules/settings/components/UserPermissionConfirmDialogs.tsx:31-36 |
| 157 | 16 | frontend/modules/alerts/components/DeferAlertDialog.tsx:49-55 ، frontend/modules/alerts/components/ResolveAlertDialog.tsx:30-45 |
| 158 | 14 | frontend/modules/maintenance/components/MaintenanceLogsTab.tsx:180-190 ، frontend/modules/maintenance/components/SparePartsTab.tsx:318-331 |
| 159 | 6 | frontend/services/attendanceService.ts:122-127 ، frontend/services/dashboardService.ts:189-194 |

<a id="a10"></a>

## A10 — التنسيقات والخروج عن الـ tokens (328)

المصدر: `fallow audit` (styling). الأنواع: قيمة Tailwind arbitrary، قيمة خام، selector معقد، كثافة `!important`، كلاس CSS محدش بيستخدمه.

| # | المكان | النوع | القيمة |
|---:|---|---|---|
| 1 | `frontend/modules/advances/components/AdvanceFilters.tsx:52` | css-token-drift/tailwind-arbitrary-value | border-[var(--ds-field-border)] |
| 2 | `frontend/modules/advances/components/AdvanceFilters.tsx:52` | css-token-drift/tailwind-arbitrary-value | bg-[var(--ds-field-bg)] |
| 3 | `frontend/modules/employees/components/EmployeeInlineEditors.tsx:26` | css-token-drift/tailwind-arbitrary-value | min-h-[22px] |
| 4 | `frontend/modules/advances/components/AdvancePrintSlip.tsx:43` | css-token-drift/tailwind-arbitrary-value | max-h-[90vh] |
| 5 | `frontend/modules/advances/components/AdvanceEditDialog.tsx:151` | css-token-drift/tailwind-arbitrary-value | h-[38px] |
| 6 | `frontend/modules/orders/components/OrdersGridTable.tsx:141` | css-token-drift/tailwind-arbitrary-value | shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] |
| 7 | `frontend/modules/orders/components/OrdersGridTable.tsx:141` | css-token-drift/tailwind-arbitrary-value | shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)] |
| 8 | `frontend/modules/orders/components/OrdersGridTable.tsx:13` | css-token-drift/tailwind-arbitrary-value | shadow-[inset_0_0_8px_rgba(15,23,42,0.05)] |
| 9 | `frontend/modules/orders/components/OrdersGridTable.tsx:13` | css-token-drift/tailwind-arbitrary-value | shadow-[inset_0_0_8px_rgba(2,6,23,0.35)] |
| 10 | `frontend/modules/dashboard/components/DashboardWeeklyBestDaysCard.tsx:239` | css-token-drift/tailwind-arbitrary-value | max-h-[85vh] |
| 11 | `frontend/modules/fuel/components/FuelFilters.tsx:11` | css-token-drift/tailwind-arbitrary-value | min-w-[200px] |
| 12 | `frontend/modules/employees/components/add-modal/AddEmployeeComponents.tsx:209` | css-token-drift/tailwind-arbitrary-value | transition-[color,background-color,border-color,box-shadow,opacity,transform] |
| 13 | `frontend/modules/alerts/components/AlertWorkflowDialog.tsx:99` | css-token-drift/tailwind-arbitrary-value | max-h-[calc(100dvh-2rem)] |
| 14 | `frontend/modules/employees/components/EmployeeKPIs.tsx:291` | css-token-drift/tailwind-arbitrary-value | min-h-[84px] |
| 15 | `frontend/modules/employees/components/add-modal/AddEmployeeComponents.tsx:191` | css-token-drift/tailwind-arbitrary-value | min-w-[130px] |
| 16 | `frontend/modules/attendance/components/MonthlyRecord.tsx:397` | css-token-drift/tailwind-arbitrary-value | min-w-[160px] |
| 17 | `frontend/shared/components/ui/progress-indicators.tsx:16` | css-token-drift/tailwind-arbitrary-value | stroke-[2.5] |
| 18 | `frontend/shared/components/AppSidebar.test.tsx:98` | css-token-drift/tailwind-arbitrary-value | z-[45] |
| 19 | `frontend/shared/components/ui/autocomplete.tsx:66` | css-token-drift/tailwind-arbitrary-value | z-[70] |
| 20 | `frontend/modules/orders/components/OrdersGridTable.tsx:303` | css-token-drift/tailwind-arbitrary-value | bg-[var(--rowbg)] |
| 21 | `frontend/modules/violations/components/SendUnpaidViolationsDialog.tsx:302` | css-token-drift/tailwind-arbitrary-value | max-h-[50vh] |
| 22 | `frontend/modules/employees/components/AddEmployeeModal.tsx:196` | css-token-drift/tailwind-arbitrary-value | max-h-[92vh] |
| 23 | `frontend/modules/settings/components/ActivityLogRow.tsx:101` | css-token-drift/tailwind-arbitrary-value | max-w-[120px] |
| 24 | `frontend/modules/fuel/pages/FuelPage.tsx:290` | css-token-drift/tailwind-arbitrary-value | max-w-[1600px] |
| 25 | `frontend/modules/salaries/pages/SalariesPage.tsx:76` | css-token-drift/tailwind-arbitrary-value | min-h-[220px] |
| 26 | `frontend/modules/attendance/components/MonthlyRecord.tsx:411` | css-token-drift/tailwind-arbitrary-value | min-w-[45px] |
| 27 | `frontend/modules/maintenance/components/InvoicesWorkspaceTab.tsx:219` | css-token-drift/tailwind-arbitrary-value | min-w-[760px] |
| 28 | `frontend/shared/components/ui/resizable-textarea.tsx:86` | css-token-drift/tailwind-arbitrary-value | rotate-[-45deg] |
| 29 | `frontend/shared/components/ui/combobox.tsx:252` | css-token-drift/tailwind-arbitrary-value | stroke-[3] |
| 30 | `frontend/modules/salaries/components/SalaryMonthSelector.tsx:90` | css-token-drift/tailwind-arbitrary-value | text-[22px] |
| 31 | `frontend/modules/salaries/components/SalaryPaymentMethodCell.test.tsx:25` | css-token-drift/tailwind-arbitrary-value | w-[104px] |
| 32 | `frontend/modules/alerts/components/AlertWorkflowDialog.tsx:99` | css-token-drift/tailwind-arbitrary-value | w-[calc(100%-1.5rem)] |
| 33 | `frontend/modules/employees/components/AddEmployeeModal.tsx:196` | css-token-drift/tailwind-arbitrary-value | w-[calc(100%-1rem)] |
| 34 | `frontend/modules/settings/components/TelegramBotSettingsTab.tsx:320` | css-token-drift/tailwind-arbitrary-value | bg-[hsl(var(--telegram-chat))] |
| 35 | `frontend/shared/components/ui/file-picker.tsx:56` | css-token-drift/tailwind-arbitrary-value | bg-[var(--ds-surface-container)] |
| 36 | `frontend/shared/components/ui/button.tsx:47` | css-token-drift/tailwind-arbitrary-value | border-[var(--ds-border-strong)] |
| 37 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx:175` | css-token-drift/tailwind-arbitrary-value | h-[18px] |
| 38 | `frontend/modules/orders/components/TelegramOrdersSendDialog.tsx:149` | css-token-drift/tailwind-arbitrary-value | h-[250px] |
| 39 | `frontend/modules/salaries/components/SalarySlipTemplateEditor.tsx:335` | css-token-drift/tailwind-arbitrary-value | h-[300px] |
| 40 | `frontend/modules/auth/components/LoginVisual.tsx:70` | css-token-drift/tailwind-arbitrary-value | leading-[1.5] |
| 41 | `frontend/modules/orders/components/NameMappingDialog.tsx:71` | css-token-drift/tailwind-arbitrary-value | max-h-[400px] |
| 42 | `frontend/modules/violations/components/RentalViolationChargesTab.tsx:204` | css-token-drift/tailwind-arbitrary-value | max-h-[58vh] |
| 43 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:474` | css-token-drift/tailwind-arbitrary-value | max-h-[70vh] |
| 44 | `frontend/modules/attendance/components/MonthlyRecord.tsx:435` | css-token-drift/tailwind-arbitrary-value | max-w-[140px] |
| 45 | `frontend/modules/orders/components/OrdersSpreadsheetToolbar.tsx:303` | css-token-drift/tailwind-arbitrary-value | max-w-[160px] |
| 46 | `frontend/modules/dashboard/components/DashboardPerformanceAlertsRadar.tsx:107` | css-token-drift/tailwind-arbitrary-value | max-w-[180px] |
| 47 | `frontend/modules/orders/components/OrdersSummaryTable.tsx:277` | css-token-drift/tailwind-arbitrary-value | max-w-[320px] |
| 48 | `frontend/modules/salaries/components/SalarySlipTemplateEditor.tsx:357` | css-token-drift/tailwind-arbitrary-value | max-w-[400px] |
| 49 | `frontend/modules/finance/components/TreasuryLedgerTable.tsx:57` | css-token-drift/tailwind-arbitrary-value | max-w-[60px] |
| 50 | `frontend/modules/apps/components/AppCard.tsx:192` | css-token-drift/tailwind-arbitrary-value | min-h-[160px] |
| 51 | `frontend/modules/attendance/components/PendingAttendanceRequestsBanner.tsx:461` | css-token-drift/tailwind-arbitrary-value | min-h-[260px] |
| 52 | `frontend/app/App.tsx:59` | css-token-drift/tailwind-arbitrary-value | min-h-[300px] |
| 53 | `frontend/modules/orders/components/OrdersMonthNavigator.tsx:17` | css-token-drift/tailwind-arbitrary-value | min-h-[30px] |
| 54 | `frontend/modules/employees/components/tiers/TierComponents.tsx:23` | css-token-drift/tailwind-arbitrary-value | min-h-[38px] |
| 55 | `frontend/modules/employees/components/tiers/TierPageSections.tsx:56` | css-token-drift/tailwind-arbitrary-value | min-h-[min(48vh,26rem)] |
| 56 | `frontend/modules/finance/components/TreasuryLedgerFilters.tsx:43` | css-token-drift/tailwind-arbitrary-value | min-w-[110px] |
| 57 | `frontend/modules/fuel/components/FuelMetricTable.tsx:124` | css-token-drift/tailwind-arbitrary-value | min-w-[150px] |
| 58 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:76` | css-token-drift/tailwind-arbitrary-value | min-w-[180px] |
| 59 | `frontend/modules/attendance/components/MonthlyRecord.tsx:401` | css-token-drift/tailwind-arbitrary-value | min-w-[36px] |
| 60 | `frontend/modules/fuel/components/FuelMetricTable.tsx:65` | css-token-drift/tailwind-arbitrary-value | min-w-[50px] |
| 61 | `frontend/shared/components/ui/dropdown-menu.tsx:276` | css-token-drift/tailwind-arbitrary-value | min-w-[8rem] |
| 62 | `frontend/modules/orders/components/OrdersSummaryTable.tsx:254` | css-token-drift/tailwind-arbitrary-value | min-w-[90px] |
| 63 | `frontend/shared/components/ui/autocomplete.tsx:66` | css-token-drift/tailwind-arbitrary-value | min-w-[var(--trigger-width)] |
| 64 | `frontend/modules/auth/components/LoginVisual.tsx:65` | css-token-drift/tailwind-arbitrary-value | px-[72px] |
| 65 | `frontend/modules/auth/pages/LoginPage.tsx:111` | css-token-drift/tailwind-arbitrary-value | text-[1.25rem] |
| 66 | `frontend/modules/auth/pages/LoginPage.tsx:111` | css-token-drift/tailwind-arbitrary-value | text-[1.5rem] |
| 67 | `frontend/modules/salaries/components/schemes/SchemeFormModal.tsx:205` | css-token-drift/tailwind-arbitrary-value | text-[13px] |
| 68 | `frontend/modules/apps/components/AppCard.tsx:162` | css-token-drift/tailwind-arbitrary-value | text-[15px] |
| 69 | `frontend/modules/auth/pages/LoginPage.tsx:66` | css-token-drift/tailwind-arbitrary-value | text-[1rem] |
| 70 | `frontend/shared/components/ui/multi-select.tsx:526` | css-token-drift/tailwind-arbitrary-value | transition-[background-color,border-color,color,box-shadow] |
| 71 | `frontend/shared/components/ThemeToggle.tsx:39` | css-token-drift/tailwind-arbitrary-value | transition-[transform,opacity] |
| 72 | `frontend/modules/employees/components/tiers/TierEditableTable.tsx:63` | css-token-drift/tailwind-arbitrary-value | w-[16%] |
| 73 | `frontend/modules/attendance/components/MonthlyRecord.tsx:317` | css-token-drift/tailwind-arbitrary-value | w-[180px] |
| 74 | `frontend/modules/dashboard/components/DashboardLeaderboardShowcase.tsx:95` | css-token-drift/tailwind-arbitrary-value | w-[1px] |
| 75 | `frontend/modules/settings/components/UsersManagementTab.tsx:43` | css-token-drift/tailwind-arbitrary-value | w-[200px] |
| 76 | `frontend/modules/fuel/components/FuelFilters.tsx:11` | css-token-drift/tailwind-arbitrary-value | w-[240px] |
| 77 | `frontend/modules/employees/components/tiers/TierEditableTable.tsx:58` | css-token-drift/tailwind-arbitrary-value | w-[5%] |
| 78 | `frontend/modules/orders/components/DailyAppReportTab.tsx:98` | css-token-drift/tailwind-arbitrary-value | w-[74px] |
| 79 | `frontend/shared/components/ui/bento-grid.tsx:41` | css-token-drift/tailwind-arbitrary-value | auto-rows-[180px] |
| 80 | `frontend/modules/apps/components/AppCard.tsx:175` | css-token-drift/tailwind-arbitrary-value | backdrop-blur-[1px] |
| 81 | `frontend/shared/components/ui/ColorBadge.tsx:24` | css-token-drift/tailwind-arbitrary-value | bg-[var(--cbg)] |
| 82 | `frontend/shared/components/ui/file-picker.tsx:56` | css-token-drift/tailwind-arbitrary-value | bg-[var(--ds-surface-high)] |
| 83 | `frontend/shared/components/ui/ColorBadge.tsx:24` | css-token-drift/tailwind-arbitrary-value | border-[var(--cbd)] |
| 84 | `frontend/modules/orders/components/OrdersGridTable.tsx:213` | css-token-drift/tailwind-arbitrary-value | brightness-[0.98] |
| 85 | `frontend/modules/employees/components/CommercialRecordsManager.tsx:240` | css-token-drift/tailwind-arbitrary-value | grid-cols-[1.35fr_1fr_1fr_0.8fr_auto] |
| 86 | `frontend/modules/dashboard/components/DashboardPerformanceOverviewTab.tsx:350` | css-token-drift/tailwind-arbitrary-value | grid-cols-[1.4fr,0.8fr] |
| 87 | `frontend/modules/settings/pages/SettingsHubPage.tsx:185` | css-token-drift/tailwind-arbitrary-value | grid-cols-[240px_minmax(0,1fr)] |
| 88 | `frontend/modules/vehicles/components/VehicleDetailsModal.tsx:239` | css-token-drift/tailwind-arbitrary-value | grid-cols-[9rem_1fr] |
| 89 | `frontend/modules/settings/components/ProjectSettings.tsx:380` | css-token-drift/tailwind-arbitrary-value | grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)] |
| 90 | `frontend/modules/settings/components/TelegramAudiencePanel.tsx:266` | css-token-drift/tailwind-arbitrary-value | grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)] |
| 91 | `frontend/modules/settings/components/ProjectSettings.tsx:496` | css-token-drift/tailwind-arbitrary-value | grid-cols-[minmax(0,1fr)_240px] |
| 92 | `frontend/modules/attendance/components/MonthlyRecord.tsx:454` | css-token-drift/tailwind-arbitrary-value | h-[40px] |
| 93 | `frontend/modules/dashboard/components/DashboardRiderProfileModal.tsx:72` | css-token-drift/tailwind-arbitrary-value | h-[90vh] |
| 94 | `frontend/shared/components/NotificationCenter.tsx:261` | css-token-drift/tailwind-arbitrary-value | max-h-[340px] |
| 95 | `frontend/modules/settings/components/TelegramAudiencePanel.tsx:287` | css-token-drift/tailwind-arbitrary-value | max-h-[390px] |
| 96 | `frontend/modules/attendance/components/PendingAttendanceRequestsBanner.tsx:461` | css-token-drift/tailwind-arbitrary-value | max-h-[420px] |
| 97 | `frontend/modules/employees/components/CommercialRecordsManager.tsx:328` | css-token-drift/tailwind-arbitrary-value | max-h-[430px] |
| 98 | `frontend/modules/salaries/components/SalarySlipTelegramDeliveryDialog.tsx:48` | css-token-drift/tailwind-arbitrary-value | max-h-[55vh] |
| 99 | `frontend/modules/wallet/components/WalletHistoryModal.tsx:198` | css-token-drift/tailwind-arbitrary-value | max-h-[60vh] |
| 100 | `frontend/modules/violations/components/ViolationTable.tsx:131` | css-token-drift/tailwind-arbitrary-value | max-h-[65vh] |
| 101 | `frontend/modules/employees/components/CommercialRecordsManager.tsx:232` | css-token-drift/tailwind-arbitrary-value | max-h-[calc(90vh-5rem)] |
| 102 | `frontend/shared/components/ui/dropdown-menu.tsx:276` | css-token-drift/tailwind-arbitrary-value | max-h-[min(24rem,var(--available-height,24rem))] |
| 103 | `frontend/modules/salaries/components/SalaryColumnVisibilityMenu.tsx:44` | css-token-drift/tailwind-arbitrary-value | max-h-[min(70vh,24rem)] |
| 104 | `frontend/modules/dashboard/components/DashboardRiderProfileModal.tsx:72` | css-token-drift/tailwind-arbitrary-value | max-w-[1200px] |
| 105 | `frontend/shared/components/AppLayout.tsx:90` | css-token-drift/tailwind-arbitrary-value | max-w-[12rem] |
| 106 | `frontend/modules/employees/components/table/EmployeeTableRenderers.tsx:90` | css-token-drift/tailwind-arbitrary-value | max-w-[135px] |
| 107 | `frontend/modules/leaves/pages/LeavesPage.tsx:153` | css-token-drift/tailwind-arbitrary-value | max-w-[1400px] |
| 108 | `frontend/modules/employees/components/add-modal/AddEmployeeComponents.tsx:231` | css-token-drift/tailwind-arbitrary-value | max-w-[150px] |
| 109 | `frontend/modules/violations/components/ViolationTable.tsx:197` | css-token-drift/tailwind-arbitrary-value | max-w-[260px] |
| 110 | `frontend/modules/fuel/components/FuelFilters.tsx:11` | css-token-drift/tailwind-arbitrary-value | max-w-[300px] |
| 111 | `frontend/modules/orders/components/OrdersSummaryTable.tsx:354` | css-token-drift/tailwind-arbitrary-value | max-w-[340px] |
| 112 | `frontend/modules/attendance/components/MonthlyRecord.tsx:134` | css-token-drift/tailwind-arbitrary-value | max-w-[425px] |
| 113 | `frontend/modules/wallet/components/WalletHistoryModal.tsx:196` | css-token-drift/tailwind-arbitrary-value | max-w-[500px] |
| 114 | `frontend/modules/orders/components/ShiftsTab.tsx:370` | css-token-drift/tailwind-arbitrary-value | max-w-[7.5rem] |
| 115 | `frontend/shared/components/layout/PageScaffold.tsx:44` | css-token-drift/tailwind-arbitrary-value | max-w-[70ch] |
| 116 | `frontend/modules/orders/components/OrdersSpreadsheetToolbar.tsx:262` | css-token-drift/tailwind-arbitrary-value | max-w-[7rem] |
| 117 | `frontend/modules/salaries/components/SalarySlipTemplateEditor.tsx:436` | css-token-drift/tailwind-arbitrary-value | max-w-[800px] |
| 118 | `frontend/modules/salaries/components/SalaryTableCells.tsx:118` | css-token-drift/tailwind-arbitrary-value | max-w-[calc(100vw-2rem)] |
| 119 | `frontend/modules/orders/components/OrdersSpreadsheetToolbar.tsx:272` | css-token-drift/tailwind-arbitrary-value | max-w-[min(100%,42rem)] |
| 120 | `frontend/modules/auth/pages/LoginPage.tsx:268` | css-token-drift/tailwind-arbitrary-value | min-h-[100dvh] |
| 121 | `frontend/modules/orders/pages/OrdersPage.tsx:83` | css-token-drift/tailwind-arbitrary-value | min-h-[240px] |
| 122 | `frontend/modules/employees/components/add-modal/EmployeeBasicInfoStep.tsx:417` | css-token-drift/tailwind-arbitrary-value | min-h-[28px] |
| 123 | `frontend/modules/attendance/components/BulkAttendanceDialog.tsx:147` | css-token-drift/tailwind-arbitrary-value | min-h-[400px] |
| 124 | `frontend/shared/components/PageGuard.tsx:20` | css-token-drift/tailwind-arbitrary-value | min-h-[40vh] |
| 125 | `frontend/modules/employees/pages/EmployeesPage.tsx:102` | css-token-drift/tailwind-arbitrary-value | min-h-[420px] |
| 126 | `frontend/modules/salaries/components/SalarySlipTemplateEditor.tsx:378` | css-token-drift/tailwind-arbitrary-value | min-h-[600px] |
| 127 | `frontend/shared/components/PageGuard.tsx:38` | css-token-drift/tailwind-arbitrary-value | min-h-[60vh] |
| 128 | `frontend/shared/components/ui/textarea.test.tsx:18` | css-token-drift/tailwind-arbitrary-value | min-h-[80px] |
| 129 | `frontend/modules/employees/components/tiers/TierEditableTable.tsx:177` | css-token-drift/tailwind-arbitrary-value | min-w-[1040px] |
| 130 | `frontend/modules/orders/components/OrdersSummaryTable.tsx:267` | css-token-drift/tailwind-arbitrary-value | min-w-[115px] |
| 131 | `frontend/modules/violations/components/ViolationReviewQueue.tsx:211` | css-token-drift/tailwind-arbitrary-value | min-w-[1400px] |
| 132 | `frontend/modules/orders/components/OrdersCellPopover.tsx:121` | css-token-drift/tailwind-arbitrary-value | min-w-[140px] |
| 133 | `frontend/modules/vehicles/components/MotorcyclePrintTable.tsx:87` | css-token-drift/tailwind-arbitrary-value | min-w-[14rem] |
| 134 | `frontend/modules/violations/components/ViolationTable.tsx:132` | css-token-drift/tailwind-arbitrary-value | min-w-[1500px] |
| 135 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:491` | css-token-drift/tailwind-arbitrary-value | min-w-[170px] |
| 136 | `frontend/modules/vehicles/pages/MotorcyclesPage.tsx:356` | css-token-drift/tailwind-arbitrary-value | min-w-[1820px] |
| 137 | `frontend/shared/components/NotificationCenter.tsx:218` | css-token-drift/tailwind-arbitrary-value | min-w-[18px] |
| 138 | `frontend/modules/vehicles/components/MotorcyclePrintTable.tsx:86` | css-token-drift/tailwind-arbitrary-value | min-w-[18rem] |
| 139 | `frontend/shared/components/ui/pagination.tsx:156` | css-token-drift/tailwind-arbitrary-value | min-w-[2.75rem] |
| 140 | `frontend/modules/orders/components/MonthSummaryStats.tsx:84` | css-token-drift/tailwind-arbitrary-value | min-w-[210px] |
| 141 | `frontend/modules/vehicles/components/MotorcyclePrintTable.tsx:41` | css-token-drift/tailwind-arbitrary-value | min-w-[2200px] |
| 142 | `frontend/shared/components/ui/pagination.tsx:156` | css-token-drift/tailwind-arbitrary-value | min-w-[2rem] |
| 143 | `frontend/modules/finance/components/FinanceTransactionTable.tsx:123` | css-token-drift/tailwind-arbitrary-value | min-w-[300px] |
| 144 | `frontend/modules/orders/components/OrdersMonthNavigator.tsx:17` | css-token-drift/tailwind-arbitrary-value | min-w-[30px] |
| 145 | `frontend/modules/salaries/components/schemes/SchemeSnapshotPinPanel.tsx:212` | css-token-drift/tailwind-arbitrary-value | min-w-[4.25rem] |
| 146 | `frontend/modules/fuel/components/FuelSummaryTable.tsx:25` | css-token-drift/tailwind-arbitrary-value | min-w-[40px] |
| 147 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx:291` | css-token-drift/tailwind-arbitrary-value | min-w-[560px] |
| 148 | `frontend/modules/fuel/components/FuelMetricTable.tsx:132` | css-token-drift/tailwind-arbitrary-value | min-w-[60px] |
| 149 | `frontend/modules/maintenance/components/SparePartsTab.tsx:448` | css-token-drift/tailwind-arbitrary-value | min-w-[640px] |
| 150 | `frontend/modules/dashboard/components/DashboardWeeklyBestDaysCard.tsx:303` | css-token-drift/tailwind-arbitrary-value | min-w-[65px] |
| 151 | `frontend/modules/maintenance/components/InvoicesWorkspaceTab.tsx:254` | css-token-drift/tailwind-arbitrary-value | min-w-[680px] |
| 152 | `frontend/modules/vehicles/components/VehicleAssignmentTable.tsx:50` | css-token-drift/tailwind-arbitrary-value | min-w-[800px] |
| 153 | `frontend/modules/orders/components/OrdersSummaryTable.tsx:263` | css-token-drift/tailwind-arbitrary-value | min-w-[80px] |
| 154 | `frontend/modules/violations/components/RentalViolationChargesTab.tsx:228` | css-token-drift/tailwind-arbitrary-value | min-w-[900px] |
| 155 | `frontend/modules/settings/components/UsersManagementTab.tsx:68` | css-token-drift/tailwind-arbitrary-value | min-w-[920px] |
| 156 | `frontend/modules/fuel/components/FuelSummaryTable.tsx:106` | css-token-drift/tailwind-arbitrary-value | min-w-[95px] |
| 157 | `frontend/modules/apps/components/AppCard.tsx:139` | css-token-drift/tailwind-arbitrary-value | min-w-[96px] |
| 158 | `frontend/modules/employees/components/CommercialRecordsManager.tsx:329` | css-token-drift/tailwind-arbitrary-value | min-w-[980px] |
| 159 | `frontend/modules/maintenance/components/MaintenanceLogsTab.tsx:256` | css-token-drift/tailwind-arbitrary-value | min-w-[min(100%,16rem)] |
| 160 | `frontend/shared/components/AppLayout.tsx:28` | css-token-drift/tailwind-arbitrary-value | ml-[var(--app-sidebar-width)] |
| 161 | `frontend/shared/components/AppLayout.tsx:27` | css-token-drift/tailwind-arbitrary-value | mr-[var(--app-sidebar-width)] |
| 162 | `frontend/modules/leaves/pages/LeavesPage.tsx:271` | css-token-drift/tailwind-arbitrary-value | pe-[3.5rem] |
| 163 | `frontend/shared/components/ui/progress-indicators.tsx:83` | css-token-drift/tailwind-arbitrary-value | rotate-[-90deg] |
| 164 | `frontend/modules/employees/components/table/EmployeeTableFilters.tsx:83` | css-token-drift/tailwind-arbitrary-value | rounded-[3px] |
| 165 | `frontend/modules/employees/components/EmployeeInlineEditors.tsx:350` | css-token-drift/tailwind-arbitrary-value | rounded-[4px] |
| 166 | `frontend/shared/components/ui/scroll-area.tsx:23` | css-token-drift/tailwind-arbitrary-value | rounded-[inherit] |
| 167 | `frontend/modules/employees/components/add-modal/AddEmployeeComponents.tsx:211` | css-token-drift/tailwind-arbitrary-value | scale-[0.99] |
| 168 | `frontend/shared/components/ui/tabs.tsx:164` | css-token-drift/tailwind-arbitrary-value | shadow-[0_1px_2px_rgba(14,24,48,0.08)] |
| 169 | `frontend/modules/orders/components/DailyAppReportTab.tsx:138` | css-token-drift/tailwind-arbitrary-value | shadow-[1px_0_0_0_hsl(var(--border))] |
| 170 | `frontend/modules/orders/components/DailyAppReportTab.tsx:158` | css-token-drift/tailwind-arbitrary-value | shadow-[1px_0_0_0_hsl(var(--border)/0.4)] |
| 171 | `frontend/modules/salaries/components/SalarySortIcon.tsx:11` | css-token-drift/tailwind-arbitrary-value | size-[10px] |
| 172 | `frontend/modules/employees/components/tiers/TierComponents.tsx:103` | css-token-drift/tailwind-arbitrary-value | size-[11px] |
| 173 | `frontend/shared/components/ui/select.tsx:197` | css-token-drift/tailwind-arbitrary-value | text-[hsl(var(--placeholder-foreground))] |
| 174 | `frontend/shared/components/ui/ColorBadge.tsx:25` | css-token-drift/tailwind-arbitrary-value | text-[var(--cfg)] |
| 175 | `frontend/modules/alerts/components/AlertCard.tsx:51` | css-token-drift/tailwind-arbitrary-value | text-[var(--ds-error)] |
| 176 | `frontend/modules/auth/pages/LoginPage.tsx:111` | css-token-drift/tailwind-arbitrary-value | tracking-[0.08em] |
| 177 | `frontend/shared/components/ui/date-field.tsx:117` | css-token-drift/tailwind-arbitrary-value | transition-[background-color,border-color,box-shadow] |
| 178 | `frontend/shared/components/ui/steps.tsx:198` | css-token-drift/tailwind-arbitrary-value | transition-[background-color,border-color,color,box-shadow,transform] |
| 179 | `frontend/shared/components/sidebar/SidebarNav.tsx:30` | css-token-drift/tailwind-arbitrary-value | transition-[background-color,color] |
| 180 | `frontend/shared/components/ui/multi-select.tsx:126` | css-token-drift/tailwind-arbitrary-value | transition-[border-color,background-color,box-shadow] |
| 181 | `frontend/shared/components/GlobalSearch.tsx:130` | css-token-drift/tailwind-arbitrary-value | transition-[border-color,background-color] |
| 182 | `frontend/shared/components/ui/combobox.tsx:193` | css-token-drift/tailwind-arbitrary-value | transition-[border-color,box-shadow] |
| 183 | `frontend/shared/components/ui/bento-grid.tsx:92` | css-token-drift/tailwind-arbitrary-value | transition-[box-shadow,border-color] |
| 184 | `frontend/shared/components/ui/tabs.tsx:164` | css-token-drift/tailwind-arbitrary-value | transition-[color,background-color,border-color,box-shadow] |
| 185 | `frontend/modules/orders/components/OrdersGridTable.tsx:213` | css-token-drift/tailwind-arbitrary-value | transition-[filter] |
| 186 | `frontend/shared/components/ui/switch.tsx:78` | css-token-drift/tailwind-arbitrary-value | transition-[margin-inline-start] |
| 187 | `frontend/shared/components/ui/steps.tsx:162` | css-token-drift/tailwind-arbitrary-value | transition-[opacity,box-shadow] |
| 188 | `frontend/shared/components/ui/progress-indicators.tsx:101` | css-token-drift/tailwind-arbitrary-value | transition-[stroke-dashoffset] |
| 189 | `frontend/modules/apps/components/AppCard.tsx:54` | css-token-drift/tailwind-arbitrary-value | transition-[transform,box-shadow,filter,opacity,border-color] |
| 190 | `frontend/modules/employees/components/tiers/TierEditableTable.tsx:62` | css-token-drift/tailwind-arbitrary-value | w-[11%] |
| 191 | `frontend/modules/employees/components/tiers/TierEditableTable.tsx:61` | css-token-drift/tailwind-arbitrary-value | w-[12%] |
| 192 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:393` | css-token-drift/tailwind-arbitrary-value | w-[140px] |
| 193 | `frontend/modules/employees/components/tiers/TierEditableTable.tsx:59` | css-token-drift/tailwind-arbitrary-value | w-[15%] |
| 194 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:405` | css-token-drift/tailwind-arbitrary-value | w-[150px] |
| 195 | `frontend/modules/settings/components/UsersManagementTab.tsx:149` | css-token-drift/tailwind-arbitrary-value | w-[170px] |
| 196 | `frontend/modules/employees/components/tiers/TierEditableTable.tsx:60` | css-token-drift/tailwind-arbitrary-value | w-[20%] |
| 197 | `frontend/shared/components/AppSidebar.tsx:254` | css-token-drift/tailwind-arbitrary-value | w-[248px] |
| 198 | `frontend/modules/leaves/pages/LeavesPage.tsx:263` | css-token-drift/tailwind-arbitrary-value | w-[260px] |
| 199 | `frontend/modules/alerts/pages/AlertsPage.tsx:340` | css-token-drift/tailwind-arbitrary-value | w-[26rem] |
| 200 | `frontend/modules/settings/components/PermissionsMatrixTab.tsx:201` | css-token-drift/tailwind-arbitrary-value | w-[34%] |
| 201 | `frontend/shared/components/ui/button.tsx:55` | css-token-drift/tailwind-arbitrary-value | w-[38px] |
| 202 | `frontend/shared/components/sidebar/SidebarNav.tsx:71` | css-token-drift/tailwind-arbitrary-value | w-[3px] |
| 203 | `frontend/modules/orders/components/OrdersCellPopover.tsx:155` | css-token-drift/tailwind-arbitrary-value | w-[4.5rem] |
| 204 | `frontend/modules/auth/pages/LoginPage.tsx:269` | css-token-drift/tailwind-arbitrary-value | w-[600px] |
| 205 | `frontend/shared/components/AppSidebar.tsx:254` | css-token-drift/tailwind-arbitrary-value | w-[64px] |
| 206 | `frontend/modules/settings/components/ActivityLogPagination.tsx:122` | css-token-drift/tailwind-arbitrary-value | w-[76px] |
| 207 | `frontend/modules/salaries/components/schemes/SchemeSnapshotPinPanel.tsx:108` | css-token-drift/tailwind-arbitrary-value | w-[88px] |
| 208 | `frontend/modules/employees/components/EmployeeKPIs.tsx:205` | css-token-drift/tailwind-arbitrary-value | w-[90vw] |
| 209 | `frontend/shared/components/ui/select.tsx:32` | css-token-drift/tailwind-arbitrary-value | w-[92px] |
| 210 | `frontend/modules/dashboard/components/DashboardRiderProfileModal.tsx:72` | css-token-drift/tailwind-arbitrary-value | w-[95vw] |
| 211 | `frontend/shared/components/ui/date-picker-range.tsx:205` | css-token-drift/tailwind-arbitrary-value | w-[min(18rem,calc(100vw-2rem))] |
| 212 | `frontend/modules/salaries/components/SalaryColumnVisibilityMenu.tsx:43` | css-token-drift/tailwind-arbitrary-value | w-[min(22rem,calc(100vw-2rem))] |
| 213 | `frontend/shared/components/AppSidebar.tsx:253` | css-token-drift/tailwind-arbitrary-value | w-[min(86vw,320px)] |
| 214 | `frontend/modules/employees/components/EmployeeActionsBar.tsx:166` | css-token-drift/tailwind-arbitrary-value | w-[min(92vw,420px)] |
| 215 | `frontend/shared/components/AppLayout.tsx:54` | css-token-drift/tailwind-arbitrary-value | z-[100] |
| 216 | `frontend/app/styles/components.css:72` | css-token-drift/raw-style-value | font-size font-size: .75rem |
| 217 | `frontend/app/styles/components.css:181` | css-token-drift/raw-style-value | font-size font-size: .75rem |
| 218 | `frontend/app/styles/components.css:410` | css-token-drift/raw-style-value | font-size font-size: .75rem |
| 219 | `frontend/app/styles/components.css:594` | css-token-drift/raw-style-value | font-size font-size: .875rem |
| 220 | `frontend/app/styles/components.css:642` | css-token-drift/raw-style-value | font-size font-size: .875rem |
| 221 | `frontend/app/styles/components.css:24` | css-selector-complexity/complex-selector | selector complexity 8 |
| 222 | `frontend/app/styles/components.css:32` | css-selector-complexity/complex-selector | selector complexity 7 |
| 223 | `frontend/app/styles/components.css:103` | css-selector-complexity/complex-selector | selector complexity 18 |
| 224 | `frontend/app/styles/components.css:106` | css-selector-complexity/complex-selector | selector complexity 12 |
| 225 | `frontend/app/styles/components.css:115` | css-selector-complexity/complex-selector | selector complexity 9 |
| 226 | `frontend/app/styles/components.css:133` | css-selector-complexity/complex-selector | selector complexity 7 |
| 227 | `frontend/app/styles/components.css:138` | css-selector-complexity/complex-selector | selector complexity 9 |
| 228 | `frontend/app/styles/components.css:143` | css-selector-complexity/complex-selector | selector complexity 5 |
| 229 | `frontend/app/styles/components.css:181` | css-selector-complexity/complex-selector | selector complexity 5 |
| 230 | `frontend/app/styles/components.css:189` | css-selector-complexity/complex-selector | selector complexity 5 |
| 231 | `frontend/app/styles/components.css:196` | css-selector-complexity/complex-selector | selector complexity 5 |
| 232 | `frontend/app/styles/components.css:200` | css-selector-complexity/important-density | 1 !important declaration across 2 declarations |
| 233 | `frontend/app/styles/components.css:204` | css-selector-complexity/complex-selector | selector complexity 7 |
| 234 | `frontend/app/styles/components.css:208` | css-selector-complexity/important-density | 1 !important declaration across 1 declaration |
| 235 | `frontend/app/styles/components.css:212` | css-selector-complexity/important-density | 2 !important declarations across 2 declarations |
| 236 | `frontend/app/styles/components.css:217` | css-selector-complexity/complex-selector | selector complexity 5 |
| 237 | `frontend/app/styles/components.css:222` | css-selector-complexity/important-density | 1 !important declaration across 1 declaration |
| 238 | `frontend/app/styles/components.css:226` | css-selector-complexity/important-density | 1 !important declaration across 2 declarations |
| 239 | `frontend/app/styles/components.css:231` | css-selector-complexity/complex-selector | selector complexity 6 |
| 240 | `frontend/app/styles/components.css:235` | css-selector-complexity/complex-selector | selector complexity 9 |
| 241 | `frontend/app/styles/components.css:266` | css-selector-complexity/complex-selector | selector complexity 5 |
| 242 | `frontend/app/styles/components.css:269` | css-selector-complexity/complex-selector | selector complexity 6 |
| 243 | `frontend/app/styles/components.css:275` | css-selector-complexity/complex-selector | selector complexity 6 |
| 244 | `frontend/app/styles/components.css:284` | css-selector-complexity/important-density | 1 !important declaration across 4 declarations |
| 245 | `frontend/app/styles/components.css:302` | css-selector-complexity/important-density | 1 !important declaration across 3 declarations |
| 246 | `frontend/app/styles/components.css:307` | css-selector-complexity/complex-selector | selector complexity 6 |
| 247 | `frontend/app/styles/components.css:310` | css-selector-complexity/important-density | 1 !important declaration across 2 declarations |
| 248 | `frontend/app/styles/components.css:314` | css-selector-complexity/complex-selector | selector complexity 5 |
| 249 | `frontend/app/styles/components.css:329` | css-selector-complexity/complex-selector | selector complexity 5 |
| 250 | `frontend/app/styles/components.css:367` | css-selector-complexity/complex-selector | selector complexity 5 |
| 251 | `frontend/app/styles/components.css:377` | css-selector-complexity/complex-selector | selector complexity 5 |
| 252 | `frontend/app/styles/components.css:381` | css-selector-complexity/complex-selector | selector complexity 6 |
| 253 | `frontend/app/styles/components.css:384` | css-selector-complexity/complex-selector | selector complexity 6 |
| 254 | `frontend/app/styles/components.css:385` | css-selector-complexity/complex-selector | selector complexity 5 |
| 255 | `frontend/app/styles/components.css:390` | css-selector-complexity/complex-selector | selector complexity 5 |
| 256 | `frontend/app/styles/components.css:396` | css-selector-complexity/important-density | 1 !important declaration across 5 declarations |
| 257 | `frontend/app/styles/components.css:410` | css-selector-complexity/complex-selector | selector complexity 5 |
| 258 | `frontend/app/styles/components.css:424` | css-selector-complexity/complex-selector | selector complexity 5 |
| 259 | `frontend/app/styles/components.css:431` | css-selector-complexity/complex-selector | selector complexity 6 |
| 260 | `frontend/app/styles/components.css:436` | css-selector-complexity/complex-selector | selector complexity 14 |
| 261 | `frontend/app/styles/components.css:445` | css-selector-complexity/complex-selector | selector complexity 14 |
| 262 | `frontend/app/styles/components.css:448` | css-selector-complexity/complex-selector | selector complexity 8 |
| 263 | `frontend/app/styles/components.css:458` | css-selector-complexity/complex-selector | selector complexity 7 |
| 264 | `frontend/app/styles/components.css:461` | css-selector-complexity/complex-selector | selector complexity 7 |
| 265 | `frontend/app/styles/components.css:465` | css-selector-complexity/complex-selector | selector complexity 7 |
| 266 | `frontend/app/styles/components.css:469` | css-selector-complexity/complex-selector | selector complexity 8 |
| 267 | `frontend/app/styles/components.css:472` | css-selector-complexity/complex-selector | selector complexity 9 |
| 268 | `frontend/app/styles/components.css:580` | css-selector-complexity/complex-selector | selector complexity 6 |
| 269 | `frontend/app/styles/components.css:584` | css-selector-complexity/important-density | 1 !important declaration across 1 declaration |
| 270 | `frontend/app/styles/components.css:681` | css-selector-complexity/high-specificity | specificity 1-1-0 |
| 271 | `frontend/app/styles/components.css:685` | css-selector-complexity/high-specificity | specificity 1-1-0 |
| 272 | `frontend/app/styles/components.css:697` | css-selector-complexity/important-density | 1 !important declaration across 1 declaration |
| 273 | `frontend/app/styles/components.css:729` | css-selector-complexity/important-density | 1 !important declaration across 1 declaration |
| 274 | `frontend/app/styles/components.css:742` | css-selector-complexity/important-density | 4 !important declarations across 4 declarations |
| 275 | `frontend/app/styles/components.css:750` | css-selector-complexity/important-density | 6 !important declarations across 6 declarations |
| 276 | `frontend/app/styles/components.css:761` | css-selector-complexity/important-density | 5 !important declarations across 5 declarations |
| 277 | `frontend/app/styles/components.css:780` | css-selector-complexity/important-density | 2 !important declarations across 2 declarations |
| 278 | `frontend/app/styles/components.css:794` | css-selector-complexity/important-density | 3 !important declarations across 3 declarations |
| 279 | `frontend/app/styles/components.css:799` | css-selector-complexity/important-density | 5 !important declarations across 5 declarations |
| 280 | `frontend/app/styles/components.css:806` | css-selector-complexity/important-density | 2 !important declarations across 2 declarations |
| 281 | `frontend/app/styles/components.css:810` | css-selector-complexity/important-density | 1 !important declaration across 1 declaration |
| 282 | `frontend/app/styles/index.css:336` | css-selector-complexity/complex-selector | selector complexity 15 |
| 283 | `frontend/app/styles/index.css:414` | css-selector-complexity/complex-selector | selector complexity 8 |
| 284 | `frontend/app/styles/index.css:418` | css-selector-complexity/complex-selector | selector complexity 7 |
| 285 | `frontend/app/styles/index.css:422` | css-selector-complexity/complex-selector | selector complexity 9 |
| 286 | `frontend/app/styles/index.css:435` | css-selector-complexity/important-density | 4 !important declarations across 4 declarations |
| 287 | `frontend/app/styles/index.css:446` | css-selector-complexity/important-density | 2 !important declarations across 4 declarations |
| 288 | `frontend/app/styles/components.css:36` | css-dead-surface/unreferenced-css-class | ds-section-header |
| 289 | `frontend/app/styles/components.css:44` | css-dead-surface/unreferenced-css-class | ds-section-body |
| 290 | `frontend/app/styles/components.css:47` | css-dead-surface/unreferenced-css-class | ds-toolbar |
| 291 | `frontend/app/styles/components.css:58` | css-dead-surface/unreferenced-css-class | ds-control |
| 292 | `frontend/app/styles/components.css:64` | css-dead-surface/unreferenced-css-class | ds-table-surface |
| 293 | `frontend/app/styles/components.css:72` | css-dead-surface/unreferenced-css-class | ds-chip |
| 294 | `frontend/app/styles/components.css:133` | css-dead-surface/unreferenced-css-class | table-wrapper |
| 295 | `frontend/app/styles/components.css:143` | css-dead-surface/unreferenced-css-class | chart-card |
| 296 | `frontend/app/styles/components.css:143` | css-dead-surface/unreferenced-css-class | metric-card |
| 297 | `frontend/app/styles/components.css:143` | css-dead-surface/unreferenced-css-class | tailcard |
| 298 | `frontend/app/styles/components.css:152` | css-dead-surface/unreferenced-css-class | chart-card-header |
| 299 | `frontend/app/styles/components.css:156` | css-dead-surface/unreferenced-css-class | chart-card-title |
| 300 | `frontend/app/styles/components.css:239` | css-dead-surface/unreferenced-css-class | ta-th-center |
| 301 | `frontend/app/styles/components.css:261` | css-dead-surface/unreferenced-css-class | ta-td-center |
| 302 | `frontend/app/styles/components.css:549` | css-dead-surface/unreferenced-css-class | icon-box |
| 303 | `frontend/app/styles/components.css:552` | css-dead-surface/unreferenced-css-class | icon-box-sm |
| 304 | `frontend/app/styles/components.css:556` | css-dead-surface/unreferenced-css-class | glass-card |
| 305 | `frontend/app/styles/components.css:562` | css-dead-surface/unreferenced-css-class | filter-bar |
| 306 | `frontend/app/styles/components.css:567` | css-dead-surface/unreferenced-css-class | btn-responsive |
| 307 | `frontend/app/styles/components.css:568` | css-dead-surface/unreferenced-css-class | stats-grid |
| 308 | `frontend/app/styles/components.css:571` | css-dead-surface/unreferenced-css-class | cards-grid |
| 309 | `frontend/app/styles/components.css:583` | css-dead-surface/unreferenced-css-class | ambient-glow-orb |
| 310 | `frontend/app/styles/components.css:584` | css-dead-surface/unreferenced-css-class | micro-glass-header |
| 311 | `frontend/app/styles/components.css:587` | css-dead-surface/unreferenced-css-class | ds-card |
| 312 | `frontend/app/styles/components.css:594` | css-dead-surface/unreferenced-css-class | ds-btn |
| 313 | `frontend/app/styles/components.css:617` | css-dead-surface/unreferenced-css-class | ds-btn--primary |
| 314 | `frontend/app/styles/components.css:626` | css-dead-surface/unreferenced-css-class | ds-btn--secondary |
| 315 | `frontend/app/styles/components.css:631` | css-dead-surface/unreferenced-css-class | ds-btn--danger |
| 316 | `frontend/app/styles/components.css:636` | css-dead-surface/unreferenced-css-class | ds-btn--ghost |
| 317 | `frontend/app/styles/components.css:677` | css-dead-surface/unreferenced-css-class | card-lift |
| 318 | `frontend/app/styles/components.css:693` | css-dead-surface/unreferenced-css-class | animate-fade-in-rtl |
| 319 | `frontend/app/styles/components.css:729` | css-dead-surface/unreferenced-css-class | no-print |
| 320 | `frontend/app/styles/components.css:732` | css-dead-surface/unreferenced-css-class | keep-print |
| 321 | `frontend/app/styles/components.css:734` | css-dead-surface/unreferenced-css-class | theme-toggle |
| 322 | `frontend/app/styles/components.css:735` | css-dead-surface/unreferenced-css-class | offline-indicator |
| 323 | `frontend/app/styles/components.css:736` | css-dead-surface/unreferenced-css-class | chat-widget |
| 324 | `frontend/app/styles/components.css:750` | css-dead-surface/unreferenced-css-class | print-content |
| 325 | `frontend/app/styles/components.css:751` | css-dead-surface/unreferenced-css-class | print-full |
| 326 | `frontend/app/styles/components.css:786` | css-dead-surface/unreferenced-css-class | print-break |
| 327 | `frontend/app/styles/components.css:789` | css-dead-surface/unreferenced-css-class | print-no-break |
| 328 | `frontend/app/styles/index.css:354` | css-dead-surface/unreferenced-css-class | bg-noise |

<a id="a11"></a>

## A11 — مخالفات DESIGN.md من `npm run audit:ui` (كلها من غير baseline) (185)

أنواع info: ‏`mobile-collapse` شبكة أعمدة تحت 768px، ‏`three-equal-cards` تلات كروت متساوية (ممنوعة في القسم 5)، ‏`raw-palette` ألوان خام، ‏`pulse-loader`، ‏`z-index-arbitrary`.

| # | المكان | الخطورة | القاعدة | الوصف | النص |
|---:|---|---|---|---|---|
| 1 | `frontend/shared/components/SummaryMetricCard.tsx:44` | error | pulse-loader | animate-pulse بدل Skeleton | animate-pulse |
| 2 | `frontend/modules/settings/pages/SettingsHubPage.tsx:118` | warning | physical-direction | اتجاه فيزيائي في تطبيق RTL | border-l |
| 3 | `frontend/modules/settings/pages/SettingsHubPage.tsx:130` | warning | physical-direction | اتجاه فيزيائي في تطبيق RTL | border-r |
| 4 | `frontend/shared/components/ui/autocomplete.tsx:66` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 5 | `frontend/shared/components/ui/autocomplete.tsx:69` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 6 | `frontend/shared/components/ui/autocomplete.tsx:77` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 7 | `frontend/shared/components/ui/date-field.tsx:128` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 8 | `frontend/shared/components/ui/date-field.tsx:144` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 9 | `frontend/shared/components/ui/date-field.tsx:145` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 10 | `frontend/shared/components/ui/dropdown-menu.tsx:199` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 11 | `frontend/shared/components/ui/dropdown-menu.tsx:272` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 12 | `frontend/shared/components/ui/dropdown-menu.tsx:276` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 13 | `frontend/shared/components/ui/field-chrome.ts:30` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 14 | `frontend/shared/components/ui/field-chrome.ts:54` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 15 | `frontend/shared/components/ui/modal-shell.tsx:197` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 16 | `frontend/shared/components/ui/popover.tsx:104` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 17 | `frontend/shared/components/ui/popover.tsx:112` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 18 | `frontend/shared/components/ui/select.tsx:205` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 19 | `frontend/shared/components/ui/select.tsx:209` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 20 | `frontend/shared/components/ui/select.tsx:220` | warning | focus-outline-removed | إزالة outline بدون حلقة focus | outline-none |
| 21 | `frontend/shared/components/ui/sheet.tsx:48` | warning | physical-direction | اتجاه فيزيائي في تطبيق RTL | ml-auto |
| 22 | `frontend/shared/components/ui/sheet.tsx:49` | warning | physical-direction | اتجاه فيزيائي في تطبيق RTL | mr-auto |
| 23 | `frontend/shared/components/ui/switch.tsx:78` | warning | animate-layout-property | تحريك width/height/top/left | transition-[margin-inline-start] |
| 24 | `frontend/modules/advances/components/AdvanceEditDialog.tsx:92` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 25 | `frontend/modules/advances/components/AdvanceInlineEntry.tsx:120` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 26 | `frontend/modules/advances/components/AdvanceTransactionSummary.tsx:18` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 27 | `frontend/modules/advances/components/ResidencyFinesPanel.tsx:119` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 28 | `frontend/modules/advances/components/ResidencyFinesPanel.tsx:287` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 29 | `frontend/modules/advances/pages/AdvancesPage.tsx:217` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 30 | `frontend/modules/alerts/components/AlertCard.tsx:83` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 31 | `frontend/modules/alerts/components/AlertCard.tsx:83` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 32 | `frontend/modules/alerts/components/AlertWorkflowDialog.tsx:116` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 33 | `frontend/modules/alerts/components/AlertsPageSections.tsx:74` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 34 | `frontend/modules/alerts/components/AlertsSummaryCards.tsx:146` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 35 | `frontend/modules/alerts/components/AlertsSummaryCards.tsx:146` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 36 | `frontend/modules/apps/components/AppModal.tsx:100` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 37 | `frontend/modules/apps/pages/AppSettingsPage.tsx:72` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | lg:grid-cols-3 |
| 38 | `frontend/modules/apps/pages/AppSettingsPage.tsx:171` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | lg:grid-cols-3 |
| 39 | `frontend/modules/apps/pages/AppsPage.tsx:42` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 40 | `frontend/modules/apps/pages/AppsPage.tsx:143` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 41 | `frontend/modules/apps/pages/AppsPage.tsx:143` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 42 | `frontend/modules/apps/pages/AppsPage.tsx:163` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 43 | `frontend/modules/apps/pages/AppsPage.tsx:163` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 44 | `frontend/modules/attendance/components/BulkAttendanceDialog.tsx:112` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 45 | `frontend/modules/attendance/components/BulkAttendanceDialog.tsx:132` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 46 | `frontend/modules/attendance/components/MonthlyRecord.tsx:158` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 47 | `frontend/modules/auth/pages/LoginPage.tsx:152` | info | pulse-loader | animate-pulse بدل Skeleton | animate-pulse |
| 48 | `frontend/modules/auth/pages/LoginPage.tsx:153` | info | pulse-loader | animate-pulse بدل Skeleton | animate-pulse |
| 49 | `frontend/modules/auth/pages/LoginPage.tsx:154` | info | pulse-loader | animate-pulse بدل Skeleton | animate-pulse |
| 50 | `frontend/modules/dashboard/components/DashboardAIInsightsBanner.tsx:171` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 51 | `frontend/modules/dashboard/components/DashboardAIInsightsBanner.tsx:171` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 52 | `frontend/modules/dashboard/components/DashboardAIInsightsBanner.tsx:247` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 53 | `frontend/modules/dashboard/components/DashboardFleetCommitmentCard.tsx:165` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 54 | `frontend/modules/dashboard/components/DashboardFleetCommitmentCard.tsx:232` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 55 | `frontend/modules/dashboard/components/DashboardFleetCommitmentCard.tsx:305` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 56 | `frontend/modules/dashboard/components/DashboardFleetCommitmentCard.tsx:305` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 57 | `frontend/modules/dashboard/components/DashboardLeaderboardShowcase.tsx:55` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 58 | `frontend/modules/dashboard/components/DashboardLeaderboardShowcase.tsx:127` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 59 | `frontend/modules/dashboard/components/DashboardPerformanceAlertsRadar.tsx:89` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | xl:grid-cols-3 |
| 60 | `frontend/modules/dashboard/components/DashboardPerformanceOverviewTab.tsx:181` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | xl:grid-cols-3 |
| 61 | `frontend/modules/dashboard/components/DashboardPerformanceOverviewTab.tsx:203` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | xl:grid-cols-3 |
| 62 | `frontend/modules/dashboard/components/DashboardPerformanceOverviewTab.tsx:330` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 63 | `frontend/modules/dashboard/components/DashboardPerformanceOverviewTab.tsx:330` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 64 | `frontend/modules/dashboard/components/DashboardRiderProfileModal.tsx:24` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 65 | `frontend/modules/dashboard/components/DashboardTargetPacingCard.tsx:196` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 66 | `frontend/modules/dashboard/components/RiderProfilePerformanceCard.tsx:357` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 67 | `frontend/modules/dashboard/components/RiderProfilePerformanceCard.tsx:357` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 68 | `frontend/modules/employees/components/EmployeeActionsBar.tsx:78` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 69 | `frontend/modules/employees/components/EmployeeKPIs.tsx:80` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 70 | `frontend/modules/employees/components/EmployeeKPIs.tsx:86` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 71 | `frontend/modules/employees/components/EmployeeKPIs.tsx:86` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 72 | `frontend/modules/employees/components/EmployeeKPIs.tsx:96` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 73 | `frontend/modules/employees/components/EmployeeKPIs.tsx:113` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 74 | `frontend/modules/employees/components/EmployeeKPIs.tsx:113` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 75 | `frontend/modules/employees/components/EmployeeKPIs.tsx:122` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 76 | `frontend/modules/employees/components/EmployeeKPIs.tsx:122` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 77 | `frontend/modules/employees/components/EmployeeKPIs.tsx:136` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | lg:grid-cols-3 |
| 78 | `frontend/modules/employees/components/EmployeeKPIs.tsx:386` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-400 |
| 79 | `frontend/modules/employees/components/EmployeeKPIs.tsx:392` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-400 |
| 80 | `frontend/modules/employees/components/add-modal/EmployeeBasicInfoStep.tsx:74` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 81 | `frontend/modules/employees/components/add-modal/EmployeeDocumentsStep.tsx:86` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 82 | `frontend/modules/employees/components/add-modal/EmployeeResidencyStep.tsx:21` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 83 | `frontend/modules/employees/components/profile/EmployeeBasicDetails.tsx:63` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 84 | `frontend/modules/employees/components/profile/EmployeeBasicDetails.tsx:63` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | lg:grid-cols-3 |
| 85 | `frontend/modules/employees/components/profile/EmployeeDocuments.tsx:121` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 86 | `frontend/modules/employees/components/profile/EmployeeOrdersSection.tsx:50` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 87 | `frontend/modules/employees/components/profile/EmployeeSalaryHistorySection.tsx:43` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 88 | `frontend/modules/employees/components/tiers/TierFormDialog.tsx:78` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 89 | `frontend/modules/employees/components/tiers/TierPageSections.tsx:142` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 90 | `frontend/modules/finance/components/FinanceInsights.tsx:30` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 91 | `frontend/modules/finance/components/FinancePageSections.tsx:38` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 92 | `frontend/modules/finance/components/TreasuryAddTransactionForm.tsx:71` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 93 | `frontend/modules/fuel/components/FuelStats.tsx:17` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 94 | `frontend/modules/fuel/components/FuelStats.tsx:17` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 95 | `frontend/modules/fuel/components/FuelStats.tsx:28` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 96 | `frontend/modules/fuel/components/FuelStats.tsx:28` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 97 | `frontend/modules/fuel/components/FuelStats.tsx:37` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 98 | `frontend/modules/leaves/components/LeaveRequestDialog.tsx:217` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 99 | `frontend/modules/leaves/pages/LeavesPage.tsx:166` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 100 | `frontend/modules/maintenance/components/AddMaintenanceModal.tsx:196` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 101 | `frontend/modules/maintenance/components/AddMaintenanceModal.tsx:219` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 102 | `frontend/modules/maintenance/components/InvoiceUploadModal.tsx:227` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 103 | `frontend/modules/maintenance/components/InvoicesWorkspaceTab.tsx:134` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 104 | `frontend/modules/maintenance/components/InvoicesWorkspaceTab.tsx:248` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 105 | `frontend/modules/maintenance/components/MaintenanceLogsTab.tsx:209` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | xl:grid-cols-3 |
| 106 | `frontend/modules/maintenance/components/MaintenanceLogsTab.tsx:302` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | xl:grid-cols-3 |
| 107 | `frontend/modules/maintenance/components/SparePartsTab.tsx:183` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 108 | `frontend/modules/maintenance/components/SparePartsTab.tsx:213` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 109 | `frontend/modules/maintenance/components/SparePartsTab.tsx:375` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 110 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:500` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 111 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:314` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 112 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:314` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 113 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:371` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 114 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:371` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 115 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:505` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 116 | `frontend/modules/orders/components/TelegramOrdersSendDialog.tsx:134` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 117 | `frontend/modules/orders/components/TelegramOrdersSendDialog.tsx:366` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 118 | `frontend/modules/orders/components/TelegramOrdersSendDialog.tsx:414` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 119 | `frontend/modules/salaries/components/OrderDetailsModal.tsx:77` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 120 | `frontend/modules/salaries/components/PayslipModal.tsx:164` | info | pulse-loader | animate-pulse بدل Skeleton | animate-pulse |
| 121 | `frontend/modules/salaries/components/SalaryActionsBar.tsx:239` | info | pulse-loader | animate-pulse بدل Skeleton | animate-pulse |
| 122 | `frontend/modules/salaries/components/SalaryCardsView.tsx:50` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 123 | `frontend/modules/salaries/components/SalaryCardsView.tsx:50` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | lg:grid-cols-3 |
| 124 | `frontend/modules/salaries/components/SalaryCardsView.tsx:69` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 125 | `frontend/modules/salaries/components/SalaryCardsView.tsx:69` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | lg:grid-cols-3 |
| 126 | `frontend/modules/salaries/components/SalaryEngineStatusBadge.tsx:20` | info | pulse-loader | animate-pulse بدل Skeleton | animate-pulse |
| 127 | `frontend/modules/salaries/components/SalaryEngineStatusBadge.tsx:30` | info | pulse-loader | animate-pulse بدل Skeleton | animate-pulse |
| 128 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx:279` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-4 |
| 129 | `frontend/modules/salaries/components/SalarySlipTemplateEditor.tsx:357` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 130 | `frontend/modules/salaries/components/WpsExportDialog.tsx:65` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 131 | `frontend/modules/salaries/components/schemes/ArchivedSchemePreviewDialog.tsx:128` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 132 | `frontend/modules/salaries/components/schemes/SchemeFormModal.tsx:270` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 133 | `frontend/modules/salaries/components/schemes/SchemeFormModal.tsx:309` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 134 | `frontend/modules/salaries/components/schemes/SchemeFormModal.tsx:340` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 135 | `frontend/modules/salaries/pages/SalariesPage.tsx:376` | info | pulse-loader | animate-pulse بدل Skeleton | animate-pulse |
| 136 | `frontend/modules/settings/components/AppWorkTypeSettings.tsx:146` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 137 | `frontend/modules/settings/components/ProjectSettings.tsx:507` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 138 | `frontend/modules/settings/components/TelegramBotInspectorModal.tsx:85` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-50, bg-slate-900 |
| 139 | `frontend/modules/settings/components/TelegramBotInspectorModal.tsx:102` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-800 |
| 140 | `frontend/modules/settings/components/TelegramBotInspectorModal.tsx:104` | info | raw-palette | لون Tailwind خام بدل token دلالي | text-slate-800, text-slate-200 |
| 141 | `frontend/modules/settings/components/TelegramBotInspectorModal.tsx:109` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-800 |
| 142 | `frontend/modules/settings/components/TelegramBotInspectorModal.tsx:111` | info | raw-palette | لون Tailwind خام بدل token دلالي | text-slate-800, text-slate-200 |
| 143 | `frontend/modules/settings/components/TelegramBotInspectorModal.tsx:118` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-800 |
| 144 | `frontend/modules/settings/components/TelegramBotInspectorModal.tsx:120` | info | raw-palette | لون Tailwind خام بدل token دلالي | text-slate-700, text-slate-300 |
| 145 | `frontend/modules/settings/components/TelegramBotRolesPanel.tsx:301` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 146 | `frontend/modules/settings/components/TelegramBotRolesPanel.tsx:301` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | xl:grid-cols-3 |
| 147 | `frontend/modules/settings/components/TelegramBotRolesPanel.tsx:568` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 148 | `frontend/modules/settings/components/TelegramBotRolesPanel.tsx:568` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | xl:grid-cols-3 |
| 149 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx:410` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-50, bg-slate-900 |
| 150 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx:419` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-50, bg-slate-900, text-slate-600, text-slate-300 |
| 151 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx:430` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-50, bg-slate-800 |
| 152 | `frontend/modules/settings/components/TelegramDashboardOverview.tsx:19` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 153 | `frontend/modules/settings/components/TelegramDashboardOverview.tsx:68` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 154 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:109` | info | raw-palette | لون Tailwind خام بدل token دلالي | text-slate-900, text-slate-100 |
| 155 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:111` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-100, bg-slate-800 |
| 156 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:116` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-100, bg-slate-800 |
| 157 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:121` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-100, bg-slate-800 |
| 158 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:126` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-100, bg-slate-800 |
| 159 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:147` | info | raw-palette | لون Tailwind خام بدل token دلالي | text-slate-500 |
| 160 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:152` | info | raw-palette | لون Tailwind خام بدل token دلالي | text-slate-500 |
| 161 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:178` | info | raw-palette | لون Tailwind خام بدل token دلالي | text-slate-400 |
| 162 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:244` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-50, bg-slate-900 |
| 163 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:255` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-50, bg-slate-900, text-slate-600, text-slate-300 |
| 164 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:266` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-50, bg-slate-800 |
| 165 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:269` | info | raw-palette | لون Tailwind خام بدل token دلالي | bg-slate-100, bg-slate-800, text-slate-700, text-slate-300 |
| 166 | `frontend/modules/settings/components/TelegramSentHistoryPanel.tsx:75` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 167 | `frontend/modules/settings/components/UsersAndPermissions.tsx:569` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 168 | `frontend/modules/vehicles/components/MotorcycleInventorySummary.tsx:32` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 169 | `frontend/modules/vehicles/components/MotorcycleInventorySummary.tsx:32` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 170 | `frontend/modules/vehicles/components/VehicleFormModal.tsx:147` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 171 | `frontend/modules/vehicles/components/VehicleFormModal.tsx:196` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 172 | `frontend/modules/vehicles/pages/VehicleAssignmentPage.tsx:192` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 173 | `frontend/modules/violations/components/RentalViolationChargesTab.tsx:54` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 174 | `frontend/modules/violations/components/ViolationSearchTab.tsx:89` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 175 | `frontend/modules/violations/components/ViolationSearchTab.tsx:89` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 176 | `frontend/shared/components/AppLayout.tsx:54` | info | z-index-arbitrary | z-index رقمي ضخم | z-[100] |
| 177 | `frontend/shared/components/OfflineIndicator.tsx:69` | info | pulse-loader | animate-pulse بدل Skeleton | animate-pulse |
| 178 | `frontend/shared/components/ui/bento-grid.tsx:26` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 179 | `frontend/shared/components/ui/bento-grid.tsx:27` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 180 | `frontend/shared/components/ui/bento-grid.tsx:28` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 181 | `frontend/shared/components/ui/bento-grid.tsx:28` | info | three-equal-cards | 3 بطاقات متساوية أفقياً | md:grid-cols-3 |
| 182 | `frontend/shared/components/ui/bento-grid.tsx:29` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |
| 183 | `frontend/shared/components/ui/bento-grid.tsx:30` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-3 |
| 184 | `frontend/shared/components/ui/date-picker-range.tsx:347` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | grid-cols-2 |
| 185 | `frontend/shared/components/ui/skeleton.tsx:101` | info | mobile-collapse | شبكة متعددة الأعمدة تحت 768px | sm:grid-cols-2 |

<a id="a12"></a>

## A12 — نصوص فيها `...` بدل `…` (106)

المصدر: web-design-guidelines (P3).

| # | المكان | النص |
|---:|---|---|
| 1 | `frontend/app/i18n/index.ts:14` | const SAVING_AR = 'جاري الحفظ...'; |
| 2 | `frontend/app/i18n/index.ts:16` | const SAVING_EN = 'Saving...'; |
| 3 | `frontend/app/i18n/index.ts:78` | ['unpinningSnapshot', 'جاري إلغاء التثبيت...', 'Unpinning...'], |
| 4 | `frontend/app/i18n/index.ts:82` | ['unlinkingApp', 'جاري إلغاء الربط...', 'Unlinking...'], |
| 5 | `frontend/app/i18n/index.ts:173` | ['employeeDocumentUploading', 'جاري الرفع...', 'Uploading...'], |
| 6 | `frontend/app/i18n/index.ts:323` | ['downloading', 'جاري التحميل...', 'Downloading...'], |
| 7 | `frontend/app/i18n/index.ts:339` | ['fileActionsProcessing', 'جارٍ المعالجة...', 'Processing...'], |
| 8 | `frontend/app/i18n/index.ts:370` | ['attendanceRequestsLoading', 'جارٍ تحميل طلبات الحضور والانصراف...', 'Loading attendance requests...'], |
| 9 | `frontend/app/i18n/index.ts:397` | ['attendancePhotoLoading', 'جارٍ تحميل الصورة من تليجرام...', 'Loading photo from Telegram...'], |
| 10 | `frontend/app/i18n/index.ts:618` | ['loadingRiderNumbers', 'جاري تحميل أرقام المناديب...', 'Loading rider figures...'], |
| 11 | `frontend/app/i18n/index.ts:638` | ['archiving', 'جاري الأرشفة...', 'Archiving...'], |
| 12 | `frontend/app/i18n/index.ts:639` | ['deleting', 'جاري الحذف...', 'Deleting...'], |
| 13 | `frontend/app/i18n/index.ts:744` | ['creatingUser', 'جارٍ الإنشاء...', 'Creating...'], |
| 14 | `frontend/app/i18n/index.ts:758` | ['applyingRole', 'جاري التطبيق...', 'Applying...'], |
| 15 | `frontend/app/i18n/index.ts:772` | ['sessionChecking', 'جاري التحقق من الجلسة...', 'Checking your session...'], |
| 16 | `frontend/app/i18n/index.ts:775` | ['usersPermissionsLoading', 'جاري تحميل المستخدمين والصلاحيات...', 'Loading users and permissions...'], |
| 17 | `frontend/app/i18n/index.ts:783` | ['permissionsLoading', 'جاري تحميل الصلاحيات...', 'Loading permissions...'], |
| 18 | `frontend/app/i18n/index.ts:822` | ['deletingUser', 'جارٍ الحذف...', 'Deleting...'], |
| 19 | `frontend/app/i18n/index.ts:937` | ['loading', 'جاري التحميل...', 'Loading...'], |
| 20 | `frontend/app/i18n/index.ts:1040` | ['profileChangingPassword', 'جاري التغيير...', 'Changing...'], |
| 21 | `frontend/app/i18n/index.ts:1123` | ['walletClearing', 'جاري المسح...', 'Clearing...'], |
| 22 | `frontend/app/i18n/index.ts:1314` | ['fuelImportProcessing', 'جاري المعالجة...', 'Processing…'], |
| 23 | `frontend/app/i18n/index.ts:1373` | ['ordersUnlockingMonth', 'جاري الفتح...', 'Unlocking...'], |
| 24 | `frontend/app/i18n/index.ts:1375` | ['ordersLockingMonth', 'جاري القفل...', 'Locking...'], |
| 25 | `frontend/app/i18n/index.ts:1524` | ['telegramTestingToken', 'جارٍ اختبار التوكن...', 'Testing the token…'], |
| 26 | `frontend/app/i18n/index.ts:1526` | ['telegramSavingToken', 'جارٍ الحفظ...', 'Saving…'], |
| 27 | `frontend/app/i18n/index.ts:1636` | ['telegramTestingConnection', 'جارٍ اختبار الاتصال...', 'Testing the connection…'], |
| 28 | `frontend/app/i18n/index.ts:1790` | ['telegramTestSending', 'جارٍ الإرسال...', 'Sending…'], |
| 29 | `frontend/app/i18n/index.ts:1812` | ['salarySlipPreparingMissing', 'جارٍ تجهيز القسائم الناقصة...', 'Preparing missing slips…'], |
| 30 | `frontend/app/i18n/index.ts:1813` | ['salarySlipLoadingPreview', 'جارٍ تحميل المعاينة...', 'Loading preview…'], |
| 31 | `frontend/app/i18n/index.ts:1855` | ['salarySlipSending', 'جارٍ الإرسال...', 'Sending…'], |
| 32 | `frontend/app/i18n/leaves.ts:80` | ["leaveSaving","جاري الحفظ...","Saving…"], |
| 33 | `frontend/app/i18n/leaves.ts:117` | ["leaveSettling","جاري التصفية...","Settling…"], |
| 34 | `frontend/app/i18n/leaves.ts:127` | ["leaveProcessing","جاري المعالجة...","Processing…"], |
| 35 | `frontend/app/i18n/literalCatalog.ts:138` | "جاري تحميل السجلات التجارية...": "Loading commercial registrations...", |
| 36 | `frontend/app/i18n/literalCatalog.ts:175` | "جاري الحفظ...": "Saving...", |
| 37 | `frontend/app/i18n/literalCatalog.ts:460` | "جاري الحذف...": "Deleting...", |
| 38 | `frontend/app/i18n/literalCatalog.ts:628` | "جاري التحميل...": "Loading...", |
| 39 | `frontend/app/i18n/literalCatalog.ts:682` | "جاري تحميل المعاينة...": "Loading preview...", |
| 40 | `frontend/app/i18n/literalCatalog.ts:685` | "جاري الإرسال...": "Sending...", |
| 41 | `frontend/app/i18n/literalCatalog.ts:926` | "جارٍ تجهيز {{filteredCount}} كشف راتب...": "Preparing {{filteredCount}} payslips...", |
| 42 | `frontend/app/i18n/literalCatalog.ts:1031` | "جارٍ الإرسال...": "Sending...", |
| 43 | `frontend/app/i18n/literalCatalog.ts:1082` | "جارِ تحميل الموظفين...": "Loading employees...", |
| 44 | `frontend/app/i18n/literalCatalog.ts:1089` | "جارٍ الإنشاء...": "Creating...", |
| 45 | `frontend/app/i18n/literalCatalog.ts:1094` | "جارِ تحميل الحملات...": "Loading campaigns...", |
| 46 | `frontend/app/i18n/literalCatalog.ts:1101` | "جارِ تحميل التقدّم...": "Loading progress...", |
| 47 | `frontend/app/i18n/literalCatalog.ts:1162` | "جارِ تحميل طلبات المندوبين...": "Loading rider requests...", |
| 48 | `frontend/app/i18n/literalCatalog.ts:1188` | "جارِ تحميل المرفق...": "Loading attachment...", |
| 49 | `frontend/app/i18n/literalCatalog.ts:1201` | "جارٍ تحميل داشبورد التليجرام...": "Loading the Telegram dashboard...", |
| 50 | `frontend/app/i18n/literalCatalog.ts:1221` | "جارٍ الحفظ...": "Saving...", |
| 51 | `frontend/app/i18n/literalCatalog.ts:1227` | "جارٍ التفعيل...": "Enabling...", |
| 52 | `frontend/app/i18n/literalCatalog.ts:1318` | "جاري الرفع...": "Uploading...", |
| 53 | `frontend/app/i18n/literalCatalog.ts:1395` | "جارٍ قراءة حالة المناديب...": "Reading riders' status...", |
| 54 | `frontend/app/i18n/literalCatalog.ts:1426` | "جاري القراءة...": "Reading...", |
| 55 | `frontend/app/i18n/literalCatalog.ts:1466` | "جاري البحث...": "Searching...", |
| 56 | `frontend/app/i18n/literalCatalog.ts:1484` | "جارٍ التحميل...": "Loading...", |
| 57 | `frontend/app/i18n/literalCatalog.ts:1570` | "جاري التراجع...": "Undoing...", |
| 58 | `frontend/app/i18n/pageUi.ts:54` | ["pageUiLoading","جاري التحميل...","Loading..."], |
| 59 | `frontend/app/i18n/workflowForms.ts:6` | ["formUiSaving","جاري الحفظ...","Saving..."], |
| 60 | `frontend/app/i18n/workflowForms.ts:133` | ["formUiApproving","جارٍ الاعتماد...","Approving..."], |
| 61 | `frontend/app/i18n/workflowForms.ts:135` | ["formUiExportProgress","جارٍ التصدير {{index}}/{{total}}...","Exporting {{index}}/{{total}}..."], |
| 62 | `frontend/modules/employees/components/add-modal/addEmployee.utils.tsx:251` | if (saving) return tl('جاري الحفظ...'); |
| 63 | `frontend/modules/employees/components/CommercialRecordsManager.tsx:321` | {tl('جاري تحميل السجلات التجارية...')} |
| 64 | `frontend/modules/maintenance/components/AddMaintenanceModal.tsx:371` | {saving ? tl('جاري الحفظ...') : <><Save size={14} aria-hidden />{' '}{tl('حفظ الصيانة')}</>} |
| 65 | `frontend/modules/maintenance/components/InvoiceUploadModal.tsx:250` | {saving ? tl('جاري الحفظ...') : <><Save size={14} aria-hidden />{' '}{tl('إضافة الأصناف للمخزون') |
| 66 | `frontend/modules/maintenance/components/MaintenanceLogsTab.tsx:344` | {deleting ? tl('جاري الحذف...') : tl('نعم، احذف')} |
| 67 | `frontend/modules/maintenance/components/SparePartsTab.tsx:152` | saveButtonLabel = tl('جاري الحفظ...'); |
| 68 | `frontend/modules/maintenance/components/SparePartsTab.tsx:570` | {deleting ? tl('جاري الحذف...') : tl('نعم، احذف')} |
| 69 | `frontend/modules/orders/components/ShiftsTab.tsx:306` | <SkeletonPage label={tl('جاري التحميل...')} variant="section" /> |
| 70 | `frontend/modules/orders/components/TelegramOrdersSendDialog.tsx:498` | {loadingPreview ? tl('جاري تحميل المعاينة...') : tl('معاينة {{recipientIdsCount}} مستلم', |
| 71 | `frontend/modules/orders/components/TelegramOrdersSendDialog.tsx:510` | {sending ? tl('جاري الإرسال...') : tl('تأكيد الإرسال ({{ready}} جديد)', { ready: preview. |
| 72 | `frontend/modules/salaries/components/SalarySlipTemplateEditor.tsx:244` | return <SkeletonPage label={tl('جاري التحميل...')} variant="section" />; |
| 73 | `frontend/modules/salaries/hooks/useSalaryPrint.ts:105` | toast.success(tlNow('جارٍ تجهيز {{filteredCount}} كشف راتب...', { filteredCount: filtered.length }), { |
| 74 | `frontend/modules/settings/components/ProjectSettings.tsx:515` | <><Loader2 size={14} className="animate-spin" /> {t(isRTL, 'جاري التصدير...', 'Exporting...')}</> |
| 75 | `frontend/modules/settings/components/ProjectSettings.tsx:535` | <><Loader2 size={14} className="animate-spin" /> {t(isRTL, 'جاري الاسترجاع...', 'Restoring...')}</> |
| 76 | `frontend/modules/settings/components/ProjectSettings.tsx:557` | pendingLabel={t(isRTL, 'جاري الاسترجاع...', 'Restoring...')} |
| 77 | `frontend/modules/settings/components/TelegramAudiencePanel.tsx:401` | {sending ? tl('جارٍ الإرسال...') : tl('مراجعة الإرسال إلى {{value}}', { value: recipientRows.l |
| 78 | `frontend/modules/settings/components/TelegramBotSettingsTab.tsx:302` | <span>{saving ? tl('جارٍ الحفظ...') : tl('حفظ التغييرات والقالب')}</span> |
| 79 | `frontend/modules/settings/components/TelegramBotSettingsTab.tsx:453` | <span>{configuringMenu ? tl('جارٍ التفعيل...') : tl('تفعيل أو تحديث قائمة المندوبين')}< |
| 80 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx:362` | placeholder={employeesLoading ? tl('جارِ تحميل الموظفين...') : tl('اختر موظفًا واحد |
| 81 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx:388` | {creating ? tl('جارٍ الإنشاء...') : tl('إنشاء الحملة')} |
| 82 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx:408` | <SkeletonPage label={tl('جارِ تحميل الحملات...')} variant="section" /> |
| 83 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx:474` | <SkeletonPage label={tl('جارِ تحميل التقدّم...')} variant="section" className="p-0" /> |
| 84 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:227` | <SkeletonPage label={tl('جارِ تحميل طلبات المندوبين...')} variant="section" /> |
| 85 | `frontend/modules/settings/components/TelegramRequestsTable.tsx:451` | <span className="sr-only">{tl('جارِ تحميل المرفق...')}</span> |
| 86 | `frontend/modules/settings/components/TelegramSettingsContent.tsx:177` | <SkeletonPage label={tl('جارٍ تحميل داشبورد التليجرام...')} variant="section" /> |
| 87 | `frontend/modules/vehicles/components/AssignmentFormModal.tsx:149` | {saving ? tl('جاري الحفظ...') : tl('تسجيل التسليم')} |
| 88 | `frontend/modules/vehicles/components/AssignmentRecordModals.tsx:73` | <Button onClick={handleSave} disabled={saving}>{saving ? tl('جاري الحفظ...') : tl('تسجيل الإعادة')}</B |
| 89 | `frontend/modules/vehicles/components/AssignmentRecordModals.tsx:139` | <Button onClick={handleSave} disabled={saving \|\| !startAt}>{saving ? tl('جاري الحفظ...') : tl('حفظ')}</Button> |
| 90 | `frontend/modules/vehicles/components/AssignmentRecordModals.tsx:208` | {saving ? tl('جاري الحفظ...') : tl('تحديث {{assignmentsCount}} سجل', { assignmentsCount: assignments.le |
| 91 | `frontend/modules/vehicles/components/AssignmentRecordModals.tsx:260` | <Button variant="destructive" onClick={handleDelete} disabled={saving}>{saving ? tl('جاري الحذف...') : tl('حذف |
| 92 | `frontend/modules/vehicles/components/RentalAssignmentDialog.tsx:57` | <DialogFooter><Button variant="outline" onClick={onClose}>{tl('إلغاء')}</Button><Button onClick={save} disable |
| 93 | `frontend/modules/vehicles/components/VehicleDetailsModal.tsx:154` | <Loader2 size={16} className="animate-spin" />{' '}{tl('جاري التحميل...')} |
| 94 | `frontend/modules/vehicles/components/VehicleDetailsModal.tsx:260` | {uploading ? tl('جاري الرفع...') : tl('رفع المستند')} |
| 95 | `frontend/modules/vehicles/components/VehicleDetailsModal.tsx:289` | {deleting ? tl('جاري الحذف...') : tl('حذف')} |
| 96 | `frontend/modules/violations/components/SendUnpaidViolationsDialog.tsx:297` | ? tl('جارٍ قراءة حالة المناديب...') |
| 97 | `frontend/modules/violations/components/ViolationImportDialog.tsx:235` | <UploadCloud size={16} /> {busy ? tl('جاري القراءة...') : tl('اختيار ملف Excel')} |
| 98 | `frontend/modules/violations/components/ViolationImportDialog.tsx:305` | {busy ? tl('جاري الحفظ...') : tl('استيراد {{value}} مخالفة', { value: parsed.rows.length.toLoca |
| 99 | `frontend/modules/violations/components/ViolationSearchTab.tsx:216` | ? <><span className="animate-spin w-3.5 h-3.5 border-2 border-primary-foreground/40 border-t-primary-foregroun |
| 100 | `frontend/modules/violations/components/ViolationTable.tsx:93` | return <div className="p-10 text-center text-muted-foreground text-sm">{tl('جارٍ التحميل...')}</div>; |
| 101 | `frontend/modules/violations/lib/violationUtils.ts:60` | if (loading) return t ? t('loading') : tl('جارٍ التحميل...'); |
| 102 | `frontend/shared/components/NotificationCenter.tsx:264` | <span className="sr-only">{isRTL ? 'جاري التحميل...' : 'Loading...'}</span> |
| 103 | `frontend/shared/components/PageGuard.tsx:21` | <SkeletonPage label={isRtl ? 'جاري التحميل...' : 'Loading...'} /> |
| 104 | `frontend/shared/components/ui/progress-indicators.tsx:23` | ({ size = "md", label = "Loading...", className, ...props }, ref) => { |
| 105 | `frontend/shared/components/ui/sonner.tsx:19` | *  - the undo flow shows `جاري التراجع...` as a loading toast and then *replaces* it |
| 106 | `frontend/shared/context/UndoContext.tsx:65` | const toastId = toast.loading(tlNow('جاري التراجع...')); |

<a id="a13"></a>

## A13 — استعلامات `select('*')` أو `select()` من غير أعمدة (55)

المصدر: webperf. بتجيب أعمدة زيادة ومنها بيانات شخصية.

| # | المكان | السطر |
|---:|---|---|
| 1 | `frontend/services/advanceService.ts:66` | .select('*') |
| 2 | `frontend/services/advanceService.ts:77` | .select() |
| 3 | `frontend/services/employeeService.ts:340` | .select('*') |
| 4 | `frontend/services/employeeService.ts:486` | .select() |
| 5 | `frontend/services/employeeTierService.ts:7` | const { data, error } = await supabase.from('employee_tiers').select('*').order('created_at', { ascending: fal |
| 6 | `frontend/services/financeService.ts:192` | .select() |
| 7 | `frontend/services/hybridRuleService.ts:18` | .select('*') |
| 8 | `frontend/services/hybridRuleService.ts:29` | .select() |
| 9 | `frontend/services/leaveService.ts:167` | sb.from('leave_balances').select('*').order('employee_name'), |
| 10 | `frontend/services/leaveService.ts:212` | .select('*') |
| 11 | `frontend/services/leaveService.ts:223` | .select('*') |
| 12 | `frontend/services/leaveService.ts:233` | .select('*') |
| 13 | `frontend/services/leaveService.ts:243` | .select('*') |
| 14 | `frontend/services/maintenanceService.ts:275` | .select() |
| 15 | `frontend/services/maintenanceService.ts:288` | .select() |
| 16 | `frontend/services/orderService.ts:319` | .select() |
| 17 | `frontend/services/orderService.ts:389` | .select() |
| 18 | `frontend/services/performanceService.ts:504` | .select() |
| 19 | `frontend/services/salarySchemeService.ts:26` | const { data, error } = await supabase.from('salary_schemes').select('*').order('created_at', { ascending: fal |
| 20 | `frontend/services/salarySchemeService.ts:32` | const { data, error } = await supabase.from('salary_scheme_tiers').select('*').order('tier_order'); |
| 21 | `frontend/services/salaryService.ts:584` | .select('*') |
| 22 | `frontend/services/salaryService.ts:595` | .select() |
| 23 | `frontend/services/salaryService.ts:625` | .select() |
| 24 | `frontend/services/salarySlipTemplateService.ts:20` | .select('*') |
| 25 | `frontend/services/salarySlipTemplateService.ts:31` | .select('*') |
| 26 | `frontend/services/salarySlipTemplateService.ts:56` | .select() |
| 27 | `frontend/services/salarySlipTemplateService.ts:77` | .select() |
| 28 | `frontend/services/settingsHubService.ts:323` | .select('*') |
| 29 | `frontend/services/settingsHubService.ts:378` | .select('*') |
| 30 | `frontend/services/shiftService.ts:9` | .select('*') |
| 31 | `frontend/services/shiftService.ts:62` | .select() |
| 32 | `frontend/services/treasuryService.ts:12` | .select('*') |
| 33 | `frontend/services/treasuryService.ts:33` | .select() |
| 34 | `frontend/services/treasuryService.ts:59` | .select('*') |
| 35 | `frontend/services/treasuryService.ts:70` | .select() |
| 36 | `frontend/services/treasuryService.ts:127` | .select() |
| 37 | `frontend/services/treasuryService.ts:138` | .select() |
| 38 | `frontend/services/vehicleReportService.ts:112` | .select('*') |
| 39 | `frontend/services/vehicleService.ts:77` | .select('*') |
| 40 | `frontend/services/vehicleService.ts:86` | supabase.from('vehicles').select('*').order('plate_number').limit(VEHICLES_QUERY_MAX_ROWS), |
| 41 | `frontend/services/vehicleService.ts:111` | .select('*') |
| 42 | `frontend/services/vehicleService.ts:123` | .select() |
| 43 | `frontend/services/vehicleService.ts:135` | .select() |
| 44 | `frontend/services/vehicleService.ts:146` | .select() |
| 45 | `frontend/services/vehicleService.ts:216` | .select() |
| 46 | `frontend/services/vehicleService.ts:254` | .select() |
| 47 | `frontend/services/vehicleService.ts:265` | .select() |
| 48 | `frontend/services/vehicleService.ts:298` | .select('*') |
| 49 | `frontend/services/vehicleService.ts:309` | .select() |
| 50 | `frontend/services/violationService.ts:63` | // `.select()` makes the upsert RETURN the rows it actually wrote. With |
| 51 | `frontend/services/walletService.ts:29` | .select('*') |
| 52 | `frontend/services/walletService.ts:43` | .select() |
| 53 | `frontend/services/walletService.ts:56` | .select('*') |
| 54 | `frontend/modules/orders/components/OrdersCellPopover.tsx:104` | firstInput?.select(); |
| 55 | `frontend/shared/components/table/GlobalTableKeyboardNavigation.tsx:54` | input.select(); |

<a id="a14"></a>

## A14 — استعلامات `.limit(1000)` من غير صفحات (2)

| # | المكان | السطر |
|---:|---|---|
| 1 | `frontend/services/orderService.ts:162` | .limit(1000); |
| 2 | `frontend/services/violationService.ts:116` | .limit(1000); |

<a id="a15"></a>

## A15 — `eslint-disable no-explicit-any` في الخدمات (7)

| # | المكان | السطر |
|---:|---|---|
| 1 | `frontend/services/leaveService.ts:24` | // eslint-disable-next-line @typescript-eslint/no-explicit-any |
| 2 | `frontend/services/performanceService.ts:227` | // eslint-disable-next-line @typescript-eslint/no-explicit-any |
| 3 | `frontend/services/performanceService.ts:234` | // eslint-disable-next-line @typescript-eslint/no-explicit-any |
| 4 | `frontend/services/performanceService.ts:237` | // eslint-disable-next-line @typescript-eslint/no-explicit-any |
| 5 | `frontend/services/performanceService.ts:287` | // eslint-disable-next-line @typescript-eslint/no-explicit-any |
| 6 | `frontend/services/performanceService.ts:302` | // eslint-disable-next-line @typescript-eslint/no-explicit-any |
| 7 | `frontend/services/performanceService.ts:393` | // eslint-disable-next-line @typescript-eslint/no-explicit-any |

<a id="a16"></a>

## A16 — ألوان hex مكتوبة جوه ملفات tsx (38)

أغلبها في قوالب الطباعة (مسموح). راجع اللي برة الطباعة.

| # | المكان | اللون |
|---:|---|---|
| 1 | `frontend/modules/advances/components/AdvancePrintSlip.tsx:25` | #f3f4f6 |
| 2 | `frontend/modules/advances/components/AdvancePrintSlip.tsx:25` | #d1d5db |
| 3 | `frontend/modules/advances/components/AdvancePrintSlip.tsx:26` | #e5e7eb |
| 4 | `frontend/modules/advances/components/AdvancePrintSlip.tsx:27` | #1e40af |
| 5 | `frontend/modules/advances/components/AdvancePrintSlip.tsx:30` | #dc2626 |
| 6 | `frontend/modules/advances/components/AdvancePrintSlip.tsx:30` | #1e9e5a |
| 7 | `frontend/modules/advances/components/AdvancePrintSlip.tsx:30` | #1e40af |
| 8 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:312` | #061735 |
| 9 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:333` | #0f172a |
| 10 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:361` | #061735 |
| 11 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:414` | #061735 |
| 12 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:415` | #1e293b |
| 13 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:416` | #0f172a |
| 14 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:417` | #061735 |
| 15 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:420` | #cbd5e1 |
| 16 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:422` | #f8fafc |
| 17 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:422` | #334155 |
| 18 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:423` | #f8fafc |
| 19 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx:424` | #0f172a |
| 20 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:178` | #061735 |
| 21 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:197` | #061735 |
| 22 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:199` | #475569 |
| 23 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:224` | #061735 |
| 24 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:227` | #061735 |
| 25 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:228` | #f8fafc |
| 26 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:228` | #e2e8f0 |
| 27 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:230` | #1e293b |
| 28 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:231` | #f1f5f9 |
| 29 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:231` | #334155 |
| 30 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:231` | #e2e8f0 |
| 31 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:232` | #fefce8 |
| 32 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:232` | #7a4900 |
| 33 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:232` | #fef08a |
| 34 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:234` | #cbd5e1 |
| 35 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:235` | #f8fafc |
| 36 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:235` | #334155 |
| 37 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx:236` | #f8fafc |
| 38 | `frontend/modules/orders/components/ShiftsTab.tsx:228` | #cbd5e1 |

<a id="a17"></a>

## A17 — `rounded-2xl`/`rounded-3xl` (DESIGN.md بيقول الكروت 12px) (40)

يحتاج مراجعة: مش كله غلط، الحوارات ممكن تبقى أكبر.

| # | المكان | السطر |
|---:|---|---|
| 1 | `frontend/modules/auth/components/LoginVisual.tsx:78` | <ul className="divide-y divide-sidebar-border rounded-2xl border border-sidebar-border"> |
| 2 | `frontend/modules/employees/components/add-modal/AddEmployeeComponents.tsx:209` | className={`min-h-36 h-auto w-full whitespace-normal border-2 border-dashed rounded- |
| 3 | `frontend/modules/employees/components/AddEmployeeModal.tsx:196` | <DialogContent className="w-[calc(100%-1rem)] max-w-2xl max-h-[92vh] overflow-hidden p-0 flex flex-co |
| 4 | `frontend/modules/employees/components/EmployeeActionsBar.tsx:166` | <div className="fixed bottom-4 start-4 z-50 w-[min(92vw,420px)] border border-border/70 bg-card s |
| 5 | `frontend/modules/employees/components/EmployeeKPIs.tsx:205` | <DialogContent className="max-w-lg w-[90vw] max-h-[85vh] flex flex-col p-6 rounded-2xl border bg-card t |
| 6 | `frontend/modules/employees/components/EmployeeKPIs.tsx:255` | <div className="border bg-card shadow-sm overflow-hidden rounded-2xl"> |
| 7 | `frontend/modules/employees/components/EmployeePerformanceTab.tsx:25` | return <Skeleton className="bg-card h-72 shadow-card rounded-2xl" />; |
| 8 | `frontend/modules/employees/components/EmployeePerformanceTab.tsx:30` | <div className="bg-card border border-border/60 p-6 text-sm text-muted-foreground rounded-2xl"> |
| 9 | `frontend/modules/employees/components/EmployeeProfile.tsx:136` | <div className="bg-card border border-border/50 shadow-sm p-4 rounded-2xl sm:p-6"> |
| 10 | `frontend/modules/employees/components/EmployeeProfile.tsx:138` | <div className="w-16 h-16 rounded-2xl overflow-hidden flex-shrink-0"> |
| 11 | `frontend/modules/employees/components/EmployeeProfile.tsx:253` | <div className="bg-card border border-border/50 shadow-sm p-6 rounded-2xl"> |
| 12 | `frontend/modules/employees/components/profile/EmployeeAdvancesSection.tsx:36` | className="rounded-2xl border border-border/50 bg-card p-4 shadow-sm sm:p-6" |
| 13 | `frontend/modules/employees/components/profile/EmployeeAppsSection.tsx:15` | className="rounded-2xl border border-border/50 bg-card p-4 shadow-sm sm:p-6" |
| 14 | `frontend/modules/employees/components/profile/EmployeeBasicDetails.tsx:61` | <section className="rounded-2xl border border-border/60 bg-card p-4 shadow-xs sm:p-6" aria-l |
| 15 | `frontend/modules/employees/components/profile/EmployeeDocuments.tsx:114` | <section className="rounded-2xl border border-border/50 bg-card p-4 shadow-sm sm:p-6" aria-lab |
| 16 | `frontend/modules/employees/components/profile/EmployeeOrdersSection.tsx:34` | className="rounded-2xl border border-border/50 bg-card p-4 shadow-sm sm:p-6" |
| 17 | `frontend/modules/employees/components/profile/EmployeeSalaryHistorySection.tsx:39` | <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-2xs sm:p-5" |
| 18 | `frontend/modules/employees/components/profile/EmployeeSalaryHistorySection.tsx:58` | <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-2xs sm:p-6" |
| 19 | `frontend/modules/employees/components/tiers/TierComponents.tsx:74` | <div className="absolute z-50 top-full mt-1 w-56 bg-popover border border-border shadow-card ove |
| 20 | `frontend/modules/employees/components/tiers/TierEditableTable.tsx:175` | <div className="flex w-full flex-col rounded-2xl border border-border/50 bg-card shadow-sm"> |
| 21 | `frontend/modules/orders/components/DailyAppReportTab.tsx:221` | <div className="flex flex-col items-center justify-center p-12 bg-card rounded-2xl border border-dash |
| 22 | `frontend/modules/orders/components/MonthSummaryTab.tsx:32` | <div className="bg-card shadow-card overflow-hidden rounded-2xl"> |
| 23 | `frontend/modules/orders/components/OrdersGridTable.tsx:126` | <div className="bg-card shadow-card overflow-x-auto w-full rounded-2xl"> |
| 24 | `frontend/modules/orders/components/OrdersImportHistorySummary.tsx:105` | <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-card ro |
| 25 | `frontend/modules/orders/components/ShiftsTab.tsx:304` | <div className="bg-card shadow-card overflow-x-auto w-full rounded-2xl"> |
| 26 | `frontend/modules/settings/components/CompanySettingsContent.tsx:143` | <div className="bg-card border border-border/50 p-5 space-y-4 rounded-2xl"> |
| 27 | `frontend/modules/settings/components/CompanySettingsContent.tsx:154` | <div className="bg-card border border-border/50 p-5 space-y-4 rounded-2xl"> |
| 28 | `frontend/modules/settings/components/CompanySettingsContent.tsx:166` | <div className="bg-card border border-border/50 p-5 space-y-4 rounded-2xl"> |
| 29 | `frontend/modules/settings/components/PermissionsMatrixTab.tsx:48` | <div className="border bg-card rounded-2xl p-5 flex flex-col items-center justify-center h-[300px] |
| 30 | `frontend/modules/settings/components/PermissionsMatrixTab.tsx:55` | <div className="border bg-card rounded-2xl p-5 flex flex-col"> |
| 31 | `frontend/modules/settings/components/ProfileSettingsContent.tsx:249` | className="absolute bottom-0 end-0 w-7 h-7 bg-primary text-primary-foreground flex items |
| 32 | `frontend/modules/settings/components/TelegramBotSettingsTab.tsx:121` | <div className={`bg-card p-5 rounded-2xl border border-border/50 shadow-card ${spacing}`}> |
| 33 | `frontend/modules/settings/components/UsersAndPermissions.tsx:516` | <div className="border bg-card p-6 text-sm text-muted-foreground rounded-2xl" dir={direction}> |
| 34 | `frontend/modules/settings/components/UsersAndPermissions.tsx:536` | <div className="border bg-card p-6 text-sm text-muted-foreground rounded-2xl" dir={direction}> |
| 35 | `frontend/modules/settings/pages/SalarySchemesPage.tsx:415` | {[1,2,3,4].map(i => <Skeleton key={`scheme-card-skeleton-${i}`}  className="bg-card border border-bord |
| 36 | `frontend/modules/settings/pages/SalarySchemesPage.tsx:419` | <div className="bg-card border border-destructive/30 p-8 text-center rounded-2xl"> |
| 37 | `frontend/modules/settings/pages/SalarySchemesPage.tsx:431` | <div className="bg-card border border-dashed border-border p-16 text-center rounded-2xl"> |
| 38 | `frontend/modules/settings/pages/SettingsHubPage.tsx:91` | <div className="border border-border/50 bg-card p-5 space-y-4 rounded-2xl"> |
| 39 | `frontend/modules/settings/pages/SettingsHubPage.tsx:97` | <div className="border border-border/50 bg-card p-5 space-y-4 rounded-2xl"> |
| 40 | `frontend/app/main.tsx:68` | <div className="w-full rounded-2xl border border-border bg-card p-6 text-center shadow-card"> |

<a id="a18"></a>

## A18 — `autoFocus` (11)

أغلبه في محررات الخلايا الـ inline وده مبرر. راجع الباقي.

| # | المكان | السطر |
|---:|---|---|
| 1 | `frontend/modules/employees/components/CommercialRecordsManager.tsx:353` | <Input value={editingForm.name ?? ''} onChange= |
| 2 | `frontend/modules/employees/components/EmployeeInlineEditors.tsx:212` | autoFocus |
| 3 | `frontend/modules/employees/components/tiers/TierComponents.tsx:76` | <Input aria-label={t('communicationsSearchRiders')} value={q} onChange={ |
| 4 | `frontend/modules/fuel/components/FuelMetricTable.tsx:60` | autoFocus |
| 5 | `frontend/modules/salaries/components/SalaryTableCells.tsx:38` | autoFocus |
| 6 | `frontend/modules/salaries/components/SalaryTableCells.tsx:248` | autoFocus |
| 7 | `frontend/modules/wallet/components/WalletTransactionModal.tsx:80` | autoFocus /> |
| 8 | `frontend/shared/components/table/ColumnFilterPopover.tsx:83` | autoFocus |
| 9 | `frontend/shared/components/ui/autocomplete.tsx:50` | autoFocus?: boolean; |
| 10 | `frontend/shared/components/ui/autocomplete.tsx:54` | ({ items, onSelect, placeholder, emptyContent, className, autoFocus, "aria-label": ariaLabel }, re |
| 11 | `frontend/shared/components/ui/autocomplete.tsx:57` | autoFocus={autoFocus} |

<a id="a19"></a>

## A19 — مكوّنات `.tsx` أطول من 200 سطر (129)

المصدر: frontend-ui-engineering (علامة حمرا، مش خطأ في حد ذاته).

| # | السطور | الملف |
|---:|---|---|
| 1 | 699 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx` |
| 2 | 685 | `frontend/modules/settings/components/UsersAndPermissions.tsx` |
| 3 | 676 | `frontend/modules/advances/pages/AdvancesPage.tsx` |
| 4 | 666 | `frontend/modules/settings/components/ActivityLogContent.tsx` |
| 5 | 649 | `frontend/modules/settings/pages/SalarySchemesPage.tsx` |
| 6 | 626 | `frontend/modules/settings/components/TelegramBotSetupDialog.tsx` |
| 7 | 615 | `frontend/modules/salaries/pages/SalariesPage.tsx` |
| 8 | 598 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx` |
| 9 | 592 | `frontend/modules/settings/components/TelegramBotRolesPanel.tsx` |
| 10 | 577 | `frontend/shared/components/ui/multi-select.tsx` |
| 11 | 577 | `frontend/modules/maintenance/components/SparePartsTab.tsx` |
| 12 | 572 | `frontend/modules/settings/components/ProjectSettings.tsx` |
| 13 | 566 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx` |
| 14 | 536 | `frontend/modules/attendance/components/MonthlyRecord.tsx` |
| 15 | 524 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx` |
| 16 | 522 | `frontend/modules/salaries/components/SalaryTable.tsx` |
| 17 | 521 | `frontend/modules/orders/components/ShiftsTab.tsx` |
| 18 | 518 | `frontend/modules/orders/components/TelegramOrdersSendDialog.tsx` |
| 19 | 518 | `frontend/modules/employees/components/add-modal/EmployeeBasicInfoStep.tsx` |
| 20 | 511 | `frontend/modules/attendance/components/PendingAttendanceRequestsBanner.tsx` |
| 21 | 508 | `frontend/shared/components/ui/date-picker-range.tsx` |
| 22 | 482 | `frontend/modules/settings/components/TelegramRequestsTable.tsx` |
| 23 | 478 | `frontend/modules/vehicles/pages/VehicleAssignmentPage.tsx` |
| 24 | 469 | `frontend/app/providers/AuthContext.tsx` |
| 25 | 467 | `frontend/modules/alerts/pages/AlertsPage.tsx` |
| 26 | 462 | `frontend/modules/dashboard/components/DashboardFleetCommitmentCard.tsx` |
| 27 | 457 | `frontend/modules/settings/components/TelegramBotSettingsTab.tsx` |
| 28 | 457 | `frontend/modules/employees/components/CommercialRecordsManager.tsx` |
| 29 | 447 | `frontend/modules/fuel/components/FuelImportDialog.tsx` |
| 30 | 446 | `frontend/modules/salaries/components/SalarySlipTemplateEditor.tsx` |
| 31 | 439 | `frontend/modules/dashboard/components/DashboardPerformanceOverviewTab.tsx` |
| 32 | 437 | `frontend/modules/settings/components/TelegramAudiencePanel.tsx` |
| 33 | 419 | `frontend/modules/employees/pages/EmployeesPage.tsx` |
| 34 | 415 | `frontend/modules/employees/components/table/EmployeeTableRenderers.tsx` |
| 35 | 413 | `frontend/modules/violations/components/SendUnpaidViolationsDialog.tsx` |
| 36 | 413 | `frontend/modules/vehicles/pages/MotorcyclesPage.tsx` |
| 37 | 399 | `frontend/modules/salaries/components/SalaryActionsBar.tsx` |
| 38 | 398 | `frontend/modules/employees/components/EmployeeKPIs.tsx` |
| 39 | 394 | `frontend/modules/finance/components/TreasuryTab.tsx` |
| 40 | 391 | `frontend/modules/orders/components/OrdersSummaryTable.tsx` |
| 41 | 390 | `frontend/modules/employees/components/EmployeeInlineEditors.tsx` |
| 42 | 382 | `frontend/modules/fuel/pages/FuelPage.tsx` |
| 43 | 378 | `frontend/modules/dashboard/components/RiderProfilePerformanceCard.tsx` |
| 44 | 377 | `frontend/modules/maintenance/components/AddMaintenanceModal.tsx` |
| 45 | 373 | `frontend/modules/orders/components/OrdersGridTable.tsx` |
| 46 | 372 | `frontend/modules/advances/components/ResidencyFinesPanel.tsx` |
| 47 | 371 | `frontend/modules/salaries/components/schemes/SchemeFormModal.tsx` |
| 48 | 370 | `frontend/modules/leaves/pages/LeavesPage.tsx` |
| 49 | 369 | `frontend/modules/settings/components/ProfileSettingsContent.tsx` |
| 50 | 366 | `frontend/modules/employees/components/EmployeeTable.tsx` |
| 51 | 360 | `frontend/modules/orders/components/OrdersSpreadsheetToolbar.tsx` |
| 52 | 360 | `frontend/modules/employees/components/AddEmployeeModal.tsx` |
| 53 | 356 | `frontend/shared/components/AppSidebar.tsx` |
| 54 | 354 | `frontend/modules/vehicles/components/VehicleFormModal.tsx` |
| 55 | 351 | `frontend/shared/components/NotificationCenter.tsx` |
| 56 | 351 | `frontend/modules/maintenance/components/MaintenanceLogsTab.tsx` |
| 57 | 348 | `frontend/shared/components/ui/steps.tsx` |
| 58 | 347 | `frontend/modules/finance/components/FinancePageSections.tsx` |
| 59 | 345 | `frontend/modules/violations/components/ViolationSearchTab.tsx` |
| 60 | 345 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx` |
| 61 | 336 | `frontend/modules/settings/components/TelegramSettingsContent.tsx` |
| 62 | 326 | `frontend/modules/leaves/components/OpeningBalanceImport.tsx` |
| 63 | 320 | `frontend/modules/settings/components/ActivityLogRow.tsx` |
| 64 | 319 | `frontend/shared/components/ui/dropdown-menu.tsx` |
| 65 | 316 | `frontend/modules/salaries/components/SalaryTableCells.tsx` |
| 66 | 315 | `frontend/modules/wallet/components/WalletHistoryModal.tsx` |
| 67 | 315 | `frontend/modules/dashboard/components/DashboardWeeklyBestDaysCard.tsx` |
| 68 | 312 | `frontend/modules/violations/components/ViolationImportDialog.tsx` |
| 69 | 312 | `frontend/modules/settings/components/PermissionsMatrixTab.tsx` |
| 70 | 312 | `frontend/modules/dashboard/components/DashboardAIInsightsBanner.tsx` |
| 71 | 310 | `frontend/modules/employees/components/tiers/TierEditableTable.tsx` |
| 72 | 308 | `frontend/modules/violations/pages/ViolationResolverPage.tsx` |
| 73 | 307 | `frontend/modules/advances/components/AdvanceTransactionsTable.tsx` |
| 74 | 304 | `frontend/modules/dashboard/components/DashboardTargetPacingCard.tsx` |
| 75 | 303 | `frontend/modules/employees/components/tiers/TierPageSections.tsx` |
| 76 | 296 | `frontend/modules/vehicles/components/VehicleDetailsModal.tsx` |
| 77 | 296 | `frontend/modules/leaves/components/LeaveRequestDialog.tsx` |
| 78 | 295 | `frontend/shared/components/ui/pagination.tsx` |
| 79 | 291 | `frontend/modules/dashboard/components/PerformanceDetailedTable.tsx` |
| 80 | 290 | `frontend/modules/maintenance/components/VehicleReportCard.tsx` |
| 81 | 289 | `frontend/modules/violations/components/RentalViolationChargesTab.tsx` |
| 82 | 288 | `frontend/modules/finance/components/FinanceTransactionTable.tsx` |
| 83 | 286 | `frontend/modules/maintenance/components/InvoiceUploadModal.tsx` |
| 84 | 286 | `frontend/modules/leaves/components/LeaveRequestsTable.tsx` |
| 85 | 284 | `frontend/modules/salaries/components/SalaryRowCells.tsx` |
| 86 | 281 | `frontend/modules/vehicles/components/VehicleAssignmentTable.tsx` |
| 87 | 279 | `frontend/modules/settings/pages/SettingsHubPage.tsx` |
| 88 | 278 | `frontend/modules/leaves/components/LeaveRequestSummary.tsx` |
| 89 | 277 | `frontend/modules/violations/components/ViolationReviewQueue.tsx` |
| 90 | 277 | `frontend/modules/employees/components/EmployeeProfile.tsx` |
| 91 | 277 | `frontend/modules/auth/pages/LoginPage.tsx` |
| 92 | 275 | `frontend/modules/maintenance/components/InvoicesWorkspaceTab.tsx` |
| 93 | 273 | `frontend/modules/alerts/components/AlertsPageSections.tsx` |
| 94 | 270 | `frontend/modules/employees/components/add-modal/AddEmployeeComponents.tsx` |
| 95 | 268 | `frontend/shared/components/ui/combobox.tsx` |
| 96 | 268 | `frontend/modules/finance/pages/FinancePage.tsx` |
| 97 | 265 | `frontend/modules/vehicles/components/AssignmentRecordModals.tsx` |
| 98 | 258 | `frontend/modules/employees/components/add-modal/addEmployee.utils.tsx` |
| 99 | 256 | `frontend/modules/leaves/components/LeaveBalanceTable.tsx` |
| 100 | 256 | `frontend/modules/attendance/pages/AttendancePage.tsx` |
| 101 | 245 | `frontend/shared/components/ui/modal-shell.tsx` |
| 102 | 240 | `frontend/shared/components/ui/select.tsx` |
| 103 | 240 | `frontend/shared/components/KeyboardShortcuts.tsx` |
| 104 | 239 | `frontend/shared/components/sidebar/SidebarNav.tsx` |
| 105 | 239 | `frontend/modules/apps/components/AppModal.tsx` |
| 106 | 238 | `frontend/shared/components/ui/avatar-group.tsx` |
| 107 | 233 | `frontend/modules/violations/components/ViolationTable.tsx` |
| 108 | 230 | `frontend/modules/orders/components/DailyAppReportTab.tsx` |
| 109 | 229 | `frontend/modules/finance/components/TreasuryCategorySummaryTab.tsx` |
| 110 | 226 | `frontend/modules/salaries/components/schemes/SchemeSnapshotPinPanel.tsx` |
| 111 | 225 | `frontend/modules/apps/pages/AppsPage.tsx` |
| 112 | 224 | `frontend/modules/attendance/components/BulkAttendanceDialog.tsx` |
| 113 | 223 | `frontend/modules/employees/components/table/EmployeeTableFilters.tsx` |
| 114 | 222 | `frontend/modules/vehicles/components/MotorcyclePageSections.tsx` |
| 115 | 221 | `frontend/modules/employees/components/EmployeeActionsBar.tsx` |
| 116 | 216 | `frontend/modules/finance/components/TreasurySettingsTab.tsx` |
| 117 | 215 | `frontend/shared/components/ui/progress-indicators.tsx` |
| 118 | 215 | `frontend/modules/orders/components/NameMappingDialog.tsx` |
| 119 | 214 | `frontend/app/App.tsx` |
| 120 | 212 | `frontend/modules/settings/components/UsersManagementTab.tsx` |
| 121 | 209 | `frontend/modules/settings/components/AppWorkTypeSettings.tsx` |
| 122 | 208 | `frontend/shared/components/ui/tabs.tsx` |
| 123 | 205 | `frontend/modules/salaries/components/PayslipModal.tsx` |
| 124 | 204 | `frontend/shared/components/GlobalSearch.tsx` |
| 125 | 204 | `frontend/modules/salaries/components/SalarySlipModal.tsx` |
| 126 | 203 | `frontend/modules/advances/components/AdvanceTransactionsModal.tsx` |
| 127 | 202 | `frontend/modules/settings/components/CompanySettingsContent.tsx` |
| 128 | 202 | `frontend/modules/apps/components/AppEmployeesPanel.tsx` |
| 129 | 201 | `frontend/modules/apps/components/AppCard.tsx` |

<a id="a20"></a>

## A20 — أهداف إعادة الهيكلة اللي fallow رتّبها (135)

المصدر: `fallow health --targets`. الأولوية أعلى = أهم. "ترابط خفي" يعني ملفين بيتعدلوا مع بعض دايماً من غير ما واحد يستورد من التاني.

| # | الملف | الأولوية | النوع | التوصية |
|---:|---|---|---|---|
| 1 | `scripts/database/create-schema-only-evidence.mjs` | 38.6 | شيل كود ميت | شيل 4 export مش مستخدم (100% من الملف ميت) |
| 2 | `frontend/modules/employees/components/table/EmployeeTableFilters.tsx` | 37.1 | شيل كود ميت | شيل 7 export مش مستخدم (88% من الملف ميت) |
| 3 | `frontend/modules/vehicles/components/MotorcycleInventoryRow.tsx` | 31.6 | شيل كود ميت | شيل 11 export مش مستخدم (92% من الملف ميت) |
| 4 | `server/lib/telegram/operations.js` | 31.1 | شيل كود ميت | شيل 3 export مش مستخدم (60% من الملف ميت) |
| 5 | `server/lib/telegram/controlCenter.js` | 29.7 | شيل كود ميت | شيل 5 export مش مستخدم (50% من الملف ميت) |
| 6 | `server/lib/telegram/executive.js` | 29.4 | شيل كود ميت | شيل 2 export مش مستخدم (50% من الملف ميت) |
| 7 | `frontend/modules/alerts/lib/alertsViewModel.ts` | 27.8 | قسّم ملف عالي التأثير | قسّم الملف (391 سطر)؛ 10 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 8 | `frontend/modules/employees/components/add-modal/addEmployee.utils.tsx` | 27.7 | قسّم ملف عالي التأثير | قسّم الملف (259 سطر)؛ 5 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 9 | `frontend/shared/lib/salaryValidation.ts` | 26.2 | قسّم ملف عالي التأثير | قسّم الملف (54 سطر)؛ 5 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 10 | `frontend/modules/salaries/hooks/useSalaryTable.ts` | 26.1 | قسّم ملف عالي التأثير | قسّم الملف (107 سطر)؛ 10 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 11 | `frontend/modules/advances/hooks/useAdvanceTable.ts` | 26 | قسّم ملف عالي التأثير | قسّم الملف (217 سطر)؛ 3 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 12 | `frontend/modules/vehicles/components/VehicleColumnFilterControl.tsx` | 26 | شيل كود ميت | شيل 3 export مش مستخدم (75% من الملف ميت) |
| 13 | `frontend/modules/violations/lib/violationUtils.ts` | 25.6 | قسّم ملف عالي التأثير | قسّم الملف (90 سطر)؛ 5 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 14 | `frontend/modules/salaries/lib/salaryDomain.ts` | 38.2 | افصل دوال معقدة | افصل buildEmployeeSalaryRow (إدراكي: 31) في ملف 1109 سطر لدوال أصغر |
| 15 | `frontend/modules/vehicles/hooks/useMotorcycleFileActions.ts` | 25.4 | قسّم ملف عالي التأثير | قسّم الملف (148 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 16 | `frontend/modules/violations/components/ViolationReviewQueue.tsx` | 24.4 | ضيف اختبارات | 2 دالة معقدة من غير اختبارات؛ ضيف اختبارات قبل ما تعدّل |
| 17 | `frontend/modules/alerts/pages/AlertsPage.tsx` | 24.3 | افصل دوال معقدة | افصل Alerts (إدراكي: 54) في ملف 468 سطر لدوال أصغر |
| 18 | `frontend/modules/orders/lib/spreadsheetImportModel.ts` | 23.6 | شيل كود ميت | شيل 3 export مش مستخدم (75% من الملف ميت) |
| 19 | `frontend/modules/settings/components/ProfileSettingsContent.tsx` | 23.6 | افصل دوال معقدة | افصل ProfileSettingsContent (إدراكي: 38) في ملف 370 سطر لدوال أصغر |
| 20 | `scripts/database/drift-baseline.mjs` | 23.4 | قسّم ملف عالي التأثير | قسّم الملف (256 سطر)؛ 7 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 21 | `frontend/modules/attendance/lib/attendanceDomain.ts` | 22.8 | قسّم ملف عالي التأثير | قسّم الملف (221 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 22 | `frontend/modules/finance/components/FinanceTransactionTable.tsx` | 22.8 | شيل كود ميت | شيل 2 export مش مستخدم (67% من الملف ميت) |
| 23 | `server/lib/domains/telegram.js` | 34 | اكسر دورة استيراد | اكسر دورة الاستيراد؛ 10 ملف بيعتمد عليه والتعديل بينتشر في الدورة |
| 24 | `frontend/shared/lib/colorContrast.ts` | 22 | قسّم ملف عالي التأثير | قسّم الملف (73 سطر)؛ 11 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 25 | `frontend/modules/maintenance/components/VehicleReportCard.tsx` | 21.7 | شيل كود ميت | شيل 4 export مش مستخدم (67% من الملف ميت) |
| 26 | `frontend/modules/apps/lib/appsModel.ts` | 21.3 | قسّم ملف عالي التأثير | قسّم الملف (178 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 27 | `frontend/services/violationService.ts` | 21.3 | ترابط خفي | بيتعدل مع violation.types.ts في 6 كوميت (71% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 28 | `frontend/shared/components/sidebar/useMobileDrawer.ts` | 21.2 | شيل كود ميت | شيل 3 export مش مستخدم (60% من الملف ميت) |
| 29 | `frontend/modules/vehicles/components/VehicleFormModal.tsx` | 21.1 | افصل دوال معقدة | افصل VehicleFormModal (إدراكي: 34) في ملف 355 سطر لدوال أصغر |
| 30 | `frontend/modules/employees/lib/employeeUtils.ts` | 31.4 | قسّم ملف عالي التأثير | قسّم الملف (176 سطر)؛ 8 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 31 | `server/lib/telegramFuelImport.js` | 20.9 | شيل كود ميت | شيل 2 export مش مستخدم (50% من الملف ميت) |
| 32 | `server/lib/telegramWebhook.js` | 31.1 | اكسر دورة استيراد | اكسر دورة الاستيراد؛ 11 ملف بيعتمد عليه والتعديل بينتشر في الدورة |
| 33 | `frontend/modules/salaries/components/schemes/SchemeSnapshotPinPanel.tsx` | 20.8 | شيل كود ميت | شيل 5 export مش مستخدم (50% من الملف ميت) |
| 34 | `frontend/shared/lib/filterUtils.ts` | 20.7 | ضيف اختبارات | 2 دالة معقدة من غير اختبارات؛ ضيف اختبارات قبل ما تعدّل |
| 35 | `frontend/modules/settings/components/TelegramAudiencePanel.tsx` | 20.4 | افصل دوال معقدة | افصل TelegramAudiencePanel (إدراكي: 38) في ملف 438 سطر لدوال أصغر |
| 36 | `scripts/database/schema-only-recovery.mjs` | 30.3 | قسّم ملف عالي التأثير | قسّم الملف (214 سطر)؛ 6 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 37 | `frontend/shared/components/table/GlobalDataTableSorting.tsx` | 20.2 | قسّم ملف عالي التأثير | قسّم الملف (128 سطر)؛ 3 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 38 | `server/lib/telegram/delivery.js` | 20.2 | قسّم ملف عالي التأثير | قسّم الملف (98 سطر)؛ 5 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 39 | `frontend/modules/employees/components/profile/employeeProfile.utils.ts` | 30 | قسّم ملف عالي التأثير | قسّم الملف (91 سطر)؛ 7 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 40 | `frontend/modules/fuel/types/fuel.types.ts` | 30 | قسّم ملف عالي التأثير | قسّم الملف (167 سطر)؛ 16 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 41 | `frontend/shared/components/AppSidebar.tsx` | 20 | افصل دوال معقدة | افصل AppSidebar (إدراكي: 36) في ملف 357 سطر لدوال أصغر |
| 42 | `frontend/modules/salaries/components/SalaryTableHeader.tsx` | 19.9 | قسّم ملف عالي التأثير | قسّم الملف (137 سطر)؛ 3 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 43 | `frontend/shared/hooks/use-toast.ts` | 29.6 | قسّم ملف عالي التأثير | قسّم الملف (78 سطر)؛ 84 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 44 | `frontend/modules/maintenance/components/MaintenanceLogsTab.tsx` | 19.8 | افصل دوال معقدة | افصل MaintenanceLogsTab (إدراكي: 34) في ملف 352 سطر لدوال أصغر |
| 45 | `scripts/database/prepush-gate-lib.mjs` | 19.7 | قسّم ملف عالي التأثير | قسّم الملف (280 سطر)؛ 7 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 46 | `frontend/modules/orders/components/ShiftsTab.tsx` | 29.5 | افصل دوال معقدة | افصل ShiftsTab (إدراكي: 40) في ملف 522 سطر لدوال أصغر |
| 47 | `server/lib/telegramRiderSelfService.js` | 29.5 | اكسر دورة استيراد | اكسر دورة الاستيراد؛ 8 ملف بيعتمد عليه والتعديل بينتشر في الدورة |
| 48 | `api/_sharedPermits.js` | 19.5 | ضيف اختبارات | 2 دالة معقدة من غير اختبارات؛ ضيف اختبارات قبل ما تعدّل |
| 49 | `frontend/modules/salaries/components/SalaryRowCells.tsx` | 19.5 | افصل دوال معقدة | افصل SalaryRowCells (إدراكي: 67) في ملف 285 سطر لدوال أصغر |
| 50 | `frontend/shared/hooks/useCommercialRecords.ts` | 19.5 | قسّم ملف عالي التأثير | قسّم الملف (34 سطر)؛ 7 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 51 | `frontend/modules/employees/components/CommercialRecordsManager.tsx` | 19.4 | افصل دوال معقدة | افصل CommercialRecordsManager (إدراكي: 31) في ملف 458 سطر لدوال أصغر |
| 52 | `frontend/modules/vehicles/lib/vehicleFilters.ts` | 19.4 | قسّم ملف عالي التأثير | قسّم الملف (122 سطر)؛ 5 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 53 | `frontend/services/serviceError.ts` | 28.8 | قسّم ملف عالي التأثير | قسّم الملف (105 سطر)؛ 129 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 54 | `frontend/modules/salaries/lib/salaryUtils.ts` | 28.5 | قسّم ملف عالي التأثير | قسّم الملف (173 سطر)؛ 17 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 55 | `frontend/modules/vehicles/components/VehicleDetailsModal.tsx` | 19 | افصل دوال معقدة | افصل VehicleDetailsModal (إدراكي: 31) في ملف 297 سطر لدوال أصغر |
| 56 | `frontend/shared/lib/chunkLoadRecovery.ts` | 19 | قسّم ملف عالي التأثير | قسّم الملف (74 سطر)؛ 6 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 57 | `frontend/modules/salaries/lib/salaryExcelImport.ts` | 18.9 | ضيف اختبارات | 6 دالة معقدة من غير اختبارات؛ ضيف اختبارات قبل ما تعدّل |
| 58 | `frontend/modules/vehicles/components/MotorcyclePrintTable.tsx` | 18.9 | شيل كود ميت | شيل 2 export مش مستخدم (67% من الملف ميت) |
| 59 | `frontend/services/vehicleReportService.ts` | 28.3 | افصل دوال معقدة | افصل getVehicleReport (إدراكي: 35) في ملف 283 سطر لدوال أصغر |
| 60 | `scripts/database/prepush-sql-risk.mjs` | 18.8 | شيل كود ميت | شيل 2 export مش مستخدم (50% من الملف ميت) |
| 61 | `frontend/modules/fuel/lib/fuelCalculations.ts` | 18.7 | قسّم ملف عالي التأثير | قسّم الملف (29 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 62 | `frontend/services/performanceService.ts` | 28 | قسّم ملف عالي التأثير | قسّم الملف (571 سطر)؛ 18 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 63 | `frontend/modules/fuel/components/FuelImportDialog.tsx` | 18.5 | افصل دوال معقدة | افصل FuelImportDialog (إدراكي: 32) في ملف 448 سطر لدوال أصغر |
| 64 | `frontend/modules/settings/components/CompanySettingsContent.tsx` | 18.5 | افصل دوال معقدة | افصل CompanySettingsContent (إدراكي: 30) في ملف 203 سطر لدوال أصغر |
| 65 | `frontend/shared/components/sidebar/SidebarNav.tsx` | 18.5 | شيل كود ميت | شيل 3 export مش مستخدم (50% من الملف ميت) |
| 66 | `frontend/app/App.tsx` | 18.4 | ترابط خفي | بيتعدل مع routesManifest.ts في 13 كوميت (55% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 67 | `frontend/app/providers/AuthContext.tsx` | 27.2 | افصل دوال معقدة | افصل AuthProvider (إدراكي: 32) في ملف 470 سطر لدوال أصغر |
| 68 | `scripts/database/deploy-guard.mjs` | 27 | قسّم ملف عالي التأثير | قسّم الملف (669 سطر)؛ 9 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 69 | `frontend/modules/orders/lib/shiftsGrid.ts` | 18 | ضيف اختبارات | 7 دالة معقدة من غير اختبارات؛ ضيف اختبارات قبل ما تعدّل |
| 70 | `frontend/shared/lib/validation.ts` | 18 | قسّم ملف عالي التأثير | قسّم الملف (106 سطر)؛ 6 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 71 | `frontend/modules/employees/pages/EmployeesPage.tsx` | 17.9 | افصل دوال معقدة | افصل Employees (إدراكي: 41) في ملف 420 سطر لدوال أصغر |
| 72 | `frontend/modules/violations/lib/violationTableColumns.ts` | 17.9 | قسّم ملف عالي التأثير | قسّم الملف (93 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 73 | `frontend/services/dashboardService.ts` | 17.8 | قسّم ملف عالي التأثير | قسّم الملف (431 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 74 | `frontend/shared/test/mocks/supabaseClientMock.ts` | 26.4 | قسّم ملف عالي التأثير | قسّم الملف (94 سطر)؛ 33 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 75 | `frontend/modules/maintenance/components/VehicleReportSections.tsx` | 17.5 | شيل كود ميت | شيل 2 export مش مستخدم (50% من الملف ميت) |
| 76 | `scripts/database/pending-conflict-allowance.mjs` | 17.5 | قسّم ملف عالي التأثير | قسّم الملف (165 سطر)؛ 5 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 77 | `frontend/shared/hooks/usePermissions.ts` | 26.2 | اكسر دورة استيراد | اكسر دورة الاستيراد؛ 61 ملف بيعتمد عليه والتعديل بينتشر في الدورة |
| 78 | `frontend/shared/lib/logger.ts` | 26.2 | قسّم ملف عالي التأثير | قسّم الملف (142 سطر)؛ 84 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 79 | `frontend/shared/lib/alertsBuilder.ts` | 26.1 | ترابط خفي | بيتعدل مع alertsService.ts في 7 كوميت (52% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 80 | `frontend/modules/employees/lib/employeeArabicTemplateImport.ts` | 17.4 | قسّم ملف عالي التأثير | قسّم الملف (341 سطر)؛ 3 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 81 | `frontend/app/i18n/language.ts` | 25.8 | قسّم ملف عالي التأثير | قسّم الملف (39 سطر)؛ 21 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 82 | `frontend/modules/orders/components/TelegramOrdersSendDialog.tsx` | 25.8 | افصل دوال معقدة | افصل TelegramOrdersSendDialog (إدراكي: 35) في ملف 519 سطر لدوال أصغر |
| 83 | `scripts/database/validate-backup-restore.mjs` | 17.2 | قسّم ملف عالي التأثير | قسّم الملف (292 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 84 | `frontend/shared/hooks/useAuthQueryGate.ts` | 25.4 | قسّم ملف عالي التأثير | قسّم الملف (22 سطر)؛ 74 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 85 | `frontend/modules/salaries/components/PayslipModal.tsx` | 16.9 | افصل دوال معقدة | افصل PayslipModal (إدراكي: 31) في ملف 206 سطر لدوال أصغر |
| 86 | `frontend/shared/lib/xlsx.ts` | 25.2 | قسّم ملف عالي التأثير | قسّم الملف (197 سطر)؛ 41 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 87 | `frontend/shared/lib/queryKeys/violations.ts` | 16.8 | قسّم ملف عالي التأثير | قسّم الملف (16 سطر)؛ 5 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 88 | `scripts/ui-audit/ui-audit.mjs` | 16.2 | ضيف اختبارات | 5 دالة معقدة من غير اختبارات؛ ضيف اختبارات قبل ما تعدّل |
| 89 | `frontend/app/routesManifest.ts` | 16 | ترابط خفي | بيتعدل مع App.tsx في 13 كوميت (55% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 90 | `frontend/shared/lib/employeeTierExcel.ts` | 16 | قسّم ملف عالي التأثير | قسّم الملف (159 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 91 | `frontend/modules/orders/lib/gridHelpers.ts` | 15.9 | قسّم ملف عالي التأثير | قسّم الملف (92 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 92 | `scripts/database/create-t4-schema-only-evidence.mjs` | 15.8 | ضيف اختبارات | 3 دالة معقدة من غير اختبارات؛ ضيف اختبارات قبل ما تعدّل |
| 93 | `frontend/modules/leaves/components/LeaveRequestDialog.tsx` | 15.7 | ترابط خفي | بيتعدل مع LeaveRequestsTable.tsx في 5 كوميت (83% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 94 | `server/lib/domains/telegramCampaigns.js` | 15.7 | اكسر دورة استيراد | اكسر دورة الاستيراد عشان التعديل مايتنقلش لملفات كتير |
| 95 | `frontend/modules/advances/lib/advanceForms.ts` | 15.4 | قسّم ملف عالي التأثير | قسّم الملف (79 سطر)؛ 3 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 96 | `scripts/database/restore-evidence.mjs` | 15.4 | قسّم ملف عالي التأثير | قسّم الملف (38 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 97 | `frontend/modules/settings/pages/SalarySchemesPage.tsx` | 22.9 | افصل دوال معقدة | افصل SalarySchemes (إدراكي: 45) في ملف 650 سطر لدوال أصغر |
| 98 | `scripts/ui-audit/source.mjs` | 15.2 | قسّم ملف عالي التأثير | قسّم الملف (195 سطر)؛ 3 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 99 | `frontend/shared/lib/sortTableIndicators.ts` | 14.9 | قسّم ملف عالي التأثير | قسّم الملف (62 سطر)؛ 3 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 100 | `scripts/baseline/compare-catalog.mjs` | 14.7 | ضيف اختبارات | 2 دالة معقدة من غير اختبارات؛ ضيف اختبارات قبل ما تعدّل |
| 101 | `frontend/modules/violations/components/ViolationSearchTab.tsx` | 14.5 | افصل دوال معقدة | افصل ViolationSearchTab (إدراكي: 31) في ملف 346 سطر لدوال أصغر |
| 102 | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts` | 21.7 | افصل دوال معقدة | افصل useSpreadsheetGrid (إدراكي: 55) في ملف 513 سطر لدوال أصغر |
| 103 | `frontend/modules/orders/components/OrdersGridTable.tsx` | 14.4 | افصل دوال معقدة | افصل OrdersGridTable (إدراكي: 31) في ملف 374 سطر لدوال أصغر |
| 104 | `frontend/services/alertsService.ts` | 14.3 | ترابط خفي | بيتعدل مع alertsBuilder.ts في 7 كوميت (52% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 105 | `shared/fuelImportCore.js` | 21.2 | قسّم ملف عالي التأثير | قسّم الملف (588 سطر)؛ 7 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 106 | `frontend/modules/employees/lib/employeeFieldValidation.ts` | 14.2 | قسّم ملف عالي التأثير | قسّم الملف (32 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 107 | `server/lib/domains/shared.js` | 14.2 | قسّم ملف عالي التأثير | قسّم الملف (42 سطر)؛ 4 ملف بيعتمد عليه فأي تعديل بيأثر عليهم |
| 108 | `frontend/modules/salaries/components/SalaryTable.tsx` | 21 | افصل دوال معقدة | افصل SalaryTable (إدراكي: 43) في ملف 523 سطر لدوال أصغر |
| 109 | `frontend/modules/leaves/components/LeaveRequestsTable.tsx` | 13.9 | ترابط خفي | بيتعدل مع LeaveRequestDialog.tsx في 5 كوميت (83% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 110 | `server/lib/requestValidation.js` | 13.7 | ترابط خفي | بيتعدل مع telegramService.ts في 13 كوميت (63% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 111 | `frontend/modules/violations/hooks/useViolationTable.ts` | 20.5 | افصل دوال معقدة | افصل useViolationTable (إدراكي: 38) في ملف 699 سطر لدوال أصغر |
| 112 | `scripts/database/prepush-gate.mjs` | 20.4 | افصل دوال معقدة | افصل printReport (إدراكي: 49) في ملف 794 سطر لدوال أصغر |
| 113 | `frontend/modules/maintenance/components/SparePartsTab.tsx` | 19.7 | ترابط خفي | بيتعدل مع MaintenanceLogsTab.tsx في 11 كوميت (65% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 114 | `frontend/modules/settings/components/UsersAndPermissions.tsx` | 19.5 | افصل دوال معقدة | افصل UsersAndPermissions (إدراكي: 60) في ملف 686 سطر لدوال أصغر |
| 115 | `scripts/database/prepush-ownership.mjs` | 19.4 | افصل دوال معقدة | افصل normalizeSqlCommentsAndWhitespace (إدراكي: 47) وcompareOwnedEntry (إدراكي: 39) في ملف 678 سطر لدوال أصغر |
| 116 | `frontend/shared/components/table/GlobalTableKeyboardNavigation.tsx` | 12.9 | ضيف اختبارات | 2 دالة معقدة من غير اختبارات؛ ضيف اختبارات قبل ما تعدّل |
| 117 | `frontend/services/telegramService.ts` | 19.1 | ترابط خفي | بيتعدل مع requestValidation.js في 13 كوميت (63% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 118 | `frontend/modules/settings/components/TelegramCampaignsPanel.tsx` | 19 | افصل دوال معقدة | افصل TelegramCampaignsPanel (إدراكي: 40) في ملف 525 سطر لدوال أصغر |
| 119 | `frontend/e2e/ui-review/inPageAudit.ts` | 18.2 | افصل دوال معقدة | افصل inPageAudit (إدراكي: 111) في ملف 304 سطر لدوال أصغر |
| 120 | `frontend/modules/salaries/pages/SalariesPage.tsx` | 18.2 | افصل دوال معقدة | افصل Salaries (إدراكي: 71) في ملف 616 سطر لدوال أصغر |
| 121 | `frontend/modules/settings/components/ProjectSettings.tsx` | 18.2 | افصل دوال معقدة | افصل ProjectSettings (إدراكي: 30) في ملف 573 سطر لدوال أصغر |
| 122 | `server/lib/telegram/simulator.js` | 12 | اكسر دورة استيراد | اكسر دورة الاستيراد عشان التعديل مايتنقلش لملفات كتير |
| 123 | `frontend/modules/salaries/lib/salaryExcelExport.ts` | 17.7 | ضيف اختبارات | 4 دالة معقدة من غير اختبارات؛ ضيف اختبارات قبل ما تعدّل |
| 124 | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx` | 17.5 | افصل دوال معقدة | افصل SalarySlipTelegramSendPanel (إدراكي: 44) في ملف 700 سطر لدوال أصغر |
| 125 | `frontend/modules/attendance/components/PendingAttendanceRequestsBanner.tsx` | 17.2 | افصل دوال معقدة | افصل PendingAttendanceRequestsBanner (إدراكي: 30) في ملف 512 سطر لدوال أصغر |
| 126 | `scripts/check-migration-history.mjs` | 17.2 | افصل دوال معقدة | افصل splitSqlStatements (إدراكي: 49) في ملف 563 سطر لدوال أصغر |
| 127 | `server/lib/domains/telegramSalarySlips.js` | 16.9 | اكسر دورة استيراد | اكسر دورة الاستيراد عشان التعديل مايتنقلش لملفات كتير |
| 128 | `frontend/modules/salaries/lib/salaryPrintTemplate.ts` | 10.8 | ترابط خفي | بيتعدل مع salarySlipTranslations.ts في 5 كوميت (67% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 129 | `frontend/shared/constants/permissionPages.ts` | 10 | ترابط خفي | بيتعدل مع usePermissions.ts في 7 كوميت (58% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 130 | `frontend/shared/lib/effectivePermissions.ts` | 10 | اكسر دورة استيراد | اكسر دورة الاستيراد عشان التعديل مايتنقلش لملفات كتير |
| 131 | `frontend/modules/settings/components/TelegramBotSetupDialog.tsx` | 12.5 | افصل دوال معقدة | افصل TelegramBotSetupDialog (إدراكي: 37) في ملف 627 سطر لدوال أصغر |
| 132 | `frontend/shared/lib/salarySlipTranslations.ts` | 7.8 | ترابط خفي | بيتعدل مع salaryPrintTemplate.ts في 5 كوميت (67% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 133 | `frontend/modules/fuel/components/FuelImportDialog.test.tsx` | 7.2 | ترابط خفي | بيتعدل مع fuelSpreadsheetImport.test.ts في 5 كوميت (53% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 134 | `frontend/modules/fuel/lib/fuelSpreadsheetImport.test.ts` | 6.4 | ترابط خفي | بيتعدل مع FuelImportDialog.tsx في 9 كوميت (62% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |
| 135 | `frontend/shared/lib/alertsBuilder.test.ts` | 1.8 | ترابط خفي | بيتعدل مع alertsService.ts في 5 كوميت (50% ترابط) من غير استيراد بينهم؛ خلّي الاعتماد صريح أو اجمع المنطق المشترك في موديول واحد |

<a id="a21"></a>

## A21 — أعلى 60 بؤرة ساخنة (تعقيد × كثرة تعديل) (60)

المصدر: `fallow health --hotspots`. دي ترتيب مخاطر مش أخطاء. العدد الكلي 653.

| # | الملف | الدرجة | الكوميتات | الاتجاه |
|---:|---|---|---|---|
| 1 | `frontend/modules/salaries/components/SalaryTable.tsx` | 21.5 | 46 | cooling |
| 2 | `frontend/modules/maintenance/components/VehicleReportsTab.tsx` | 21 | 49 | cooling |
| 3 | `frontend/modules/alerts/pages/AlertsPage.tsx` | 19.9 | 42 | cooling |
| 4 | `frontend/modules/finance/pages/FinancePage.tsx` | 16 | 38 | stable |
| 5 | `frontend/modules/employees/components/table/EmployeeTableRenderers.tsx` | 16 | 38 | cooling |
| 6 | `frontend/modules/salaries/lib/salaryDomain.ts` | 15.2 | 34 | cooling |
| 7 | `frontend/modules/fuel/hooks/useFuelPage.ts` | 15.1 | 39 | cooling |
| 8 | `frontend/modules/finance/components/TreasuryTab.tsx` | 14.3 | 34 | cooling |
| 9 | `frontend/modules/employees/components/EmployeeTable.tsx` | 13.9 | 51 | cooling |
| 10 | `frontend/modules/orders/hooks/useSpreadsheetGrid.ts` | 12.9 | 37 | cooling |
| 11 | `frontend/shared/components/ui/date-picker-range.tsx` | 12.1 | 15 | accelerating |
| 12 | `frontend/modules/attendance/components/MonthlyRecord.tsx` | 12.1 | 41 | cooling |
| 13 | `frontend/modules/employees/hooks/useEmployeeTable.ts` | 11 | 22 | stable |
| 14 | `frontend/shared/components/table/GlobalDataTableSorting.tsx` | 11 | 9 | accelerating |
| 15 | `frontend/modules/orders/components/ShiftsTab.tsx` | 10.8 | 31 | cooling |
| 16 | `frontend/modules/salaries/components/SalaryTableCells.tsx` | 10.8 | 18 | accelerating |
| 17 | `frontend/modules/maintenance/components/SparePartsTab.tsx` | 10.6 | 31 | cooling |
| 18 | `frontend/shared/components/AppSidebar.tsx` | 10.5 | 43 | cooling |
| 19 | `frontend/modules/vehicles/pages/VehicleAssignmentPage.tsx` | 10.3 | 23 | cooling |
| 20 | `frontend/app/App.tsx` | 10.3 | 35 | cooling |
| 21 | `server/lib/domains/telegram.js` | 9.6 | 21 | cooling |
| 22 | `server/lib/telegramWebhook.js` | 9.6 | 21 | cooling |
| 23 | `frontend/modules/maintenance/pages/VehicleReportPage.tsx` | 9.6 | 30 | cooling |
| 24 | `frontend/modules/settings/pages/SalarySchemesPage.tsx` | 9.5 | 15 | cooling |
| 25 | `api/_lib.js` | 9.4 | 18 | cooling |
| 26 | `frontend/modules/employees/pages/EmployeesPage.tsx` | 9.3 | 35 | cooling |
| 27 | `frontend/modules/salaries/pages/SalariesPage.tsx` | 9.2 | 31 | stable |
| 28 | `server/index.js` | 9.2 | 29 | cooling |
| 29 | `frontend/modules/alerts/lib/alertsViewModel.ts` | 9.1 | 12 | cooling |
| 30 | `frontend/modules/finance/pages/FinancePage.test.tsx` | 9.1 | 12 | cooling |
| 31 | `frontend/services/attendanceService.ts` | 9 | 22 | stable |
| 32 | `frontend/modules/violations/components/ViolationTable.tsx` | 8.9 | 18 | accelerating |
| 33 | `frontend/modules/salaries/components/SalarySlipTemplateEditor.tsx` | 8.8 | 21 | stable |
| 34 | `frontend/modules/fuel/types/fuel.types.ts` | 8.7 | 16 | cooling |
| 35 | `frontend/modules/salaries/lib/buildSalarySlipHTML.ts` | 8.6 | 23 | stable |
| 36 | `frontend/services/employeeService.ts` | 8.6 | 22 | stable |
| 37 | `frontend/modules/alerts/components/AlertCard.tsx` | 8.6 | 13 | accelerating |
| 38 | `frontend/modules/advances/hooks/useAdvanceTable.ts` | 8.5 | 12 | stable |
| 39 | `frontend/services/settingsHubService.ts` | 8.5 | 16 | stable |
| 40 | `frontend/modules/maintenance/components/MaintenanceLogsTab.tsx` | 8.4 | 22 | cooling |
| 41 | `frontend/modules/employees/components/EmployeeKPIs.tsx` | 8.4 | 22 | stable |
| 42 | `frontend/modules/violations/components/ViolationReviewQueue.tsx` | 8.3 | 11 | cooling |
| 43 | `frontend/modules/orders/pages/OrdersPage.tsx` | 8.3 | 20 | stable |
| 44 | `frontend/modules/maintenance/components/InvoiceUploadModal.tsx` | 8.2 | 20 | cooling |
| 45 | `frontend/shared/lib/alertsBuilder.ts` | 8.1 | 20 | cooling |
| 46 | `frontend/app/routesManifest.ts` | 8.1 | 25 | cooling |
| 47 | `frontend/modules/salaries/components/schemes/SchemeFormModal.tsx` | 8 | 15 | cooling |
| 48 | `frontend/modules/salaries/hooks/useSalaryPersistence.ts` | 8 | 19 | cooling |
| 49 | `frontend/shared/components/ui/multi-select.tsx` | 8 | 12 | accelerating |
| 50 | `frontend/modules/employees/components/profile/employeeProfile.utils.ts` | 8 | 7 | stable |
| 51 | `frontend/modules/settings/components/ProfileSettingsContent.tsx` | 7.9 | 12 | stable |
| 52 | `frontend/services/salaryService.ts` | 7.8 | 21 | cooling |
| 53 | `frontend/modules/violations/hooks/useViolationTable.ts` | 7.7 | 18 | accelerating |
| 54 | `frontend/modules/auth/pages/LoginPage.tsx` | 7.7 | 26 | cooling |
| 55 | `frontend/modules/dashboard/components/PerformanceDetailedTable.tsx` | 7.7 | 18 | stable |
| 56 | `frontend/modules/settings/pages/SettingsHubPage.tsx` | 7.4 | 22 | stable |
| 57 | `frontend/modules/employees/components/tiers/TierComponents.tsx` | 7.4 | 13 | cooling |
| 58 | `shared/fuelImportCore.js` | 7.2 | 12 | cooling |
| 59 | `scripts/database/schema-only-recovery.mjs` | 7.2 | 4 | stable |
| 60 | `frontend/modules/employees/components/add-modal/addEmployee.utils.tsx` | 7.2 | 7 | stable |
