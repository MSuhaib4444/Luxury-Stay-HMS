import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { PassThrough } from 'node:stream';

function formatMoneyMinor(minor = 0, currency = 'USD') {
  const amt = (Number(minor || 0) / 100).toFixed(2);
  const symbol =
    currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'CHF' ? 'CHF ' : '$';
  return `${symbol}${amt}`;
}

function formatCellValue(value, colType, currency = 'USD', { rawNumericForExcel = false } = {}) {
  if (value === null || value === undefined || value === '') return '';
  if (colType === 'currency') {
    if (rawNumericForExcel) return Math.round(Number(value) || 0) / 100;
    return formatMoneyMinor(value, currency);
  }
  if (colType === 'percent') {
    if (rawNumericForExcel) return Number(value || 0);
    return `${Number(value || 0).toFixed(1)}%`;
  }
  if (colType === 'number') {
    return typeof value === 'number' ? value : String(value);
  }
  return String(value);
}

function csvSafeCell(str) {
  const text = String(str ?? '');
  const guarded = /^[=+@-]/.test(text) && !/^-\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  if (/[",\r\n]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

export async function streamCsvReport(writableStream, reportData) {
  const currency = reportData.branch?.currency || 'USD';
  const rows = reportData.allRows || reportData.items || [];
  const cols = reportData.columns || [];

  writableStream.write('\uFEFF');
  writableStream.write(`${cols.map((c) => csvSafeCell(c.label)).join(',')}\r\n`);

  for (const row of rows) {
    const line = cols
      .map((c) => csvSafeCell(formatCellValue(row[c.key], c.type, currency)))
      .join(',');
    writableStream.write(`${line}\r\n`);
  }

  writableStream.end();
}

export function generateCsvBuffer(reportData) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const pt = new PassThrough();
    pt.on('data', (c) => chunks.push(c));
    pt.on('end', () => resolve(Buffer.concat(chunks)));
    pt.on('error', reject);
    streamCsvReport(pt, reportData).catch(reject);
  });
}

export async function streamExcelReport(writableStream, reportData) {
  const currency = reportData.branch?.currency || 'USD';
  const rows = reportData.allRows || reportData.items || [];
  const cols = reportData.columns || [];

  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: writableStream,
    useStyles: true,
    useSharedStrings: true,
  });

  const sheet = workbook.addWorksheet(reportData.title?.slice(0, 30) || 'Report', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  const titleRow = sheet.addRow([
    `${reportData.title} — ${reportData.branch?.name || 'LuxuryStay'}`,
  ]);
  titleRow.font = { bold: true, size: 14, color: { argb: 'FF0E1A2B' } };
  titleRow.commit();

  const metaRow = sheet.addRow([
    `Period: ${reportData.window?.from || ''} to ${reportData.window?.to || ''}`,
    `Currency: ${currency}`,
    `Generated: ${new Date().toISOString().slice(0, 16)} UTC`,
  ]);
  metaRow.font = { italic: true, size: 10, color: { argb: 'FF7B8594' } };
  metaRow.commit();

  sheet.addRow([]).commit();

  sheet.columns = cols.map((c) => ({
    key: c.key,
    width: Math.max(16, c.label.length + 6),
  }));

  const headerRow = sheet.addRow(cols.map((c) => c.label));
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16263D' } };
    cell.font = { bold: true, color: { argb: 'FFFAF6EF' }, size: 11 };
    cell.border = { bottom: { style: 'medium', color: { argb: 'FFB58E4C' } } };
  });
  headerRow.commit();

  for (const r of rows) {
    const values = cols.map((c) =>
      formatCellValue(r[c.key], c.type, currency, { rawNumericForExcel: true })
    );
    const excelRow = sheet.addRow(values);
    excelRow.eachCell((cell, colNum) => {
      const colMeta = cols[colNum - 1];
      if (colMeta?.type === 'currency') {
        cell.numFmt = currency === 'EUR' ? '€#,##0.00' : '$#,##0.00';
      } else if (colMeta?.type === 'percent') {
        cell.numFmt = '0.0"%"';
      }
    });
    excelRow.commit();
  }

  await workbook.commit();
}

export async function generateExcelBuffer(reportData) {
  const chunks = [];
  const pt = new PassThrough();
  const done = new Promise((resolve, reject) => {
    pt.on('data', (c) => chunks.push(c));
    pt.on('end', () => resolve(Buffer.concat(chunks)));
    pt.on('error', reject);
  });
  await streamExcelReport(pt, reportData);
  return done;
}

export function streamPdfReport(writableStream, reportData) {
  return new Promise((resolve, reject) => {
    const currency = reportData.branch?.currency || 'USD';
    const cols = reportData.columns || [];
    const rows = (reportData.allRows || reportData.items || []).slice(0, 150);

    const doc = new PDFDocument({
      size: 'A4',
      layout: cols.length > 6 ? 'landscape' : 'portrait',
      margin: 36,
      info: {
        Title: reportData.title || 'LuxuryStay Executive Report',
        Author: 'LuxuryStay Hospitality HMS',
      },
    });

    doc.on('error', reject);
    doc.on('end', resolve);
    doc.pipe(writableStream);

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

    const drawHeader = () => {
      doc.save();
      doc.rect(36, 30, pageWidth, 64).fill('#16263D');
      doc
        .fillColor('#D8BC84')
        .fontSize(9)
        .font('Helvetica-Bold')
        .text('LUXURYSTAY HOSPITALITY · EXECUTIVE ANALYTICS', 50, 42);
      doc
        .fillColor('#FAF6EF')
        .fontSize(16)
        .font('Helvetica-Bold')
        .text(reportData.title || 'Management Report', 50, 56);
      doc
        .fillColor('#EFE7DA')
        .fontSize(9)
        .font('Helvetica')
        .text(
          `${reportData.branch?.name || 'Portfolio'}  |  ${reportData.window?.from || ''} to ${reportData.window?.to || ''}`,
          50,
          76
        );
      doc.rect(36, 94, pageWidth, 2).fill('#B58E4C');
      doc.restore();
      doc.y = 112;
    };

    drawHeader();

    const summaryEntries = Object.entries(reportData.summary || {}).slice(0, 4);
    if (summaryEntries.length > 0) {
      doc.save();
      doc.rect(36, doc.y, pageWidth, 34).fill('#FAF6EF').stroke('#E4DCCD');
      const boxW = pageWidth / summaryEntries.length;
      summaryEntries.forEach(([k, v], i) => {
        const displayVal = /Minor$/.test(k)
          ? formatMoneyMinor(v, currency)
          : /Percent$/.test(k)
            ? `${v}%`
            : String(v);
        const cleanLabel = k
          .replace(/Minor$|Percent$/g, '')
          .replace(/([A-Z])/g, ' $1')
          .trim();
        doc
          .fillColor('#7B8594')
          .fontSize(7.5)
          .font('Helvetica-Bold')
          .text(cleanLabel.toUpperCase(), 44 + i * boxW, doc.y + 6, { width: boxW - 10 });
        doc
          .fillColor('#0E1A2B')
          .fontSize(10.5)
          .font('Helvetica-Bold')
          .text(displayVal, 44 + i * boxW, doc.y + 17, { width: boxW - 10 });
      });
      doc.restore();
      doc.y += 46;
    }

    const colWidth = pageWidth / Math.max(1, cols.length);
    const drawTableHeader = () => {
      const y = doc.y;
      doc.save();
      doc.rect(36, y, pageWidth, 22).fill('#EFE7DA');
      cols.forEach((c, idx) => {
        doc
          .fillColor('#0E1A2B')
          .fontSize(8)
          .font('Helvetica-Bold')
          .text(c.label, 40 + idx * colWidth, y + 6, {
            width: colWidth - 8,
            ellipsis: true,
          });
      });
      doc.restore();
      doc.y = y + 24;
    };

    drawTableHeader();

    rows.forEach((r, idx) => {
      if (doc.y > doc.page.height - 60) {
        doc.addPage();
        drawHeader();
        drawTableHeader();
      }
      const y = doc.y;
      if (idx % 2 === 1) {
        doc
          .save()
          .rect(36, y - 1, pageWidth, 18)
          .fill('#FAF6EF')
          .restore();
      }
      cols.forEach((c, cIdx) => {
        const text = formatCellValue(r[c.key], c.type, currency);
        doc
          .fillColor('#3B4656')
          .fontSize(8)
          .font('Helvetica')
          .text(text, 40 + cIdx * colWidth, y + 3, {
            width: colWidth - 8,
            ellipsis: true,
          });
      });
      doc.y = y + 19;
    });

    doc.end();
  });
}

export function generatePdfBuffer(reportData) {
  const chunks = [];
  const pt = new PassThrough();
  const done = new Promise((resolve, reject) => {
    pt.on('data', (c) => chunks.push(c));
    pt.on('end', () => resolve(Buffer.concat(chunks)));
    pt.on('error', reject);
    streamPdfReport(pt, reportData).catch(reject);
  });
  return done;
}
