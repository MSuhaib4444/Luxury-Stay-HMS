import { format } from 'date-fns';
import { Award, CheckCircle2, Globe, MessageSquare, Search, ShieldAlert, Star } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Select,
  Skeleton,
  StatusPill,
} from '../../../shared/components/index.js';

export function FeedbackInboxTab({
  items = [],
  total = 0,
  filters,
  onFilterChange,
  onClearFilters,
  onSelectFeedback,
  isLoading,
}) {
  return (
    <div className="space-y-4" data-testid="feedback-inbox-tab">
      <Card>
        <CardBody className="grid grid-cols-1 gap-3 p-4 md:grid-cols-6">
          <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-line bg-white px-3 py-2 focus-within:border-gold focus-within:ring-2 focus-within:ring-gold/30 md:col-span-2">
            <Search className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.5} />
            <input
              type="text"
              aria-label="Search comments or themes"
              placeholder="Search comment, theme, CMP #..."
              value={filters.search}
              onChange={(e) => onFilterChange({ search: e.target.value, page: 1 })}
              className="w-full bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
              data-testid="inbox-search-input"
            />
          </div>
          <Select
            aria-label="Filter by star rating"
            value={filters.rating}
            onChange={(e) => onFilterChange({ rating: e.target.value, page: 1 })}
            options={[
              { value: '', label: 'All Ratings' },
              { value: '5', label: '5 Stars Only' },
              { value: '4', label: '4 Stars Only' },
              { value: '3', label: '3 Stars Only' },
              { value: '2', label: '2 Stars Only' },
              { value: '1', label: '1 Star Only' },
            ]}
            data-testid="inbox-rating-filter"
          />
          <Select
            aria-label="Filter by category"
            value={filters.category}
            onChange={(e) => onFilterChange({ category: e.target.value, page: 1 })}
            options={[
              { value: '', label: 'All Categories' },
              { value: 'cleanliness', label: 'Cleanliness' },
              { value: 'staff', label: 'Staff & Service' },
              { value: 'comfort', label: 'Comfort' },
              { value: 'food', label: 'Dining & Food' },
              { value: 'value', label: 'Value' },
              { value: 'location', label: 'Location' },
            ]}
          />
          <Select
            aria-label="Filter by moderation status"
            value={filters.moderationStatus}
            onChange={(e) => onFilterChange({ moderationStatus: e.target.value, page: 1 })}
            options={[
              { value: '', label: 'All Moderation' },
              { value: 'Pending', label: 'Pending Moderation' },
              { value: 'Approved', label: 'Approved' },
              { value: 'Rejected', label: 'Rejected' },
            ]}
            data-testid="inbox-moderation-filter"
          />
          <Select
            aria-label="Filter by workflow status"
            value={filters.status}
            onChange={(e) => onFilterChange({ status: e.target.value, page: 1 })}
            options={[
              { value: '', label: 'All Statuses' },
              { value: 'New', label: 'New' },
              { value: 'Reviewed', label: 'Reviewed' },
              { value: 'ActionRequired', label: 'Action Required' },
              { value: 'Resolved', label: 'Resolved' },
            ]}
          />
        </CardBody>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-ivory/50 px-4 py-2.5 text-xs text-slate">
          <div className="flex flex-wrap items-center gap-2">
            <span>Date range:</span>
            <input
              type="date"
              aria-label="Date from"
              value={filters.dateFrom}
              onChange={(e) => onFilterChange({ dateFrom: e.target.value, page: 1 })}
              className="rounded border border-line bg-white px-2 py-1 text-xs text-ink"
            />
            <span>to</span>
            <input
              type="date"
              aria-label="Date to"
              value={filters.dateTo}
              onChange={(e) => onFilterChange({ dateTo: e.target.value, page: 1 })}
              className="rounded border border-line bg-white px-2 py-1 text-xs text-ink"
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="tabular-nums font-medium text-ink">{total} reviews matched</span>
            <Button type="button" size="sm" variant="ghost" onClick={onClearFilters}>
              Reset Filters
            </Button>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-32 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No guest reviews match these filters"
          description="Try widening your date or rating filters to review guest reflections across the residence."
        />
      ) : (
        <div className="space-y-3">
          {items.map((fb) => {
            const guestName = fb.guest
              ? `${fb.guest.firstName} ${fb.guest.lastName}`.trim()
              : 'Valued Guest';
            return (
              <Card
                key={fb._id}
                interactive
                onClick={() => onSelectFeedback(fb)}
                data-testid={`feedback-card-${fb._id}`}
                className="cursor-pointer transition hover:border-gold"
              >
                <CardBody className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-3">
                    <Avatar name={guestName} />
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-serif text-lg font-medium text-ink">{guestName}</span>
                        <span className="text-xs text-muted">
                          {fb.branch?.name} • {fb.booking?.reference}
                          {fb.room?.roomNumber ? ` • Room ${fb.room.roomNumber}` : ''}
                        </span>
                        <Badge variant="neutral">{fb.sourceType}</Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`h-3.5 w-3.5 ${n <= fb.overallRating ? 'fill-gold text-gold' : 'text-line'}`}
                              strokeWidth={1.5}
                            />
                          ))}
                        </div>
                        {fb.recommendScore != null && (
                          <span className="text-xs text-slate tabular-nums">
                            • NPS {fb.recommendScore}/10
                          </span>
                        )}
                        <span className="text-xs text-muted">
                          • {format(new Date(fb.createdAt), 'MMM d, yyyy')}
                        </span>
                      </div>

                      <p className="text-sm leading-relaxed text-ink">
                        {fb.comment || 'Submitted star ratings without written notes.'}
                      </p>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(fb.positiveThemes || []).map((t) => (
                          <Badge key={`p-${t}`} variant="success">
                            + {t}
                          </Badge>
                        ))}
                        {(fb.negativeThemes || []).map((t) => (
                          <Badge key={`n-${t}`} variant="danger">
                            - {t}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                    <div className="flex flex-wrap gap-1.5">
                      <StatusPill status={fb.moderationStatus} />
                      <StatusPill status={fb.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {fb.isPublished && (
                        <Badge variant="success">
                          <Globe className="h-3 w-3" /> Published
                        </Badge>
                      )}
                      {fb.isFeatured && (
                        <Badge variant="gold">
                          <Award className="h-3 w-3" /> Featured
                        </Badge>
                      )}
                      {fb.complaintTask?.isComplaint && (
                        <Badge
                          variant={fb.complaintTask.status === 'Resolved' ? 'success' : 'danger'}
                        >
                          {fb.complaintTask.status === 'Resolved' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <ShieldAlert className="h-3 w-3" />
                          )}
                          {fb.complaintTask.taskNumber} ({fb.complaintTask.status})
                        </Badge>
                      )}
                    </div>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
