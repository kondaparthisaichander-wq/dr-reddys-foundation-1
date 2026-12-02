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

export function exportRowsToExcel(rows: ExportRow[], filename: string, sheetName = 'Aptitude Report'): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 14 },
    { wch: 18 },
    { wch: 22 },
    { wch: 24 },
    { wch: 16 },
    { wch: 34 },
    { wch: 16 },
    { wch: 18 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportMatrixToExcel(
  headers: string[],
  dataRows: (string | number)[][],
  filename: string
): void {
  const aoa = [headers, ...dataRows];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet['!cols'] = headers.map((_, idx) => ({ wch: idx === 0 ? 36 : 22 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Batch Topic Matrix');
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportRowsToCSV(rows: ExportRow[], filename: string): void {
  const headers: (keyof ExportRow)[] = [
    'Serial Number',
    'Training Centre',
    'Trainer Name',
    'Batch Name',
    'Batch ID',
    'Aptitude Topic',
    'Completion Date',
    'Completion Status',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => escapeCsv(row[h])).join(',')),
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
  filename: string
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(16);
  doc.setTextColor(15, 29, 58);
  doc.text(title, 40, 42);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 40, 60);

  autoTable(doc, {
    startY: 74,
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
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 29, 58], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 40, right: 40 },
  });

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
  const instructions = [
    ['Hyderabad', '', '', '', '', 'Not Started / In Progress / Completed', 'DD/MM/YYYY (leave blank if not completed)'],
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
  void instructions;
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
