# Repeating the browser audit

Run from the repository root after installing workspace dependencies and building `frontend`. These scripts need `@playwright/test` with its Chromium runtime; they use the version already available in this workspace. `contact.py` additionally needs Python/Pillow.

Create `.tmp/system-audit` and `.design/system-audit/screenshots` if absent. Run:

```powershell
npm run build -w frontend
node .design/system-audit/tools/sweep.mjs after
node .design/system-audit/tools/sweep.mjs pop-final
node .design/system-audit/tools/scenarios.mjs pop
node .design/system-audit/tools/states.mjs pop
node .design/system-audit/tools/invoices.mjs pop
node .design/system-audit/tools/extra-tabs.mjs pop-extra
node .design/system-audit/tools/bottom.mjs pop
```

The sweep writes JSON after each case. It checks 53 route/tab states at three widths, with a dark mobile screenshot. `bottom.mjs` depends on the populated sweep output. Optional contact sheets use `contact.py 375 pop-final`, `contact.py 1280 pop-final`, or `contact.py dark pop-final`; bottom sheets use `375 bottom` or `1280 bottom`. Update the Python root path if replaying elsewhere.

The HTTP fixture binds an ephemeral loopback port. It serves the real built application, intercepts the dummy Auth identity, serves synthetic API responses, and blocks external service connections except Google Fonts. No production credentials are read by these scripts; build configuration remains the responsibility of the normal frontend build. Fake IDs and JWT signatures are unusable on production. Forms are opened and cancelled rather than persisted. No email, Telegram message, real database mutation, or production load test runs.

The failure scenario intentionally emits HTTP 503 console messages; distinguish them from `pageerror`. It waits for the visible retry state before recovering. Comparison uses two dummy invoices and verifies both prices and an empty search result. Do not treat missing fixture contracts, animation frames, synthetic elapsed times, or stubbed permissions as production defects, production timing, or security proof.

The security workflow is separate, source-only and incomplete after repeated platform delegation rejection; these browser fixtures do not meet or replace the runtime security audit's isolation and independent-verification requirements.
