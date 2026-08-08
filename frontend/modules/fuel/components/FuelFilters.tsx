import { Search, FolderOpen, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { loadXlsx } from '@shared/lib/xlsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@shared/components/ui/dropdown-menu';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import type { AppRow, MonthlyRow } from '@modules/fuel/types/fuel.types';

export function FuelFiltersToolbar(props: Readonly<{
  search: string;
  setSearch: (v: string) => void;
  view: 'monthly' | 'daily' | 'spreadsheet';
  handleExportMonthly: () => void;
  handleExportDaily: () => void;
  onOpenImport: () => void;
  monthlyRows: MonthlyRow[];
}>) {
  const { search, setSearch, view, handleExportMonthly, handleExportDaily, onOpenImport, monthlyRows } = props;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <div className="relative w-[240px] min-w-[200px] max-w-[300px]">
        <Search size={14} className="absolute inset-inline-start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <Input
          aria-label="البحث باسم المندوب"
          placeholder="بحث باسم المندوب…"
          className={`h-8 ps-8 text-xs ${search.trim() ? 'pe-[3.5rem]' : 'pe-3'}`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search.trim() ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="absolute left-1 top-1/2 -translate-y-1/2 h-7 px-2 text-[10px] text-muted-foreground"
            onClick={() => setSearch('')}
          >
            تصفير
          </Button>
        ) : null}
      </div>
      {view === 'monthly' ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs">
              <FolderOpen size={14} /> ملفات
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={handleExportMonthly} className="flex items-center gap-2">
              <Download size={14} className="text-muted-foreground" />
              <span>تصدير Excel (ملخص شهري)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={async () => {
                const XLSX = await loadXlsx();
                const headers = ['اسم المندوب', 'الكيلومترات', 'تكلفة البنزين (ر.س)', 'ملاحظات'];
                const rows = monthlyRows.map((row) => [
                  row.employee_name,
                  row.km_total,
                  row.fuel_cost,
                  '',
                ]);
                const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, 'قالب');
                XLSX.writeFile(wb, 'template_fuel.xlsx');
              }}
              className="flex items-center gap-2"
            >
              <FileSpreadsheet size={14} className="text-muted-foreground" />
              <span>تحميل قالب الاستيراد</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onOpenImport} className="flex items-center gap-2">
              <Upload size={14} className="text-muted-foreground" />
              <span>استيراد GPS شهري</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {view === 'daily' ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs">
              <FolderOpen size={14} /> ملفات
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={handleExportDaily} className="flex items-center gap-2">
              <Download size={14} className="text-muted-foreground" />
              <span>تصدير Excel</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

export function FuelPlatformTabs(props: Readonly<{
  platformTab: string;
  setPlatformTab: (v: string) => void;
  apps: AppRow[];
}>) {
  const { platformTab, setPlatformTab, apps } = props;

  return (
    <div className="flex flex-wrap gap-2 items-center">
      <span className="text-xs text-muted-foreground font-medium">المنصة:</span>
      <Button variant="ghost"
        type="button"
        onClick={() => setPlatformTab('all')}
        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${platformTab === 'all' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border hover:bg-muted/50'}`}
      >
        الكل
      </Button>
      {apps.map(a => (
        <Button variant="ghost"
          key={a.id}
          type="button"
          onClick={() => setPlatformTab(a.id)}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${platformTab === a.id ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border hover:bg-muted/50'}`}
        >
          {a.name}
        </Button>
      ))}
    </div>
  );
}
