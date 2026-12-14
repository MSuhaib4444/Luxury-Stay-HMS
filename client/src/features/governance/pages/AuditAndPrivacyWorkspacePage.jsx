import { useMemo, useState } from 'react';
import { PageHeader, Tabs } from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { AuditLogsTab } from '../components/AuditLogsTab.jsx';
import { PrivacyRequestsTab } from '../components/PrivacyRequestsTab.jsx';
import { BackupsAndRetentionTab } from '../components/BackupsAndRetentionTab.jsx';
import { SystemHealthTab } from '../components/SystemHealthTab.jsx';

export default function AuditAndPrivacyWorkspacePage() {
  const { can } = usePermission();
  const canManagePrivacy = can('privacy.manage');
  const [activeTab, setActiveTab] = useState('audit');

  const tabs = useMemo(() => {
    const list = [
      {
        id: 'audit',
        label: 'Audit Trail',
        content: <AuditLogsTab />,
      },
    ];

    if (canManagePrivacy) {
      list.push(
        {
          id: 'privacy',
          label: 'Privacy Requests (GDPR)',
          content: <PrivacyRequestsTab />,
        },
        {
          id: 'backups',
          label: 'Backups & Retention',
          content: <BackupsAndRetentionTab />,
        }
      );
    }

    list.push({
      id: 'health',
      label: 'System Health & Logs',
      content: <SystemHealthTab />,
    });

    return list;
  }, [canManagePrivacy]);

  return (
    <div className="space-y-6" data-testid="governance-workspace-page">
      <PageHeader
        eyebrow="Administration & Compliance"
        title="Audit, Privacy & System Health"
        subtitle="Inspect immutable audit trails, fulfill guest GDPR data requests, run encrypted backups, and monitor live diagnostics."
      />
      <Tabs tabs={tabs} activeId={activeTab} onChange={setActiveTab} />
    </div>
  );
}
