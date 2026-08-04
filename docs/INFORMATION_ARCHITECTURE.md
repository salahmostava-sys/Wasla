# Wasla Information Architecture (IA)

**Product:** Wasla Delivery & Fleet Management System (نظام وصلة لإدارة المندوبين والأسطول)  
**Target Viewport:** Cockpit Dense Operational Dashboard (Desktop 1280px+, Tablet 768px, Mobile 375px)  
**Primary Language:** Arabic (RTL-First), English (LTR Secondary)  

---

## 🗺️ Site Map & Module Hierarchy

```
Wasla App Shell (http://localhost:3000)
├── 🏠 Dashboard / الرئيسية
│   └── `/dashboard` (Executive KPI Cards, Live Platform Status, Alert Wall)
│
├── 👥 HR & Staff / الموارد البشرية
│   ├── `/employees` (Employee Directory, Onboarding, Documents)
│   ├── `/salaries` (Monthly Payroll, Bonus/Deduction Calculation, Payslips)
│   └── `/advances` (Cash Advances, Loan Repayment Tracking)
│
├── 📦 Operations / العمليات
│   ├── `/orders` (Daily/Monthly Delivery Matrix, App Orders Sync)
│   ├── `/branches` (Branch Operational Performance & Targets)
│   └── `/settlements` (Rider & App Cash Settlement Reconciliation)
│
├── 💰 Finance & Treasury / المالية
│   ├── `/cash-closing` (Daily Cash Vault & Safe Closings)
│   ├── `/bank-reconciliations` (Bank Transfers vs System Records)
│   └── `/financial-overview` (P&L Summary, Operating Costs)
│
├── 🚚 Fleet & Assets / الأسطول والصيانة
│   ├── `/fuel` (Fuel Expense Matrix, Consumption Rate per Order)
│   ├── `/maintenance` (Vehicle Repairs, Maintenance Logs, Spare Parts)
│   ├── `/violations` (Traffic Violations, Saher Invoices)
│   └── `/vehicle-assignments` (Rider to Vehicle Assignment History)
│
└── ⚙️ System Administration / إعدادات النظام
    ├── `/company-structure` (Organisational Tree, Shifts)
    ├── `/commercial-records` (CR Registrations, Tax IDs)
    ├── `/users` (System User Accounts & Login Access)
    └── `/roles` (Role-Based Access Control / RBAC Permissions)
```

---

## 🧭 Navigation Model

### 1. Primary Navigation (Sidebar)
- **Position:** Right-aligned (RTL) / Left-aligned (LTR).
- **Structure:** Collapsible Accordion Sections grouped by domain: `dashboard`, `hr`, `operations`, `finance`, `fleet`, `system`.
- **States:** Collapsed Icon Rail (64px) vs Expanded Dock (240px). Active route highlighted in solid `#1F54AD` with high-contrast text.

### 2. Secondary Navigation (In-Page Tabs & Sub-Toolbars)
- Contextual tabs for complex sub-modules (e.g., `/fuel` tabs: `summary` | `fuel` | `km`).
- Date picker & platform filter bar anchored below the page header.

### 3. Utility Navigation (App Header Bar)
- System Notifications / Alert Bell (`/alerts`).
- Global Search / Quick Navigation shortcut.
- Language Switcher (AR/EN toggle).
- User Profile Drawer & Logout Trigger.

---

## 📋 Content Hierarchy (Page Blueprint)

### Standard Operational View Strategy (80/20 Rule)
1. **Header Zone (Top Left / Right):** Page Title, Subtitle, and Primary Actions (e.g., "Import Spreadsheet", "Add Record", "Print Report").
2. **KPI Summary Cards (Top Grid):** 3-4 key performance cards (e.g., Total Fuel Cost, Total Orders, Average Cost/Order).
3. **Filter & Action Toolbar:** Month/Year selector, Branch/Platform filters, Search input.
4. **Primary Data Matrix (Center Zone):** High-density spreadsheet table with fixed columns and sticky scroll.
5. **Pagination & Footers:** Total record counts and page controls.

---

## 🔄 Critical User Flows

### Flow 1: Monthly Fuel & Consumption Audit (`/fuel`)
```
[User lands on /fuel]
   │
   ├──> Selects Target Month/Year (e.g. 2026-07)
   │
   ├──> [Import Spreadsheet] ---> Uploads Excel/CSV ---> Validates License Plates & Riders
   │
   ├──> Reviews "MegaSpreadsheetTable"
   │      - Checks Daily Fuel & Delivered Orders
   │      - Inspects "معدل الاستهلاك" (Cost/Order) for Outliers
   │
   └──> Click [Print Report] ---> Generates PDF Summary Document
```

### Flow 2: Payroll & Salary Approval (`/salaries`)
```
[User lands on /salaries]
   │
   ├──> System Calculates Base Salary + Order Commission - Advances - Violations
   │
   ├──> User Inspects Rider Breakdown & Adjusts Manual Deductions
   │
   └──> Clicks [Approve Payroll] ---> Generates PDF Payslips for All Riders
```

---

## 🏷️ Standardized Terminology Glossary

| Operational Concept | Interface Label (AR) | Interface Label (EN) | Rationale / Standard |
|---|---|---|---|
| Delivery Rider / Driver | **المندوب** | Delegate / Rider | Industry standard in KSA delivery ops |
| Delivered Orders | **الطلبات** | Orders | Concise delivery metric |
| Fuel Expense | **البنزين** | Fuel | Direct operational term |
| Fuel Cost per Order | **معدل الاستهلاك** | Consumption Rate | Explicit financial efficiency metric |
| Traffic Violation | **المخالفة** | Violation | Clear legal/financial category |
| Vehicle Assignment | **إسناد المركبة** | Vehicle Assignment | Unambiguous fleet terminology |
