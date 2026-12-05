import ExcelJS from 'exceljs';

export interface SheetRow {
  /** 1始まりの行番号（エラー表示用） */
  row: number;
  values: Record<string, string>;
}

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if ('richText' in v && Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('');
    if ('text' in v && typeof v.text === 'string') return v.text;
    if ('result' in v && v.result !== undefined) return cellText(v.result as ExcelJS.CellValue);
  }
  return String(v);
}

/** シートを「見出し行 → 値」の行の配列にする。見出しは1行目 */
export async function readWorkbook(path: string): Promise<Map<string, SheetRow[]>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const out = new Map<string, SheetRow[]>();
  wb.eachSheet((ws) => {
    const header: string[] = [];
    ws.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
      header[col] = cellText(cell.value).trim();
    });
    const rows: SheetRow[] = [];
    ws.eachRow({ includeEmpty: false }, (r, rowNumber) => {
      if (rowNumber === 1) return;
      const values: Record<string, string> = {};
      let any = false;
      header.forEach((h, col) => {
        if (!h) return;
        const t = cellText(r.getCell(col).value).trim();
        values[h] = t;
        if (t) any = true;
      });
      if (any) rows.push({ row: rowNumber, values });
    });
    out.set(ws.name, rows);
  });
  return out;
}
