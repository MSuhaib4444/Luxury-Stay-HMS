import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Send } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  StatusPill,
  toast,
} from '../../../shared/components/index.js';
import { Reveal } from '../../../shared/motion/index.js';
import { formatDate } from '../../../shared/utils/format.js';
import { maintenanceApi } from '../../maintenance/api/maintenanceApi.js';
import { ReportIssueForm } from '../../maintenance/components/ReportIssueForm.jsx';
import { portalApi } from '../api/portalApi.js';

export function PortalIssuesPage() {
  const queryClient = useQueryClient();
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [commentByTicket, setCommentByTicket] = useState({});
  const [sendingTicketId, setSendingTicketId] = useState('');

  const staysQuery = useQuery({
    queryKey: ['portal-stays', 'all'],
    queryFn: () => portalApi.listStays({ filter: 'all', limit: 30 }),
  });

  const ticketsQuery = useQuery({
    queryKey: ['portal-maintenance-tickets'],
    queryFn: () => maintenanceApi.listTickets({ limit: 50 }),
  });

  const stays = useMemo(() => staysQuery.data?.items || [], [staysQuery.data]);
  useEffect(() => {
    if (!selectedBookingId && stays.length > 0) {
      const preferred =
        stays.find((b) => b.status === 'Checked-in') ||
        stays.find((b) => b.status === 'Confirmed') ||
        stays[0];
      setSelectedBookingId(preferred._id);
    }
  }, [stays, selectedBookingId]);

  const activeStay = stays.find((b) => b._id === selectedBookingId) || stays[0] || null;
  const assignedRooms = (activeStay?.lines || []).flatMap((l) => l.assignedRooms || []);
  const tickets = ticketsQuery.data?.items || [];

  const handleComment = async (ticketId) => {
    const body = (commentByTicket[ticketId] || '').trim();
    if (!body) return;
    setSendingTicketId(ticketId);
    try {
      await maintenanceApi.addComment(ticketId, body);
      setCommentByTicket((prev) => ({ ...prev, [ticketId]: '' }));
      toast.success('Update sent to engineering team');
      ticketsQuery.refetch();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to post comment');
    } finally {
      setSendingTicketId('');
    }
  };

  if (staysQuery.isLoading || ticketsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (staysQuery.isError || ticketsQuery.isError) {
    return (
      <ErrorState
        title="Unable to load issue tracker"
        description="Retry loading your reported suite requests."
        onRetry={() => {
          staysQuery.refetch();
          ticketsQuery.refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-6" data-testid="portal-issues-page">
      <Reveal className="flex flex-col justify-between gap-4 border-b border-line pb-5 sm:flex-row sm:items-end">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
            Suite Engineering & Assistance
          </span>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Report & Track Issues</h1>
          <p className="mt-1 text-sm text-slate">
            Notify our engineering concierge of anything requiring attention in your suite or common
            areas.
          </p>
        </div>

        {stays.length > 0 && (
          <Select
            label="Related Stay"
            value={activeStay?._id || ''}
            onChange={(e) => setSelectedBookingId(e.target.value)}
            options={stays.map((s) => ({
              value: s._id,
              label: `${s.reference} · ${s.branch?.name || 'Hotel'}`,
            }))}
          />
        )}
      </Reveal>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Card>
            <CardHeader
              title="Submit Assistance Request"
              subtitle={
                activeStay ? `Linked to ${activeStay.reference}` : 'General assistance inquiry'
              }
            />
            <CardBody>
              {activeStay ? (
                <ReportIssueForm
                  mode="guest"
                  branchId={activeStay.branch?._id || activeStay.branch}
                  bookingId={activeStay._id}
                  rooms={assignedRooms}
                  onSuccess={() => {
                    ticketsQuery.refetch();
                    queryClient.invalidateQueries({ queryKey: ['portal-dashboard'] });
                  }}
                />
              ) : (
                <EmptyState
                  title="Select or book a stay first"
                  description="Issue reports attach automatically to an upcoming or current stay."
                />
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold text-ink">
              My Ticket Tracker ({tickets.length})
            </h2>
          </div>

          {tickets.length === 0 ? (
            <EmptyState
              title="No issues reported"
              description="Any issue submitted from this portal appears here with real-time progress."
            />
          ) : (
            <div className="space-y-3" data-testid="portal-tickets-list">
              {tickets.map((t) => (
                <Card key={t._id}>
                  <CardBody className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-gold">
                            {t.ticketNumber}
                          </span>
                          <Badge variant="outline">{t.category}</Badge>
                          <Badge variant={t.priority === 'Urgent' ? 'danger' : 'warning'}>
                            {t.priority}
                          </Badge>
                          <StatusPill status={t.status} />
                        </div>
                        <p className="mt-1 font-medium text-ink">{t.title}</p>
                        <p className="text-xs text-slate">{t.description}</p>
                      </div>
                      <span className="text-[11px] text-muted">{formatDate(t.createdAt)}</span>
                    </div>

                    {t.comments?.length > 0 && (
                      <div className="space-y-1.5 rounded border border-line bg-ivory p-3">
                        {t.comments.slice(-3).map((c, idx) => (
                          <div key={idx} className="text-xs text-slate">
                            <span className="font-medium text-ink">
                              {c.authorName || c.author?.firstName || 'Concierge'}:
                            </span>{' '}
                            {c.body}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <MessageSquare className="h-4 w-4 text-muted" strokeWidth={1.5} />
                      <Input
                        placeholder="Add a note for our technician..."
                        value={commentByTicket[t._id] || ''}
                        onChange={(e) =>
                          setCommentByTicket((prev) => ({ ...prev, [t._id]: e.target.value }))
                        }
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<Send className="h-4 w-4" strokeWidth={1.5} />}
                        loading={sendingTicketId === t._id}
                        onClick={() => handleComment(t._id)}
                      >
                        Send
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
