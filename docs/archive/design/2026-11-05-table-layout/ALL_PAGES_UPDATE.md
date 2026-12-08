# Restored compact table layouts

Restored the all-pages density changes following the user's instruction to continue.
Ordinary tables use content widths and smaller horizontal cell insets. Vehicle and
communications inventories retain explicit column widths. The vehicle status trigger
is 96px wide instead of 128px, inside a 108px column. Its desktop height is 32px;
the mobile height remains 44px.

Verification: TypeScript and targeted ESLint passed. The restored changes previously
passed 97 focused tests; an additional 11 tests passed after restoration. Browser
capture covered 29 surfaces at three viewports with no document overflow or page errors
using synthetic local data. Twenty populated surfaces have matched before/after images
in `artifacts/all-tables-spacing-before-after.html`. Empty fixture states are excluded
from that comparison list.
