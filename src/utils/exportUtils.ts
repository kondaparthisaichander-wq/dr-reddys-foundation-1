import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ExportRow {
  'Serial Number': number;
  'Training Centre': string;
  'Trainer Name': string;
  'Batch Name': string;
  'Batch ID': string;
  'Aptitude Topic': string;
  'Completion Date': string;
  'Completion Status': string;
}

export interface ExportSummary {
  total: number;
  completed: number;
  inProgress: number;
  notStarted: number;
  percentage: number;
}

export interface ExportMetadata {
  reportTitle?: string;
  centreScope?: string;
  appliedFilters?: string;
  generatedDate?: string;
  summary?: ExportSummary;
}

export interface PdfExportOptions {
  appTitle?: string;
  generatedDate?: string;
  appliedFilters?: string;
  summary?: ExportSummary;
}

const STANDARD_HEADERS: (keyof ExportRow)[] = [
  'Serial Number',
  'Training Centre',
  'Trainer Name',
  'Batch Name',
  'Batch ID',
  'Aptitude Topic',
  'Completion Date',
  'Completion Status',
];

export function exportRowsToExcel(
  rows: ExportRow[],
  filename: string,
  sheetName = 'Aptitude Report',
  metadata?: ExportMetadata
): void {
  let worksheet: XLSX.WorkSheet;

  if (metadata) {
    const aoa: (string | number)[][] = [
      [`Aptitude Topic Tracker — ${metadata.reportTitle || sheetName}`],
      [
        'Training Centre Scope:',
        metadata.centreScope || 'All Training Centres',
        'Generated On (IST):',
        metadata.generatedDate || '—',
      ],
      ['Applied Filters:', metadata.appliedFilters || 'All Records (No Filters Applied)'],
    ];

    if (metadata.summary) {
      const s = metadata.summary;
      aoa.push([
        'Summary Metrics:',
        `Total: ${s.total}`,
        `Completed: ${s.completed}`,
        `In Progress: ${s.inProgress}`,
        `Not Started: ${s.notStarted}`,
        `Completion: ${s.percentage}%`,
      ]);
    }

    aoa.push([]);
    aoa.push([...STANDARD_HEADERS]);
    for (const row of rows) {
      aoa.push(STANDARD_HEADERS.map((key) => row[key]));
    }
    worksheet = XLSX.utils.aoa_to_sheet(aoa);
  } else {
    worksheet = XLSX.utils.json_to_sheet(rows);
  }

  worksheet['!cols'] = [
    { wch: 16 },
    { wch: 20 },
    { wch: 22 },
    { wch: 26 },
    { wch: 18 },
    { wch: 36 },
    { wch: 18 },
    { wch: 18 },
  ];

  const workbook = XLSX.utils.book_new();
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, '').trim().slice(0, 31) || 'Report';
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheet);
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportMatrixToExcel(
  headers: string[],
  dataRows: (string | number)[][],
  filename: string
): void {
  const aoa = [headers, ...dataRows];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet['!cols'] = headers.map((_, idx) => ({ wch: idx === 0 ? 36 : 24 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Batch Topic Matrix');
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportRowsToCSV(rows: ExportRow[], filename: string): void {
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    STANDARD_HEADERS.join(','),
    ...rows.map((row) => STANDARD_HEADERS.map((h) => escapeCsv(row[h])).join(',')),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportRowsToPDF(
  rows: ExportRow[],
  title: string,
  subtitle: string,
  filename: string,
  options?: PdfExportOptions
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const appTitle = options?.appTitle || 'Aptitude Topic Tracker';

  // Top brand strip
  doc.setFillColor(17, 28, 54); // #111C36
  doc.rect(0, 0, pageWidth, 56, 'F');

  doc.setFontSize(9.5);
  doc.setTextColor(147, 197, 253);
  doc.text(appTitle.toUpperCase(), marginX, 22);

  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(title, marginX, 42);

  if (options?.generatedDate) {
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text(`Generated: ${options.generatedDate} (IST)`, pageWidth - marginX, 42, { align: 'right' });
  }

  let cursorY = 74;

  // Subtitle & Applied Filters
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, marginX, cursorY);
  cursorY += 14;

  if (options?.appliedFilters) {
    const filterLines = doc.splitTextToSize(
      `Applied Filters: ${options.appliedFilters}`,
      pageWidth - marginX * 2
    );
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(filterLines, marginX, cursorY);
    cursorY += filterLines.length * 11 + 6;
  }

  // Summary stats band
  if (options?.summary) {
    const s = options.summary;
    const boxWidth = pageWidth - marginX * 2;
    doc.setFillColor(244, 247, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, cursorY, boxWidth, 34, 4, 4, 'FD');

    const cols = [
      { label: 'TOTAL RECORDS', val: String(s.total), color: [15, 23, 42] as [number, number, number] },
      { label: 'COMPLETED', val: String(s.completed), color: [5, 150, 105] as [number, number, number] },
      { label: 'IN PROGRESS', val: String(s.inProgress), color: [217, 119, 6] as [number, number, number] },
      { label: 'NOT STARTED', val: String(s.notStarted), color: [71, 85, 105] as [number, number, number] },
      { label: 'COMPLETION RATE', val: `${s.percentage}%`, color: [37, 99, 235] as [number, number, number] },
    ];
    const colW = boxWidth / cols.length;
    cols.forEach((c, idx) => {
      const cx = marginX + idx * colW + 12;
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(c.label, cx, cursorY + 13);
      doc.setFontSize(11);
      doc.setTextColor(c.color[0], c.color[1], c.color[2]);
      doc.text(c.val, cx, cursorY + 27);
    });
    cursorY += 46;
  }

  autoTable(doc, {
    startY: cursorY,
    head: [[
      'S.No',
      'Training Centre',
      'Trainer Name',
      'Batch Name',
      'Batch ID',
      'Aptitude Topic',
      'Completion Date',
      'Status',
    ]],
    body: rows.map((r) => [
      r['Serial Number'],
      r['Training Centre'],
      r['Trainer Name'],
      r['Batch Name'],
      r['Batch ID'],
      r['Aptitude Topic'],
      r['Completion Date'],
      r['Completion Status'],
    ]),
    styles: {
      fontSize: 8.5,
      cellPadding: 5,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [17, 28, 54],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: marginX, right: marginX, bottom: 38 },
  });

  // Page numbers across all generated pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 28, pageWidth - marginX, pageHeight - 28);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`${appTitle} · ${title}`, marginX, pageHeight - 15);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 15, { align: 'right' });
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function downloadBlankImportTemplate(): void {
  const headers = [
    'Training Centre',
    'Trainer Name',
    'Batch Name',
    'Batch ID',
    'Aptitude Topic',
    'Completion Status',
    'Completion Date (DD/MM/YYYY)',
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers]);
  ws['!cols'] = headers.map(() => ({ wch: 24 }));

  const wsGuide = XLSX.utils.aoa_to_sheet([
    ['Field', 'Allowed Values / Format'],
    ['Training Centre', 'Must match an existing Training Centre name (e.g., Hyderabad, Bangalore, Indore, Chennai)'],
    ['Trainer Name', 'Existing trainer name or new trainer to create (Admin only)'],
    ['Batch Name', 'Existing batch name or new batch to create'],
    ['Batch ID', 'Unique batch code / ID (e.g., HYD-2026-B1)'],
    ['Aptitude Topic', 'Exact aptitude topic name'],
    ['Completion Status', 'Not Started, In Progress, or Completed'],
    ['Completion Date (DD/MM/YYYY)', 'DD/MM/YYYY or YYYY-MM-DD (past or today in IST; never future)'],
  ]);
  wsGuide['!cols'] = [{ wch: 30 }, { wch: 76 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Topic Completions');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Import Instructions');
  XLSX.writeFile(wb, 'Aptitude_Topic_Tracker_Import_Template.xlsx');
}

export function downloadTopicListTemplate(): void {
  const headers = ['Sequence Number', 'Topic Name', 'Topic Category', 'Status'];
  const ws = XLSX.utils.aoa_to_sheet([headers]);
  ws['!cols'] = [{ wch: 18 }, { wch: 40 }, { wch: 24 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Master Topics');
  XLSX.writeFile(wb, 'Aptitude_Master_Topics_Template.xlsx');
}
