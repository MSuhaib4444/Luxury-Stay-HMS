import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Badge, PageHeader, Tabs } from '../../../shared/components/index.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { pricingApi } from '../api/pricingApi.js';
import { CorporateRatesView } from '../components/CorporateRatesView.jsx';
import { PromosView } from '../components/PromosView.jsx';
import { QuoteCalculatorPanel } from '../components/QuoteCalculatorPanel.jsx';
import { RatePlansView } from '../components/RatePlansView.jsx';
import { RatesCalendarView } from '../components/RatesCalendarView.jsx';
import { SeasonsRulesView } from '../components/SeasonsRulesView.jsx';
import { SuggestionsInboxView } from '../components/SuggestionsInboxView.jsx';

export default function RatesWorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'calendar';

  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const user = useAuthStore((s) => s.user);
  const branchId = selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || null;

  const { data: calendarMeta } = useQuery({
    queryKey: ['pricing-calendar-meta', branchId || 'default'],
    queryFn: () => pricingApi.getCalendar({ branchId: branchId || undefined, days: 7 }),
    enabled: Boolean(branchId),
  });

  const { data: plansMeta } = useQuery({
    queryKey: ['pricing-rate-plans', branchId || 'default'],
    queryFn: () => pricingApi.listRatePlans({ branchId: branchId || undefined }),
    enabled: Boolean(branchId),
  });

  const { data: pendingSuggestions } = useQuery({
    queryKey: ['pricing-suggestions-count', branchId || 'default'],
    queryFn: () =>
      pricingApi.listSuggestions({ branchId: branchId || undefined, status: 'Pending' }),
    enabled: Boolean(branchId),
  });

  const currency = calendarMeta?.branch?.currency || 'USD';
  const branchName = calendarMeta?.branch?.name || null;
  const roomTypes = calendarMeta?.roomTypes || plansMeta?.roomTypes || [];
  const ratePlans = plansMeta?.items || calendarMeta?.ratePlans || [];
  const pendingCount = pendingSuggestions?.items?.length || 0;

  const tabs = [
    {
      id: 'calendar',
      label: 'Rates Calendar',
      content: <RatesCalendarView branchId={branchId} />,
    },
    {
      id: 'seasons',
      label: 'Seasons & Rules',
      content: <SeasonsRulesView branchId={branchId} roomTypes={roomTypes} currency={currency} />,
    },
    {
      id: 'plans',
      label: 'Rate Plans',
      content: <RatePlansView branchId={branchId} currency={currency} />,
    },
    {
      id: 'promos',
      label: 'Promo Codes',
      content: (
        <PromosView
          branchId={branchId}
          roomTypes={roomTypes}
          ratePlans={ratePlans}
          currency={currency}
        />
      ),
    },
    {
      id: 'corporate',
      label: 'Corporate Rates',
      content: <CorporateRatesView branchId={branchId} roomTypes={roomTypes} currency={currency} />,
    },
    {
      id: 'suggestions',
      label: pendingCount > 0 ? `Suggestions (${pendingCount})` : 'Suggestions Inbox',
      content: <SuggestionsInboxView branchId={branchId} currency={currency} />,
    },
    {
      id: 'calculator',
      label: 'Quote Calculator',
      content: (
        <QuoteCalculatorPanel
          branchId={branchId}
          roomTypes={roomTypes}
          ratePlans={ratePlans}
          currency={currency}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Revenue & Pricing"
        title="Rates, Pricing & Promotions"
        subtitle="Manage nightly rate calendars, seasonal multipliers, meal plans, corporate contracts, promo codes, and demand suggestions."
        actions={
          branchName ? (
            <Badge variant="gold">
              {branchName} {calendarMeta?.branch?.code ? `(${calendarMeta.branch.code})` : ''}
            </Badge>
          ) : null
        }
      />

      <Tabs
        tabs={tabs}
        activeId={activeTab}
        onChange={(nextId) => setSearchParams({ tab: nextId }, { replace: true })}
      />
    </div>
  );
}
