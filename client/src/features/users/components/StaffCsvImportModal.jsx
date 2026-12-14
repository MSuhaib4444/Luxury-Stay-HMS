import { useState } from 'react';
import {
  Badge,
  Button,
  Modal,
  Stepper,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { usersApi } from '../api/usersApi.js';

const SAMPLE_CSV = `firstName,lastName,email,phone,role,branches,jobTitle
Sana,Malik,sana.malik@luxurystay.example,+923005550101,Receptionist,KHI,Front Desk Associate
Ahmed,Nasser,ahmed.nasser@luxurystay.example,+971505550102,Housekeeping Staff,DXB,Room Attendant`;

export function StaffCsvImportModal({ open, onClose, onImported }) {
  const [step, setStep] = useState(0);
  const [csvText, setCsvText] = useState('');
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleClose = () => {
    setStep(0);
    setCsvText('');
    setPreview(null);
    onClose?.();
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const runDryRun = async () => {
    if (!csvText.trim()) {
      toast.error('Please paste CSV rows or select a CSV file.');
      return;
    }
    setLoading(true);
    try {
      const data = await usersApi.importCsv({ csvText, dryRun: true });
      setPreview(data);
      setStep(1);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to parse CSV');
    } finally {
      setLoading(false);
    }
  };

  const runImport = async () => {
    setLoading(true);
    try {
      const data = await usersApi.importCsv({ csvText, dryRun: false });
      setPreview(data);
      setStep(2);
      toast.success(`Imported ${data.summary.created} staff account(s)`);
      onImported?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'CSV import failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Bulk Import Staff (CSV)"
      subtitle="Validate rows before provisioning accounts and temporary passwords."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={loading}>
            {step === 2 ? 'Done' : 'Cancel'}
          </Button>
          {step === 0 && (
            <Button onClick={runDryRun} loading={loading}>
              Validate Rows
            </Button>
          )}
          {step === 1 && (
            <>
              <Button variant="secondary" onClick={() => setStep(0)} disabled={loading}>
                Back
              </Button>
              <Button onClick={runImport} loading={loading} disabled={!preview?.summary?.valid}>
                Import {preview?.summary?.valid || 0} Valid Row(s)
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="space-y-5">
        <Stepper
          steps={['Upload or Paste CSV', 'Row Validation Preview', 'Import Summary']}
          currentStep={step}
        />

        {step === 0 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-ink">
                <span className="mr-2">Upload CSV file:</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileUpload}
                  className="text-xs text-slate"
                />
              </label>
              <Button variant="ghost" size="sm" onClick={() => setCsvText(SAMPLE_CSV)}>
                Load Sample Format
              </Button>
            </div>
            <Textarea
              label="CSV Content"
              rows={7}
              placeholder={SAMPLE_CSV}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
            <p className="text-xs text-muted">
              Columns: <code>firstName,lastName,email,phone,role,branches,jobTitle</code>. Separate
              multiple branch codes with <code>;</code>.
            </p>
          </div>
        )}

        {step >= 1 && preview && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-3 text-xs">
              <Badge variant="neutral">Total: {preview.summary.total}</Badge>
              <Badge variant="success">
                {step === 2
                  ? `Created: ${preview.summary.created}`
                  : `Valid: ${preview.summary.valid}`}
              </Badge>
              <Badge variant={preview.summary.failed > 0 ? 'danger' : 'neutral'}>
                Failed: {preview.summary.failed}
              </Badge>
            </div>

            <div className="max-h-64 overflow-auto rounded-[var(--radius-control)] border border-line bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-line bg-sand/70 text-muted">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Result</th>
                    <th className="px-3 py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {preview.results.map((r) => (
                    <tr key={`${r.rowNumber}-${r.email}`}>
                      <td className="tabular-nums px-3 py-2">{r.rowNumber}</td>
                      <td className="px-3 py-2 text-ink">{r.email}</td>
                      <td className="px-3 py-2">
                        <Badge variant={r.status === 'error' ? 'danger' : 'success'}>
                          {r.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-danger">
                        {r.errors?.length ? r.errors.join('; ') : 'Ready'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
