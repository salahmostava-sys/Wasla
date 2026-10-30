# Changelog

## [Unreleased]

- Give table headers a pale-blue fill with navy labels, stripe even rows, and keep each employees-table filter arrow beside its own column label.
- Render only the permissions matrix layout that fits the screen instead of both, halving its render cost and keeping its tests within their timeouts under load.
- Change the sidebar from dark navy to royal blue, and rebuild the login screen as a split screen with a royal-blue panel listing the workspace's modules.
- Fix permanent platform deletion running archive instead, and keep removal confirmation open until the operation succeeds so failures can be retried.
- Improve the blue and white login screen, password readability, and colored summary cards.
- Fix alert filters and editable date ranges, vehicle report printing, responsive layouts, and accessible controls.
- Reduce duplicate requests and add bounded API ingress protection and consistent PDF upload limits.
- Add pending database guards for account state, administrative session revocation, permission changes, and locked order months.
- Reduce production JavaScript size with Terser while preserving error monitoring and bundle limits.
