import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { AlertTriangle, Check, X, SkipForward } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { ScrollArea } from '@shared/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import { Badge } from '@shared/components/ui/badge';
import type { UnmatchedEmployeeName } from '@shared/lib/nameMatching';

type Props = Readonly<{
  open: boolean;
  unmatched: UnmatchedEmployeeName[];
  onConfirm: (mapping: Map<string, string>) => void;
  onCancel: () => void;
}>;

export function NameMappingDialog({ open, unmatched, onConfirm, onCancel }: Readonly<Props>) {
  const { t, i18n } = useTranslation();
  const [mapping, setMapping] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    if (open) {
      setMapping(new Map());
    }
  }, [open, unmatched]);

  const handleSelectEmployee = (importedName: string, employeeId: string) => {
    setMapping((prev) => {
      const next = new Map(prev);
      if (employeeId === 'skip') {
        next.delete(importedName);
      } else {
        next.set(importedName, employeeId);
      }
      return next;
    });
  };

  const handleConfirm = () => {
    onConfirm(mapping);
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel()}>
      <DialogContent className="sm:max-w-2xl" dir={i18n.dir()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="text-warning" size={20} />
            {t('importNamesReview')}
          </DialogTitle>
          <DialogDescription>
            {t('importNamesDescription', { count: unmatched.length })}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[400px] pe-4">
          <div className="space-y-4">
            {unmatched.map((item) => (
              <NameMappingRow
                key={item.name}
                item={item}
                matched={mapping.has(item.name)}
                selectedEmployeeId={mapping.get(item.name)}
                onSelect={handleSelectEmployee}
              />
            ))}
          </div>
        </ScrollArea>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onCancel}>
            {t('importNamesCancel')}
          </Button>
          <Button onClick={handleConfirm}>
            {t('importNamesContinue', {
              matched: mapping.size,
              skipped: unmatched.length - mapping.size,
            })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const getSimilarityColor = (similarity: number) => {
  if (similarity >= 80) return 'bg-success';
  if (similarity >= 60) return 'bg-warning';
  return 'bg-destructive';
};

function NameMappingRow({
  item,
  matched,
  selectedEmployeeId,
  onSelect,
}: Readonly<{
  item: UnmatchedEmployeeName;
  matched: boolean;
  selectedEmployeeId: string | undefined;
  onSelect: (name: string, id: string) => void;
}>) {
  const { t } = useTranslation();
  function renderEmployeeSelector() {
    function renderSkipOption() {
      return (
        <SelectItem value="skip">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <SkipForward size={13} aria-hidden /> {t('importNamesSkip')}
          </span>
        </SelectItem>
      );
    }

    return (
      <Select
        value={selectedEmployeeId || 'skip'}
        onValueChange={(value) => onSelect(item.name, value)}
      >
        <SelectTrigger aria-label={t('importNamesChooseFor', { name: item.name })}>
          <SelectValue placeholder={t('importNamesPlaceholder')} />
        </SelectTrigger>
        <SelectContent>
          {renderSkipOption()}
          {nameSuggestions(item, t)}
        </SelectContent>
      </Select>
    );
  }

  return (
    <div className="border rounded-lg p-4 space-y-3">
      <div className="flex items-center justify-between">
        <ImportedNameDetails item={item} />
        {matched ? (
          <Badge variant="outline" className="gap-1">
            <Check size={12} className="text-success" />
            {t('importNamesMatched')}
          </Badge>
        ) : (
          <Badge variant="outline" className="gap-1">
            <X size={12} className="text-destructive" />
            {t('importNamesUnmatched')}
          </Badge>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">{t('importNamesChoose')}</p>
        {renderEmployeeSelector()}
      </div>

      {item.suggestions.length > 0 && (
        <div className="text-xs text-muted-foreground">{t('importNamesSuggestionsHint')}</div>
      )}
    </div>
  );
}

function ImportedNameDetails({ item }: Readonly<{ item: UnmatchedEmployeeName }>) {
  const { t, i18n } = useTranslation();
  return (
    <div>
      <p className="text-sm font-medium">{t('importNamesFileName')}</p>
      <p className="text-base font-bold text-destructive">{item.name}</p>
      {item.rowIndexes && item.rowIndexes.length > 0 && (
        <p className="text-xs text-muted-foreground mt-1">
          {t('importNamesRows', { rows: item.rowIndexes.join(i18n.dir() === 'rtl' ? '، ' : ', ') })}
        </p>
      )}
      <p className="text-xs text-muted-foreground mt-1">
        {item.reason === 'low-confidence'
          ? t('importNamesLowConfidence', { percent: Math.round(item.bestSimilarity) })
          : t('importNamesNoMatch')}
      </p>
    </div>
  );
}

function nameSuggestions(item: UnmatchedEmployeeName, t: TFunction) {
  return item.suggestions.length > 0 ? (
    item.suggestions.map((suggestion) => (
      <SelectItem key={suggestion.id} value={suggestion.id}>
        <div className="flex items-center gap-2 w-full">
          <span>{suggestion.name}</span>
          <div className="flex items-center gap-1 ms-auto">
            <div className={`h-2 w-2 rounded-full ${getSimilarityColor(suggestion.similarity)}`} />
            <span className="text-xs text-muted-foreground">
              {Math.round(suggestion.similarity)}%
            </span>
          </div>
        </div>
      </SelectItem>
    ))
  ) : (
    <SelectItem value="no-suggestions" disabled>
      <span className="text-muted-foreground">{t('importNamesNoSuggestions')}</span>
    </SelectItem>
  );
}
