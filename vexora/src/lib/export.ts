// Excel (.xlsx) ve PDF dışa aktarma. Kütüphaneler yalnız gerektiğinde yüklenir.
type Rec = Record<string, string | number>;
const stamp = () => new Date().toISOString().slice(0, 10);
const safe = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase();

export async function exportExcel(title: string, rows: Rec[]) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const cols = Object.keys(rows[0] || {});
  const data = [
    cols.map((c) => ({ value: c, fontWeight: 'bold' as const })),
    ...rows.map((r) => cols.map((c) => ({ value: r[c] === '' ? null : r[c], type: typeof r[c] === 'number' ? Number : String }))),
  ];
  await writeXlsxFile(data as any, { columns: cols.map(() => ({ width: 22 })) } as any).toFile(`vexora-${safe(title)}-${stamp()}.xlsx`);
}

export async function exportPdf(title: string, rows: Rec[], subtitle = '') {
  const pdfMake: any = (await import('pdfmake/build/pdfmake')).default;
  const vfs: any = (await import('pdfmake/build/vfs_fonts')).default;
  pdfMake.vfs = vfs?.pdfMake?.vfs ?? vfs?.vfs ?? vfs;
  const cols = Object.keys(rows[0] || {});
  const doc = {
    pageOrientation: cols.length > 6 ? 'landscape' : 'portrait', pageSize: 'A4', pageMargins: [28, 40, 28, 40],
    content: [
      { text: 'SWIPEVERSE PRIVATE · VEXORA', fontSize: 8, color: '#888', characterSpacing: 1.5 },
      { text: title, fontSize: 16, bold: true, margin: [0, 4, 0, 2] },
      { text: `${subtitle ? subtitle + ' · ' : ''}Oluşturma: ${new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date())}`, fontSize: 8, color: '#666', margin: [0, 0, 0, 12] },
      { table: { headerRows: 1, widths: cols.map(() => '*'), body: [cols.map((c) => ({ text: c, bold: true, fontSize: 8, fillColor: '#f1f1f4' })), ...rows.map((r) => cols.map((c) => ({ text: String(r[c] ?? ''), fontSize: 8 })))] }, layout: 'lightHorizontalLines' },
    ],
    defaultStyle: { font: 'Roboto' },
  };
  pdfMake.createPdf(doc).download(`vexora-${safe(title)}-${stamp()}.pdf`);
}
