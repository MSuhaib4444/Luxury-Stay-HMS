import { SavedReport, User } from '../models/index.js';
import { registerJob } from './index.js';
import { runCustomReport } from '../services/reports.service.js';
import {
  generateCsvBuffer,
  generateExcelBuffer,
  generatePdfBuffer,
} from '../services/reportExport.service.js';
import { sendMail } from '../services/mail.service.js';
import { logger } from '../utils/logger.js';

function isoDate(d) {
  return new Date(d).toISOString().slice(0, 10);
}

export async function processScheduledReports({ now = new Date(), forceReportId = null } = {}) {
  const query = forceReportId
    ? { _id: forceReportId }
    : {
        'schedule.enabled': true,
        'schedule.frequency': { $in: ['Daily', 'Weekly'] },
      };

  const reports = await SavedReport.find(query).lean();
  let sentCount = 0;

  for (const r of reports) {
    const recipients = (r.schedule?.recipients || []).filter(Boolean);
    if (!recipients.length) continue;

    if (!forceReportId && r.schedule?.lastRunAt) {
      const hoursSince = (now.getTime() - new Date(r.schedule.lastRunAt).getTime()) / 3_600_000;
      if (r.schedule.frequency === 'Daily' && hoursSince < 20) continue;
      if (r.schedule.frequency === 'Weekly' && hoursSince < 144) continue;
    }

    const owner = await User.findById(r.createdBy).populate('role').lean();
    const syntheticReq = {
      user: {
        id: String(r.createdBy),
        roleName: owner?.role?.name || 'Super Admin',
        branches: (owner?.branches || []).map(String),
      },
      branchId: r.branch ? String(r.branch) : null,
      headers: {},
    };

    try {
      const reportData = await runCustomReport(syntheticReq, {
        baseReport: r.baseReport,
        branchId: r.branch ? String(r.branch) : 'all',
        columns: r.columns,
        filters: r.filters,
        groupBy: r.groupBy,
        datePreset: r.datePreset,
        from: r.customStartDate ? isoDate(r.customStartDate) : undefined,
        to: r.customEndDate ? isoDate(r.customEndDate) : undefined,
        page: 1,
        limit: 200,
        includeAllRows: true,
      });

      const fmt = r.schedule?.format || 'csv';
      let buffer;
      let filename;
      let contentType;
      if (fmt === 'xlsx') {
        buffer = await generateExcelBuffer(reportData);
        filename = `${r.baseReport}-${isoDate(now)}.xlsx`;
        contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      } else if (fmt === 'pdf') {
        buffer = await generatePdfBuffer(reportData);
        filename = `${r.baseReport}-${isoDate(now)}.pdf`;
        contentType = 'application/pdf';
      } else {
        buffer = await generateCsvBuffer(reportData);
        filename = `${r.baseReport}-${isoDate(now)}.csv`;
        contentType = 'text/csv; charset=utf-8';
      }

      await sendMail({
        to: recipients.join(', '),
        subject: `Scheduled Report: ${r.name} (${reportData.window?.from} – ${reportData.window?.to})`,
        text: `Please find attached your scheduled LuxuryStay report "${r.name}" covering ${reportData.window?.from} to ${reportData.window?.to}.`,
        html: `<p>Your scheduled report <strong>${r.name}</strong> (${reportData.window?.from} &ndash; ${reportData.window?.to}) is attached.</p>`,
        attachments: [{ filename, content: buffer, contentType }],
      });

      await SavedReport.updateOne({ _id: r._id }, { $set: { 'schedule.lastRunAt': now } });
      sentCount += 1;
    } catch (err) {
      logger.error('Failed delivering scheduled report', {
        reportId: String(r._id),
        error: err.message,
      });
    }
  }

  return { checkedCount: reports.length, sentCount };
}

export function registerReportJobs() {
  registerJob('reports.scheduled_delivery', '0 7 * * *', async () => {
    await processScheduledReports();
  });
}
