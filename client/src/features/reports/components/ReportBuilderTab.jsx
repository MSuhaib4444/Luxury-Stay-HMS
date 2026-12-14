import { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  CalendarClock,
  Download,
  FileSpreadsheet,
  FileText,
  Mail,
  Pencil,
  Play,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  EmptyState,
  Grid,
  Input,
  Modal,
  Select,
  Skeleton,
  Switch,
  toast,
} from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { reportsApi } from '../api/reportsApi.js';

export function ReportBuilderTab({
  catalog = [],
  savedReports = [],
  branchId,
  currency = 'USD',
  isLoading,
  onSavedChanged,
}) {
  const [baseReport, setBaseReport] = useState('occupancy_adr_revpar');
  const [datePreset, setDatePreset] = useState('last_30d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [groupBy, setGroupBy] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [selectedColumns, setSelectedColumns] = useState([]);
  const [page, setPage] = useState(1);

  const [runResult, setRunResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [exportingFmt, setExportingFmt] = useState('');

  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [editingReport, setEditingReport] = useState(null);
  const [saveName, setSaveName] = useState('');
  const [saveDesc, setSaveDesc] = useState('');
  const [schedEnabled, setSchedEnabled] = useState(false);
  const [schedFreq, setSchedFreq] = useState('Weekly');
  const [schedFmt, setSchedFmt] = useState('csv');
  const [schedRecipients, setSchedRecipients] = useState('');
  const [saving, setSaving] = useState(false);

  const activeMeta = useMemo(
    () => catalog.find((c) => c.key === baseReport) || catalog[0] || null,
    [catalog, baseReport]
  );

  useEffect(() => {
    if (!activeMeta) return;
    const defaultCols = activeMeta.columns.map((c) => c.key);
    const defaultGroup = activeMeta.groupByOptions?.[0] || '';
    setSelectedColumns(defaultCols);
    setGroupBy(defaultGroup);
    setStatusFilter('');
    setSourceFilter('');
    setCategoryFilter('');
    setPage(1);

    let cancelled = false;
    setRunning(true);
    reportsApi
      .runReport({
        baseReport: activeMeta.key,
        branchId: branchId || 'all',
        datePreset: 'last_30d',
        groupBy: defaultGroup || undefined,
        columns: defaultCols,
        filters: {},
        page: 1,
        limit: 25,
      })
      .then((res) => {
        if (!cancelled) {
          setRunResult(res);
          setPage(res.page || 1);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setRunning(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeMeta, branchId]);

  const buildPayload = (pageOverride = page) => {
    const filters = {};
    if (statusFilter) filters.status = statusFilter;
    if (sourceFilter) filters.source = sourceFilter;
    if (categoryFilter) filters.category = categoryFilter;
    return {
      baseReport,
      branchId: branchId || 'all',
      datePreset: from && to ? 'custom' : datePreset,
      ...(from && to ? { from, to } : {}),
      groupBy: groupBy || undefined,
      columns: selectedColumns,
      filters,
      page: pageOverride,
      limit: 25,
    };
  };

  const executeRun = async (pageOverride = 1) => {
    setRunning(true);
    try {
      const res = await reportsApi.runReport(buildPayload(pageOverride));
      setRunResult(res);
      setPage(res.page || 1);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to generate report');
    } finally {
      setRunning(false);
    }
  };

  const handleExport = async (fmt) => {
    setExportingFmt(fmt);
    try {
      const { filename } = await reportsApi.exportReportFile({
        ...buildPayload(1),
        format: fmt,
      });
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(err?.response?.data?.message || `Failed exporting ${fmt.toUpperCase()}`);
    } finally {
      setExportingFmt('');
    }
  };

  const toggleColumn = (colKey) => {
    setSelectedColumns((prev) => {
      if (prev.includes(colKey)) {
        return prev.length > 1 ? prev.filter((k) => k !== colKey) : prev;
      }
      return [...prev, colKey];
    });
  };

  const openSaveNew = () => {
    setEditingReport(null);
    setSaveName(
      `${activeMeta?.label || 'Custom Report'} (${new Date().toISOString().slice(5, 10)})`
    );
    setSaveDesc(activeMeta?.description || '');
    setSchedEnabled(false);
    setSchedFreq('Weekly');
    setSchedFmt('csv');
    setSchedRecipients('');
    setSaveModalOpen(true);
  };

  const openEditSaved = (rep) => {
    setEditingReport(rep);
    setSaveName(rep.name);
    setSaveDesc(rep.description || '');
    setSchedEnabled(Boolean(rep.schedule?.enabled));
    setSchedFreq(rep.schedule?.frequency || 'Weekly');
    setSchedFmt(rep.schedule?.format || 'csv');
    setSchedRecipients((rep.schedule?.recipients || []).join(', '));
    setSaveModalOpen(true);
  };

  const handleSaveReport = async (e) => {
    e.preventDefault();
    setSaving(true);
    const recipientsList = schedRecipients
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (editingReport) {
        await reportsApi.updateSaved(editingReport._id, {
          name: saveName,
          description: saveDesc,
          schedule: {
            enabled: schedEnabled,
            frequency: schedEnabled ? schedFreq : 'None',
            format: schedFmt,
            recipients: recipientsList,
          },
        });
        toast.success('Saved report updated');
      } else {
        await reportsApi.createSaved({
          name: saveName,
          description: saveDesc,
          branchId: branchId || null,
          baseReport,
          columns: selectedColumns,
          filters: buildPayload().filters,
          groupBy,
          datePreset: from && to ? 'custom' : datePreset,
          customStartDate: from || null,
          customEndDate: to || null,
          schedule: {
            enabled: schedEnabled,
            frequency: schedEnabled ? schedFreq : 'None',
            format: schedFmt,
            recipients: recipientsList,
          },
        });
        toast.success('Report configuration saved');
      }
      setSaveModalOpen(false);
      await onSavedChanged?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save report');
    } finally {
      setSaving(false);
    }
  };

  const handleRunSaved = async (rep) => {
    setBaseReport(rep.baseReport);
    setSelectedColumns(rep.columns?.length ? rep.columns : []);
    setGroupBy(rep.groupBy || '');
    setDatePreset(rep.datePreset || 'last_30d');
    setRunning(true);
    try {
      const res = await reportsApi.runSaved(rep._id, {
        branchId: branchId || undefined,
      });
      setRunResult(res);
      toast.success(`Loaded "${rep.name}"`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed running saved report');
    } finally {
      setRunning(false);
    }
  };

  const handleDeleteSaved = async (id) => {
    try {
      await reportsApi.deleteSaved(id);
      toast.success('Saved report removed');
      await onSavedChanged?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to delete saved report');
    }
  };

  const handleSendScheduledNow = async (id) => {
    try {
      const res = await reportsApi.sendSavedNow(id);
      toast.success(res.sentCount > 0 ? 'Scheduled report emailed' : 'Add recipient emails first');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Email delivery failed');
    }
  };

  const tableColumns = (runResult?.columns || []).map((col) => ({
    key: col.key,
    label: col.label,
    numeric: ['number', 'currency', 'percent'].includes(col.type),
    render: (row) => {
      const v = row[col.key];
      if (v === null || v === undefined || v === '') return '—';
      if (col.type === 'currency') return formatMoney(v, runResult?.branch?.currency || currency);
      if (col.type === 'percent') return `${Number(v).toFixed(1)}%`;
      return String(v);
    },
  }));

  if (isLoading && !catalog.length) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-6" data-testid="report-builder-tab">
      <Card>
        <CardHeader
          title="Custom Report Builder"
          subtitle="Select dataset, columns, grouping & timeframe, then run live or stream exports."
          action={
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={openSaveNew}
                data-testid="builder-save-btn"
              >
                <BookmarkPlus className="h-4 w-4" strokeWidth={1.5} /> Save Template
              </Button>
              <Button
                type="button"
                size="sm"
                loading={running}
                onClick={() => executeRun(1)}
                data-testid="builder-run-btn"
              >
                <Play className="h-4 w-4" strokeWidth={1.5} /> Run Report
              </Button>
            </div>
          }
        />
        <CardBody className="space-y-4">
          <Grid cols={4}>
            <Select
              label="Base Report"
              value={baseReport}
              onChange={(e) => setBaseReport(e.target.value)}
              data-testid="builder-base-select"
              options={catalog.map((c) => ({ value: c.key, label: c.label }))}
            />
            <Select
              label="Date Window"
              value={datePreset}
              onChange={(e) => {
                setDatePreset(e.target.value);
                if (e.target.value !== 'custom') {
                  setFrom('');
                  setTo('');
                }
              }}
              data-testid="builder-preset-select"
              options={[
                { value: 'last_7d', label: 'Last 7 Days' },
                { value: 'last_14d', label: 'Last 14 Days' },
                { value: 'last_30d', label: 'Last 30 Days' },
                { value: 'last_90d', label: 'Last 90 Days' },
                { value: 'mtd', label: 'Month to Date' },
                { value: 'custom', label: 'Custom Dates' },
              ]}
            />
            <Select
              label="Grouping"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value)}
              data-testid="builder-groupby-select"
              options={(activeMeta?.groupByOptions || ['']).map((g) => ({
                value: g,
                label: g ? `Group by ${g}` : 'No Grouping (Detailed)',
              }))}
            />
            {activeMeta?.filtersSupported?.includes('status') ? (
              <Select
                label="Status Filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: '', label: 'All Statuses' },
                  { value: 'Confirmed', label: 'Confirmed' },
                  { value: 'Checked-in', label: 'Checked-in' },
                  { value: 'Checked-out', label: 'Checked-out' },
                  { value: 'Cancelled', label: 'Cancelled' },
                  { value: 'No-show', label: 'No-show' },
                ]}
              />
            ) : activeMeta?.filtersSupported?.includes('category') ? (
              <Select
                label="Category Filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                options={[
                  { value: '', label: 'All Categories' },
                  { value: 'Room', label: 'Room' },
                  { value: 'RoomService', label: 'Room Service' },
                  { value: 'FoodBeverage', label: 'Food & Beverage' },
                  { value: 'Spa', label: 'Spa' },
                  { value: 'Laundry', label: 'Laundry' },
                ]}
              />
            ) : (
              <Select
                label="Channel Filter"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                disabled={!activeMeta?.filtersSupported?.includes('source')}
                options={[
                  { value: '', label: 'All Channels' },
                  { value: 'Web', label: 'Web Direct' },
                  { value: 'FrontDesk', label: 'Front Desk' },
                  { value: 'WalkIn', label: 'Walk-in' },
                  { value: 'Corporate', label: 'Corporate' },
                ]}
              />
            )}
          </Grid>

          {datePreset === 'custom' && (
            <Grid cols={2}>
              <Input
                label="From Date"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
              <Input
                label="To Date"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </Grid>
          )}

          {activeMeta && (
            <div className="space-y-1.5 border-t border-line pt-3">
              <div className="flex items-center gap-2 text-xs font-medium text-muted">
                <SlidersHorizontal className="h-3.5 w-3.5 text-gold" />
                <span>Included Columns</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeMeta.columns.map((c) => {
                  const selected = selectedColumns.includes(c.key);
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => toggleColumn(c.key)}
                      data-testid={`builder-col-${c.key}`}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        selected
                          ? 'border-gold bg-gold/15 text-ink'
                          : 'border-line bg-ivory text-muted hover:border-gold/60'
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={runResult?.title || activeMeta?.label || 'Report Results'}
          subtitle={
            runResult
              ? `${runResult.branch?.name || 'Property'} · ${runResult.window?.from} to ${runResult.window?.to} · ${runResult.total} row(s)`
              : 'Click Run Report to preview output'
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={exportingFmt === 'csv'}
                disabled={Boolean(exportingFmt)}
                onClick={() => handleExport('csv')}
                data-testid="export-csv-btn"
              >
                <Download className="h-3.5 w-3.5" />{' '}
                {exportingFmt === 'csv' ? 'Streaming CSV...' : 'Export CSV'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={exportingFmt === 'xlsx'}
                disabled={Boolean(exportingFmt)}
                onClick={() => handleExport('xlsx')}
                data-testid="export-xlsx-btn"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-success" />{' '}
                {exportingFmt === 'xlsx' ? 'Writing Excel...' : 'Export Excel'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={exportingFmt === 'pdf'}
                disabled={Boolean(exportingFmt)}
                onClick={() => handleExport('pdf')}
                data-testid="export-pdf-btn"
              >
                <FileText className="h-3.5 w-3.5 text-danger" />{' '}
                {exportingFmt === 'pdf' ? 'Rendering PDF...' : 'Export PDF'}
              </Button>
            </div>
          }
        />
        <CardBody>
          <DataTable
            columns={tableColumns}
            data={runResult?.items || []}
            loading={running}
            page={runResult?.page || 1}
            totalPages={runResult?.totalPages || 1}
            total={runResult?.total || 0}
            onPageChange={(nextP) => executeRun(nextP)}
            emptyTitle="No rows match this configuration"
            emptyDescription="Widen your date window or adjust report filters and click Run Report."
          />
        </CardBody>
      </Card>

      <Card data-testid="saved-reports-card">
        <CardHeader
          title="Saved & Scheduled Reports"
          subtitle="Reusable custom presets with optional Daily or Weekly email delivery."
        />
        <CardBody>
          {savedReports.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No saved reports yet"
              description="Configure columns and filters above, then click Save Template for quick reuse or email scheduling."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {savedReports.map((rep) => (
                <div
                  key={rep._id}
                  data-testid={`saved-report-${rep._id}`}
                  className="flex flex-col justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-serif text-lg font-medium text-ink">{rep.name}</span>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="neutral">{rep.baseReport}</Badge>
                        {rep.schedule?.enabled && (
                          <Badge variant="gold">
                            {rep.schedule.frequency} · {rep.schedule.format?.toUpperCase()}
                          </Badge>
                        )}
                      </div>
                    </div>
                    {rep.description && (
                      <p className="mt-1 text-xs text-slate">{rep.description}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => handleRunSaved(rep)}
                        data-testid={`saved-run-${rep._id}`}
                      >
                        <Play className="h-3.5 w-3.5" /> Run
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => openEditSaved(rep)}
                        data-testid={`saved-edit-${rep._id}`}
                      >
                        <Pencil className="h-3.5 w-3.5" /> Rename / Schedule
                      </Button>
                      {rep.schedule?.recipients?.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleSendScheduledNow(rep._id)}
                        >
                          <Mail className="h-3.5 w-3.5 text-gold" /> Send Now
                        </Button>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${rep.name}`}
                      onClick={() => handleDeleteSaved(rep._id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-muted hover:text-danger" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        title={editingReport ? 'Update Saved Report & Schedule' : 'Save Report Template'}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setSaveModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              loading={saving}
              onClick={handleSaveReport}
              data-testid="modal-save-report-submit"
            >
              {editingReport ? 'Save Changes' : 'Save Template'}
            </Button>
          </div>
        }
      >
        <form onSubmit={handleSaveReport} className="space-y-4">
          <Input
            label="Report Title"
            required
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            data-testid="modal-save-report-name"
          />
          <Input
            label="Description"
            value={saveDesc}
            onChange={(e) => setSaveDesc(e.target.value)}
            placeholder="Optional summary notes for leadership"
          />
          <div className="space-y-3 rounded-[var(--radius-input)] border border-line bg-ivory p-3.5">
            <Switch
              label="Enable Scheduled Email Delivery"
              checked={schedEnabled}
              onChange={setSchedEnabled}
            />
            {schedEnabled && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Cadence"
                  value={schedFreq}
                  onChange={(e) => setSchedFreq(e.target.value)}
                  options={[
                    { value: 'Daily', label: 'Daily (07:00)' },
                    { value: 'Weekly', label: 'Weekly (Monday)' },
                  ]}
                />
                <Select
                  label="Attachment Format"
                  value={schedFmt}
                  onChange={(e) => setSchedFmt(e.target.value)}
                  options={[
                    { value: 'csv', label: 'CSV' },
                    { value: 'xlsx', label: 'Excel (.xlsx)' },
                    { value: 'pdf', label: 'PDF Summary' },
                  ]}
                />
                <div className="sm:col-span-2">
                  <Input
                    label="Recipient Emails (comma-separated)"
                    value={schedRecipients}
                    onChange={(e) => setSchedRecipients(e.target.value)}
                    placeholder="gm@luxurystay.example, finance@luxurystay.example"
                  />
                </div>
              </div>
            )}
          </div>
        </form>
      </Modal>
    </div>
  );
}
