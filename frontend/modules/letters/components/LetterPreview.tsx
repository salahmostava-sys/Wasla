import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** A4 at 96 dpi — the width `buildLetterHTML` lays the page out at. */
const PAGE_WIDTH = 794;
const PAGE_HEIGHT = 1123;

/**
 * Live preview of the exact HTML that prints and becomes the PDF. Sandboxed with no
 * permissions (no scripts, no same-origin), and scaled down to fit its column.
 */
export function LetterPreview({ html }: Readonly<{ html: string }>) {
  const { t } = useTranslation();
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const node = frameRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? PAGE_WIDTH;
      setScale(Math.min(1, width / PAGE_WIDTH));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frameRef} className="w-full overflow-hidden rounded-lg border border-border bg-muted/40">
      {/* Sized to the scaled page and centred, so a column wider than A4 frames it evenly. */}
      <div className="mx-auto" style={{ width: PAGE_WIDTH * scale, height: PAGE_HEIGHT * scale }}>
        <iframe
          title={t('letterPreviewTitle')}
          sandbox=""
          srcDoc={html}
          className="block origin-top-left border-0 bg-background rtl:origin-top-right"
          style={{ width: PAGE_WIDTH, height: PAGE_HEIGHT, transform: `scale(${scale})` }}
        />
      </div>
    </div>
  );
}
