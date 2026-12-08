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

/** Lists the letterhead pieces that are not set up yet, with a link to fix them. */
export function LetterheadWarning({ missing }: Readonly<{ missing: LetterheadPiece[] }>) {
  const { t } = useTranslation();
  if (missing.length === 0) return null;
  const pieces = missing.map((piece) => t(PIECE_LABEL_KEYS[piece])).join('، ');

  return (
    <div
      role="status"
      className="flex flex-wrap items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm"
    >
      <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-foreground">{t('letterheadMissingTitle')}</p>
        <p className="text-muted-foreground">{t('letterheadMissingBody', { pieces })}</p>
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
