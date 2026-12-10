import { useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { exportLetterheadImage } from '@shared/lib/letterheadImage';

type Point = { x: number; y: number };

export function DrawSignatureDialog({ onClose, onDraw }: Readonly<{ onClose: () => void; onDraw: (file: File) => void }>) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<{ id: number; point: Point } | null>(null);
  const [hasInk, setHasInk] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [failed, setFailed] = useState(false);

  function draw(event: PointerEvent<HTMLCanvasElement>) {
    const target = event.currentTarget;
    const rect = target.getBoundingClientRect();
    const point = {
      x: (event.clientX - rect.left) * target.width / rect.width,
      y: (event.clientY - rect.top) * target.height / rect.height,
    };
    const context = target.getContext('2d');
    if (!context) return;
    context.strokeStyle = '#151716';
    context.fillStyle = context.strokeStyle;
    context.lineWidth = 4;
    context.lineCap = 'round';
    context.beginPath();
    if (stroke.current) {
      context.moveTo(stroke.current.point.x, stroke.current.point.y);
      context.lineTo(point.x, point.y);
      context.stroke();
    } else {
      context.arc(point.x, point.y, context.lineWidth / 2, 0, 2 * Math.PI);
      context.fill();
    }
    stroke.current = { id: event.pointerId, point };
  }

  function clear() {
    const target = canvas.current;
    if (target) target.getContext('2d')?.clearRect(0, 0, target.width, target.height);
    setHasInk(false);
    setFailed(false);
  }

  async function accept() {
    if (!canvas.current || !hasInk || exporting) return;
    setExporting(true);
    setFailed(false);
    try {
      onDraw(await exportLetterheadImage(canvas.current, 'signature.png'));
    } catch {
      setFailed(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !exporting) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('letterheadDraw')}</DialogTitle>
          <DialogDescription>{t('letterheadDrawHint')}</DialogDescription>
        </DialogHeader>
        <canvas
          ref={canvas}
          width={640}
          height={240}
          aria-label={t('letterheadDraw')}
          className="w-full touch-none rounded-xl border border-border bg-white"
          onPointerDown={(event) => {
            if (event.button !== 0 || stroke.current || exporting) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            draw(event);
            setHasInk(true);
          }}
          onPointerMove={(event) => { if (stroke.current?.id === event.pointerId) draw(event); }}
          onLostPointerCapture={(event) => { if (stroke.current?.id === event.pointerId) stroke.current = null; }}
        />
        {failed && <p role="alert" className="text-sm text-destructive">{t('letterheadImageError')}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={exporting}>{t('cancel')}</Button>
          <Button type="button" variant="outline" onClick={clear} disabled={!hasInk || exporting}>{t('letterheadClearDrawing')}</Button>
          <Button type="button" onClick={accept} disabled={!hasInk || exporting}>{t('letterheadUseDrawing')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
