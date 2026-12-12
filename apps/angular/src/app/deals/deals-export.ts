const ARRAY_SEPARATOR = ';';
const CSV_SEPARATOR = ',';
const ROW_SEPARATOR = '\n';
const NEEDS_QUOTES = /[",\n\r]/;

/** Text of one value: null and undefined are empty, arrays join with ';'. */
function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(cellText).join(ARRAY_SEPARATOR);
  return String(value);
}

/** Quotes a cell when it holds a separator, a quote or a line break; inner quotes are doubled. */
function escapeCell(text: string): string {
  return NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * CSV of plain records, as react-admin's default exporter (jsonexport) writes it. Columns are the
 * union of the record keys in first-seen order; the raw stored values are written, nothing joined.
 */
export function toCsv(rows: readonly object[]): string {
  const records = rows.map((row) => row as Record<string, unknown>);
  const headers = [...new Set(records.flatMap((record) => Object.keys(record)))];
  const lines = records.map((record) =>
    headers.map((header) => escapeCell(cellText(record[header]))).join(CSV_SEPARATOR),
  );
  return [headers.map(escapeCell).join(CSV_SEPARATOR), ...lines].join(ROW_SEPARATOR);
}

/** Starts a browser download of the CSV text as `<filename>.csv`. */
export function downloadCsv(csv: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.csv`;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
