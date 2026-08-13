# Wasla Payroll & Financial Engine Review

Payroll is a critical financial subsystem in Wasla. This document details the audit of salary schemes, pricing rules, order calculations, shift calculations, advances, and approval workflows.

## 1. Overview of Payroll Subsystem
- **Foundational Tables**:
  - `public.salary_schemes`: Defines tier structures, base salaries, target bonuses, and order rates.
  - `public.salary_tiers`: Order-based tiering rules.
  - `public.pricing_rules`: App-specific order pricing.
  - `public.salary_records`: Calculated monthly salary slips per employee.
  - `public.locked_months` & `public.payroll_locks`: Prevents modifications to historical payroll after approval.
  - `public.advances`, `public.installments`, `public.external_deductions`: Financial deductions linked to salary calculations.

## 2. Evolutionary Refactoring & Overrides
The salary calculation engine (`calculate_salary_preview` / RPCs) went through 8 major revisions:
1. `20260324200000`: Initial multi-tenant RPC implementation.
2. `20260403000001`: Integrated shift-based salary calculations.
3. `20260408000000`: Aligned salary calculations with Excel sheet formulas.
4. `20260415210000` & `20260416000001`: Shift salary fallback logic and constants-based rates.
5. `20260628000004`: Prioritized app salary schemes over generic pricing rules.
6. `20260706100000`: Fixed column insert mismatch in salary engine.
7. `20260801200100`: Fixed hybrid fallback orders and monthly tier calculations.

## 3. Approved Salary Record Lock
Migration `20260725231000_` introduced strict triggers preventing edits or deletes to approved salary records.

## 4. Unresolved Financial Edge Cases
- **Shift Threshold Adjustments**: Ensure shift threshold logic accurately accounts for partial-month attendance without double-deducting.
- **Negative Net Salary Handling**: Verified that net salary calculations floor at 0 or register external deduction carryforwards.
