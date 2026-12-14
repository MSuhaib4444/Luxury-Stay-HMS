import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileCheck2, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  ErrorState,
  Input,
  Skeleton,
  Switch,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { Reveal } from '../../../shared/motion/index.js';
import { portalApi, triggerBlobDownload } from '../api/portalApi.js';

const REQUEST_STATUS_VARIANT = {
  Pending: 'warning',
  InProgress: 'info',
  Completed: 'success',
  Rejected: 'danger',
};

export function PortalPrivacyPage() {
  const queryClient = useQueryClient();
  const [consents, setConsents] = useState({
    MarketingEmail: false,
    SmsAlerts: false,
    LoyaltyProfiling: true,
    DataProcessing: true,
  });
  const [savingConsents, setSavingConsents] = useState(false);
  const [exportingFmt, setExportingFmt] = useState('');
  const [submittingDsr, setSubmittingDsr] = useState(false);
  const [erasureModalOpen, setErasureModalOpen] = useState(false);
  const [erasureNotes, setErasureNotes] = useState('');
  const [rectifyForm, setRectifyForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    nationality: '',
    notes: '',
  });

  const privacyQuery = useQuery({
    queryKey: ['portal-privacy-overview'],
    queryFn: () => portalApi.getPrivacyOverview(),
  });

  useEffect(() => {
    const c = privacyQuery.data?.currentConsents;
    if (!c) return;
    setConsents({
      MarketingEmail: Boolean(c.MarketingEmail),
      SmsAlerts: Boolean(c.SmsAlerts),
      LoyaltyProfiling: c.LoyaltyProfiling !== false,
      DataProcessing: c.DataProcessing !== false,
    });
  }, [privacyQuery.data]);

  const handleSaveConsents = async () => {
    setSavingConsents(true);
    try {
      await portalApi.updatePrivacyConsents(consents);
      queryClient.invalidateQueries({ queryKey: ['portal-privacy-overview'] });
      queryClient.invalidateQueries({ queryKey: ['portal-profile'] });
      toast.success('Consent preferences recorded in your ledger.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to update consent preferences');
    } finally {
      setSavingConsents(false);
    }
  };

  const handleDownloadExport = async (format) => {
    setExportingFmt(format);
    try {
      const blob = await portalApi.exportPrivacyData(format);
      const stamp = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(blob, `luxurystay-personal-data-${stamp}.${format}`);
      toast.success(`Personal data bundle (${format.toUpperCase()}) ready.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to prepare personal data export');
    } finally {
      setExportingFmt('');
    }
  };

  const handleSubmitRectification = async (e) => {
    e.preventDefault();
    const correctionFields = {};
    for (const k of ['firstName', 'lastName', 'phone', 'nationality']) {
      if (rectifyForm[k].trim()) {
        correctionFields[k] = rectifyForm[k].trim();
      }
    }
    if (Object.keys(correctionFields).length === 0) {
      toast.error('Enter at least one corrected personal detail before submitting.');
      return;
    }

    setSubmittingDsr(true);
    try {
      await portalApi.submitDataRequest({
        type: 'Rectification',
        correctionFields,
        notes: rectifyForm.notes.trim(),
      });
      setRectifyForm({ firstName: '', lastName: '', phone: '', nationality: '', notes: '' });
      queryClient.invalidateQueries({ queryKey: ['portal-privacy-overview'] });
      toast.success('Correction request submitted with a 30-day response guarantee.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not submit correction request');
    } finally {
      setSubmittingDsr(false);
    }
  };

  const handleSubmitErasure = async () => {
    setSubmittingDsr(true);
    try {
      await portalApi.submitDataRequest({
        type: 'Erasure',
        notes: erasureNotes.trim() || 'Guest-initiated account erasure & anonymisation request',
      });
      setErasureModalOpen(false);
      setErasureNotes('');
      queryClient.invalidateQueries({ queryKey: ['portal-privacy-overview'] });
      toast.success('Account deletion request logged for Privacy Officer review.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not submit account deletion request');
    } finally {
      setSubmittingDsr(false);
    }
  };

  if (privacyQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (privacyQuery.isError) {
    return (
      <ErrorState
        message={privacyQuery.error?.response?.data?.message || 'Unable to load Privacy Centre'}
        onRetry={() => privacyQuery.refetch()}
      />
    );
  }

  const consentHistory = privacyQuery.data?.consentHistory || [];
  const dataRequests = privacyQuery.data?.dataRequests || [];

  return (
    <div className="space-y-8" data-testid="portal-privacy-page">
      <Reveal className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
            Privacy &amp; Data Stewardship
          </span>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Privacy Centre</h1>
          <p className="mt-1 text-sm text-slate">
            Manage communication permissions, download your complete personal archive, or request
            account corrections and anonymisation.
          </p>
        </div>
        <Badge variant="gold">
          <ShieldCheck className="mr-1 h-3.5 w-3.5" strokeWidth={1.5} />
          GDPR Rights Active
        </Badge>
      </Reveal>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Consent Preferences"
            subtitle="Every change appends a time-stamped entry to your consent ledger"
          />
          <CardBody className="space-y-4">
            <div className="flex items-center justify-between gap-4 rounded-[var(--radius-control)] border border-line bg-ivory p-3.5">
              <div>
                <p className="text-sm font-medium text-ink">Email Invitations &amp; Offers</p>
                <p className="text-xs text-muted">Curated seasonal openings and member rates.</p>
              </div>
              <Switch
                checked={consents.MarketingEmail}
                onChange={(v) => setConsents((c) => ({ ...c, MarketingEmail: v }))}
                aria-label="Email marketing consent"
              />
            </div>

            <div className="flex items-center justify-between gap-4 rounded-[var(--radius-control)] border border-line bg-ivory p-3.5">
              <div>
                <p className="text-sm font-medium text-ink">SMS &amp; WhatsApp Stay Updates</p>
                <p className="text-xs text-muted">Mobile check-in alerts and chauffeur notices.</p>
              </div>
              <Switch
                checked={consents.SmsAlerts}
                onChange={(v) => setConsents((c) => ({ ...c, SmsAlerts: v }))}
                aria-label="SMS stay alerts consent"
              />
            </div>

            <div className="flex items-center justify-between gap-4 rounded-[var(--radius-control)] border border-line bg-ivory p-3.5">
              <div>
                <p className="text-sm font-medium text-ink">Loyalty Suite Personalisation</p>
                <p className="text-xs text-muted">
                  Remember pillow, bed, and room temperature choices across branches.
                </p>
              </div>
              <Switch
                checked={consents.LoyaltyProfiling}
                onChange={(v) => setConsents((c) => ({ ...c, LoyaltyProfiling: v }))}
                aria-label="Loyalty profiling consent"
              />
            </div>

            <div className="flex items-center justify-between gap-4 rounded-[var(--radius-control)] border border-line bg-ivory p-3.5">
              <div>
                <p className="text-sm font-medium text-ink">Reservation Data Processing</p>
                <p className="text-xs text-muted">
                  Used to honour active bookings, billing, and guest portal history.
                </p>
              </div>
              <Switch
                checked={consents.DataProcessing}
                onChange={(v) => setConsents((c) => ({ ...c, DataProcessing: v }))}
                aria-label="Reservation data processing consent"
              />
            </div>

            <Button
              loading={savingConsents}
              onClick={handleSaveConsents}
              data-testid="privacy-save-consents-btn"
            >
              Save Consent Preferences
            </Button>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Data Portability & Account Deletion"
            subtitle="Download all personal data held on file or initiate GDPR erasure"
          />
          <CardBody className="space-y-5">
            <div className="rounded-[var(--radius-control)] border border-line bg-ivory p-4">
              <p className="text-sm font-medium text-ink">Export My Personal Archive</p>
              <p className="mt-1 text-xs leading-relaxed text-slate">
                Includes your guest profile, stays, folio invoices, loyalty ledger, feedback, and
                consent records. Identity numbers remain securely masked.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Download className="h-4 w-4" strokeWidth={1.5} />}
                  loading={exportingFmt === 'json'}
                  onClick={() => handleDownloadExport('json')}
                  data-testid="privacy-export-json-btn"
                >
                  Download JSON Bundle
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<FileCheck2 className="h-4 w-4" strokeWidth={1.5} />}
                  loading={exportingFmt === 'pdf'}
                  onClick={() => handleDownloadExport('pdf')}
                  data-testid="privacy-export-pdf-btn"
                >
                  Download PDF Summary
                </Button>
              </div>
            </div>

            <div className="rounded-[var(--radius-control)] border border-danger/30 bg-danger/5 p-4">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
                <div className="space-y-2">
                  <p className="text-sm font-medium text-ink">Request Account Deletion</p>
                  <p className="text-xs leading-relaxed text-slate">
                    Anonymises your name, contact details, ID documents, and sign-in account across
                    all LuxuryStay systems. Statutorily required tax invoices are preserved without
                    personally identifiable details.
                  </p>
                  <Button
                    size="sm"
                    variant="danger"
                    leftIcon={<Trash2 className="h-4 w-4" strokeWidth={1.5} />}
                    onClick={() => setErasureModalOpen(true)}
                    data-testid="privacy-open-erasure-btn"
                  >
                    Request Account Deletion
                  </Button>
                </div>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Request Data Correction"
            subtitle="Ask our Privacy Team to rectify inaccurate legal identity fields"
          />
          <CardBody>
            <form onSubmit={handleSubmitRectification} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Corrected First Name"
                  value={rectifyForm.firstName}
                  onChange={(e) => setRectifyForm((f) => ({ ...f, firstName: e.target.value }))}
                  placeholder="Optional"
                />
                <Input
                  label="Corrected Last Name"
                  value={rectifyForm.lastName}
                  onChange={(e) => setRectifyForm((f) => ({ ...f, lastName: e.target.value }))}
                  placeholder="Optional"
                />
                <Input
                  label="Corrected Phone"
                  value={rectifyForm.phone}
                  onChange={(e) => setRectifyForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="Optional"
                />
                <Input
                  label="Corrected Nationality"
                  value={rectifyForm.nationality}
                  onChange={(e) => setRectifyForm((f) => ({ ...f, nationality: e.target.value }))}
                  placeholder="Optional"
                />
              </div>
              <Textarea
                label="Details or Supporting Note"
                rows={2}
                value={rectifyForm.notes}
                onChange={(e) => setRectifyForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Reason for rectification..."
              />
              <Button
                type="submit"
                size="sm"
                loading={submittingDsr}
                data-testid="privacy-submit-rectify-btn"
              >
                Submit Correction Request
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="My Privacy Requests"
            subtitle="Tracked with a 30-calendar-day SLA deadline"
          />
          <CardBody className="space-y-2.5">
            {dataRequests.length === 0 ? (
              <p className="text-sm text-muted">
                No correction or deletion requests submitted yet.
              </p>
            ) : (
              dataRequests.map((reqRow) => (
                <div
                  key={reqRow._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-ivory px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink">
                      {reqRow.requestNumber || 'DSR'} · {reqRow.type}
                    </p>
                    <p className="text-muted">
                      Requested {new Date(reqRow.requestedAt).toLocaleDateString()} · SLA Due{' '}
                      {reqRow.slaDueAt ? new Date(reqRow.slaDueAt).toLocaleDateString() : '—'}
                    </p>
                    {reqRow.auditSummary && (
                      <p className="mt-1 text-slate">{reqRow.auditSummary}</p>
                    )}
                    {reqRow.rejectionReason && (
                      <p className="mt-1 text-danger">Note: {reqRow.rejectionReason}</p>
                    )}
                  </div>
                  <Badge variant={REQUEST_STATUS_VARIANT[reqRow.status] || 'neutral'}>
                    {reqRow.status}
                  </Badge>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Consent History Ledger"
          subtitle="Immutable audit trail of granted and withdrawn permissions"
        />
        <CardBody>
          {consentHistory.length === 0 ? (
            <p className="text-sm text-muted">No consent events recorded yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {consentHistory.slice(0, 15).map((item) => (
                <div
                  key={item._id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant={item.granted ? 'success' : 'neutral'}>
                      {item.granted ? 'Granted' : 'Withdrawn'}
                    </Badge>
                    <span className="font-medium text-ink">{item.purpose}</span>
                    <span className="text-muted">via {item.source}</span>
                  </div>
                  <span className="text-muted">
                    {new Date(item.recordedAt || item.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <ConfirmDialog
        open={erasureModalOpen}
        onClose={() => setErasureModalOpen(false)}
        onConfirm={handleSubmitErasure}
        title="Confirm Account Erasure Request"
        description={
          <div className="space-y-3 text-xs text-slate">
            <p>
              Once processed by our Privacy Officer, your personal profile, ID documents, and portal
              login will be permanently anonymised. Financial invoices required by tax law remain
              archived with identifying details scrubbed.
            </p>
            <Textarea
              label="Optional Note"
              rows={2}
              value={erasureNotes}
              onChange={(e) => setErasureNotes(e.target.value)}
              placeholder="Optional explanation for our privacy team"
            />
          </div>
        }
        confirmLabel="Submit Deletion Request"
        danger
        loading={submittingDsr}
      />
    </div>
  );
}
