import { useEffect, useState } from 'react';
import { Eye, MailCheck, RotateCcw, Save, Send } from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  Select,
  Skeleton,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { notificationsApi } from '../api/notificationsApi.js';

export function EmailTemplatesTab({ templates = [], branchId, isLoading, onRefresh }) {
  const userEmail = useAuthStore((s) => s.user?.email || '');
  const role = useAuthStore((s) => s.role);
  const [selectedKey, setSelectedKey] = useState('');
  const [subject, setSubject] = useState('');
  const [htmlBody, setHtmlBody] = useState('');
  const [scope, setScope] = useState(role === 'Super Admin' ? 'global' : 'branch');
  const [testEmail, setTestEmail] = useState(userEmail);
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewSubject, setPreviewSubject] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedTpl = templates.find((t) => t.key === selectedKey) || templates[0] || null;

  useEffect(() => {
    if (!selectedKey && templates.length > 0) {
      setSelectedKey(templates[0].key);
    }
  }, [selectedKey, templates]);

  useEffect(() => {
    if (!selectedTpl) return;
    setSubject(selectedTpl.subject || '');
    setHtmlBody(selectedTpl.htmlBody || '');
    setPreviewHtml('');
    setPreviewSubject('');
  }, [selectedTpl]);

  if (isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  const runPreview = async (tplKey, subOverride, bodyOverride) => {
    try {
      const res = await notificationsApi.previewTemplate(tplKey, {
        branchId,
        subject: subOverride,
        htmlBody: bodyOverride,
        sampleData: selectedTpl?.sampleData || {},
      });
      setPreviewHtml(res.html || '');
      setPreviewSubject(res.subject || '');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to render email preview');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!selectedTpl) return;
    setBusy(true);
    try {
      await notificationsApi.upsertTemplate(selectedTpl.key, {
        scope,
        branchId: scope === 'branch' ? branchId : null,
        subject,
        htmlBody,
      });
      toast.success(`Template "${selectedTpl.name}" saved`);
      await onRefresh?.();
      await runPreview(selectedTpl.key, subject, htmlBody);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save template');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!selectedTpl) return;
    setBusy(true);
    try {
      await notificationsApi.resetTemplate(selectedTpl.key, {
        ...(scope === 'branch' && branchId ? { branchId } : {}),
      });
      toast.success('Template reset to built-in baseline');
      await onRefresh?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to reset template');
    } finally {
      setBusy(false);
    }
  };

  const handleTestSend = async () => {
    if (!selectedTpl || !testEmail) {
      toast.error('Enter a recipient email address for the test send');
      return;
    }
    setBusy(true);
    try {
      const res = await notificationsApi.testSendTemplate(selectedTpl.key, {
        toEmail: testEmail,
        branchId,
        subject,
        htmlBody,
        sampleData: selectedTpl.sampleData || {},
      });
      toast.success(`Test email dispatched to ${res.sentTo}`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed sending test email');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12" data-testid="email-templates-tab">
      <Card className="lg:col-span-4">
        <CardHeader title="Email Templates" subtitle="Luxury branded HTML templates" />
        <CardBody className="max-h-[620px] space-y-2 overflow-y-auto p-3">
          {templates.map((tpl) => {
            const active = selectedTpl?.key === tpl.key;
            return (
              <button
                key={tpl.key}
                type="button"
                onClick={() => setSelectedKey(tpl.key)}
                data-testid={`tpl-item-${tpl.key}`}
                className={`w-full rounded-[var(--radius-input)] border p-3 text-left transition ${
                  active ? 'border-gold bg-sand/60' : 'border-line bg-white hover:border-gold/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-ink">{tpl.name}</span>
                  <Badge variant={tpl.sourceScope === 'default' ? 'neutral' : 'gold'}>
                    {tpl.sourceScope}
                  </Badge>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-slate">{tpl.description}</p>
              </button>
            );
          })}
        </CardBody>
      </Card>

      <div className="space-y-6 lg:col-span-8">
        {selectedTpl && (
          <Card>
            <CardHeader
              title={selectedTpl.name}
              subtitle={selectedTpl.description}
              action={
                <div className="flex flex-wrap gap-2">
                  {selectedTpl.sourceScope !== 'default' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={handleReset}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset Default
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => runPreview(selectedTpl.key, subject, htmlBody)}
                    data-testid="tpl-preview-btn"
                  >
                    <Eye className="h-3.5 w-3.5" /> Live Preview
                  </Button>
                </div>
              }
            />
            <CardBody>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <Input
                      label="Email Subject Line"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      data-testid="tpl-subject-input"
                    />
                  </div>
                  <Select
                    label="Override Scope"
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                    disabled={role !== 'Super Admin'}
                    options={[
                      ...(role === 'Super Admin'
                        ? [{ value: 'global', label: 'Global Chain' }]
                        : []),
                      { value: 'branch', label: 'Current Branch Override' },
                    ]}
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-muted">
                    Safe Variables (click to insert into body; XSS-escaped automatically):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(selectedTpl.variables || []).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setHtmlBody((b) => `${b} {{${v}}}`)}
                        className="rounded border border-line bg-ivory px-2 py-0.5 font-mono text-[11px] text-ink hover:border-gold"
                      >
                        {`{{${v}}}`}
                      </button>
                    ))}
                  </div>
                </div>

                <Textarea
                  label="HTML Body Content"
                  rows={6}
                  required
                  value={htmlBody}
                  onChange={(e) => setHtmlBody(e.target.value)}
                  data-testid="tpl-html-input"
                />

                <div className="flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4">
                  <div className="flex flex-1 flex-wrap items-end gap-2">
                    <div className="min-w-[220px] flex-1">
                      <Input
                        label="Test Recipient Email"
                        type="email"
                        value={testEmail}
                        onChange={(e) => setTestEmail(e.target.value)}
                        placeholder="you@luxurystay.example"
                        data-testid="tpl-test-email-input"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={handleTestSend}
                      data-testid="tpl-test-send-btn"
                    >
                      <Send className="h-3.5 w-3.5" /> Test Send
                    </Button>
                  </div>

                  <Button type="submit" loading={busy} data-testid="tpl-save-btn">
                    <Save className="h-3.5 w-3.5" /> Save Template
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>
        )}

        {previewHtml && (
          <Card data-testid="tpl-preview-frame-card">
            <CardHeader
              title={`Rendered Preview — ${previewSubject}`}
              subtitle="Displayed inside LuxuryStay branded layout wrapper"
              action={
                <Badge variant="success">
                  <MailCheck className="h-3 w-3" /> HTML Escaped
                </Badge>
              }
            />
            <CardBody className="p-0">
              <iframe
                title="Email template preview"
                sandbox="allow-same-origin"
                srcDoc={previewHtml}
                className="h-[440px] w-full rounded-b-[var(--radius-card)] border-t border-line bg-ivory"
                data-testid="tpl-preview-iframe"
              />
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}
