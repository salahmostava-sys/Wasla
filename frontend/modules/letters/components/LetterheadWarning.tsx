import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { LetterheadPiece } from '../lib/letterheadStatus';

const PIECE_LABEL_KEYS: Record<LetterheadPiece, string> = {
  companyName: 'letterheadPieceCompanyName',
  crNumber: 'letterheadPieceCrNumber',
  logo: 'letterheadPieceLogo',
  managerName: 'letterheadManagerName',
  managerTitle: 'letterheadManagerTitle',
  stamp: 'letterheadStamp',
  signature: 'letterheadSignature',
};

export const LETTERHEAD_SETTINGS_HREF = '/settings?tab=company#letterhead';

/**
 * Lists the letterhead pieces that are not set up yet, and configured images that
 * could not be loaded, with a link to fix them.
 */
export function LetterheadWarning({
  missing,
  failedImages = [],
}: Readonly<{ missing: LetterheadPiece[]; failedImages?: LetterheadPiece[] }>) {
  const { t, i18n } = useTranslation();
  if (missing.length === 0 && failedImages.length === 0) return null;
  const separator = i18n.language === 'ar' ? '، ' : ', ';
  const list = (pieces: LetterheadPiece[]) => pieces.map((piece) => t(PIECE_LABEL_KEYS[piece])).join(separator);

  return (
    <div
      role="status"
      className="flex flex-wrap items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm"
    >
      <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-foreground">{t('letterheadMissingTitle')}</p>
        {missing.length > 0 ? (
          <p className="text-muted-foreground">{t('letterheadMissingBody', { pieces: list(missing) })}</p>
        ) : null}
        {failedImages.length > 0 ? (
          <p className="text-muted-foreground">{t('letterheadImageFailed', { pieces: list(failedImages) })}</p>
        ) : null}
      </div>
      <Link
        to={LETTERHEAD_SETTINGS_HREF}
        className="shrink-0 self-center rounded-md text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {t('letterheadComplete')}
      </Link>
    </div>
  );
}
