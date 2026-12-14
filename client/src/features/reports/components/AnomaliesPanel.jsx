import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader } from '../../../shared/components/index.js';

export function AnomaliesPanel({ anomalies = [] }) {
  return (
    <Card data-testid="anomalies-panel">
      <CardHeader
        title="Statistical Anomaly Watch"
        subtitle="Z-score monitoring (|z| >= 2.0) for cancellation spikes and revenue drops"
        action={
          anomalies.length > 0 ? (
            <Badge variant="danger">{anomalies.length} Alert(s)</Badge>
          ) : (
            <Badge variant="success">Normal Variance</Badge>
          )
        }
      />
      <CardBody>
        {anomalies.length === 0 ? (
          <div className="flex items-center gap-3 rounded-[var(--radius-input)] border border-line bg-ivory px-4 py-3 text-sm text-slate">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-success" strokeWidth={1.5} />
            <span>
              Cancellations and daily revenues are tracking within normal historical variance for
              this window.
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {anomalies.map((a) => (
              <div
                key={a.id}
                data-testid={`anomaly-item-${a.id}`}
                className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-input)] border border-danger/30 bg-danger/5 px-4 py-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                    strokeWidth={1.75}
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">
                        {a.metric === 'cancellations' ? 'Cancellation Spike' : 'Revenue Dip'}{' '}
                        &middot; {a.date}
                      </span>
                      <Badge variant={a.severity === 'Critical' ? 'danger' : 'warning'}>
                        {a.severity}
                      </Badge>
                      <Badge variant="neutral" className="tabular-nums">
                        z = {a.zScore > 0 ? `+${a.zScore}` : a.zScore}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate">{a.explanation}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
