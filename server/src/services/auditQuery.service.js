import { AuditLog } from '../models/index.js';
import { audit } from '../utils/audit.js';
import { ForbiddenError } from '../utils/errors.js';
import { buildListQuery } from '../utils/query.js';
import { redactSecrets } from '../utils/redact.js';

function escapeRegex(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAuditFilter(req, query = {}) {
  const filter = {};

  if (req.user.roleName === 'Super Admin') {
    if (query.branchId && query.branchId !== 'all') {
      filter.branch = query.branchId;
    } else if (req.branchFilter) {
      filter.branch = req.branchFilter;
    }
  } else {
    const allowed = (req.user.branches || []).map(String);
    if (query.branchId && query.branchId !== 'all') {
      if (!allowed.includes(String(query.branchId))) {
        throw new ForbiddenError('Access denied to audit logs outside your assigned branch');
      }
      filter.branch = query.branchId;
    } else {
      filter.branch = { $in: allowed };
    }
  }

  if (query.actorId) filter.actor = query.actorId;
  if (query.entityType) filter.entityType = query.entityType;
  if (query.entityId) filter.entityId = query.entityId;
  if (query.action) {
    filter.action = new RegExp(escapeRegex(query.action), 'i');
  }

  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) filter.createdAt.$gte = new Date(query.from);
    if (query.to) {
      const toDate = new Date(query.to);
      if (String(query.to).length <= 10) {
        toDate.setUTCHours(23, 59, 59, 999);
      }
      filter.createdAt.$lte = toDate;
    }
  }

  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [
      { action: rx },
      { entityType: rx },
      { entityId: rx },
      { actorRole: rx },
      { requestId: rx },
      { ip: rx },
    ];
  }

  return filter;
}

function csvCell(val) {
  const raw = val === null || val === undefined ? '' : String(val);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function listAuditLogs(req, query = {}) {
  const { page, limit, skip } = buildListQuery(query, {
    defaultSort: '-createdAt',
    allowedSorts: ['createdAt', 'action', 'entityType'],
  });
  const filter = buildAuditFilter(req, query);

  const [items, total, distinctActions, distinctEntityTypes] = await Promise.all([
    AuditLog.find(filter)
      .populate('actor', 'firstName lastName email')
      .populate('branch', 'name code')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
    AuditLog.distinct('action', filter),
    AuditLog.distinct('entityType', filter),
  ]);

  const safeItems = items.map((entry) => ({
    ...entry,
    before: entry.before ? redactSecrets(entry.before) : null,
    after: entry.after ? redactSecrets(entry.after) : null,
  }));

  return {
    items: safeItems,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    facets: {
      actions: distinctActions.sort(),
      entityTypes: distinctEntityTypes.sort(),
    },
  };
}

export async function exportAuditLogs(req, query = {}) {
  const format = query.format === 'csv' ? 'csv' : 'json';
  const filter = buildAuditFilter(req, query);

  const items = await AuditLog.find(filter)
    .populate('actor', 'firstName lastName email')
    .populate('branch', 'name code')
    .sort({ createdAt: -1 })
    .limit(5000)
    .lean();

  const safeItems = items.map((entry) => ({
    ...entry,
    before: entry.before ? redactSecrets(entry.before) : null,
    after: entry.after ? redactSecrets(entry.after) : null,
  }));

  await audit(req, 'audit.export', 'AuditLog', null, { format, count: safeItems.length }, '');

  if (format === 'json') {
    return {
      format: 'json',
      contentType: 'application/json; charset=utf-8',
      filename: `audit-logs-${new Date().toISOString().slice(0, 10)}.json`,
      body: JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          count: safeItems.length,
          items: safeItems,
        },
        null,
        2
      ),
    };
  }

  const headers = [
    'Timestamp',
    'Action',
    'EntityType',
    'EntityId',
    'ActorName',
    'ActorEmail',
    'ActorRole',
    'Branch',
    'IP',
    'UserAgent',
    'RequestId',
    'Before',
    'After',
  ];

  const rows = [headers.map(csvCell).join(',')];
  for (const row of safeItems) {
    const actorName = row.actor ? `${row.actor.firstName} ${row.actor.lastName}`.trim() : 'System';
    rows.push(
      [
        row.createdAt ? new Date(row.createdAt).toISOString() : '',
        row.action,
        row.entityType,
        row.entityId,
        actorName,
        row.actor?.email || '',
        row.actorRole || '',
        row.branch?.code || row.branch?.name || 'Global',
        row.ip || '',
        row.userAgent || '',
        row.requestId || '',
        row.before ? JSON.stringify(row.before) : '',
        row.after ? JSON.stringify(row.after) : '',
      ]
        .map(csvCell)
        .join(',')
    );
  }

  return {
    format: 'csv',
    contentType: 'text/csv; charset=utf-8',
    filename: `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
    body: rows.join('\n'),
  };
}
