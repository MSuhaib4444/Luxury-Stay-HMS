import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, ConciergeBell, Sparkles } from 'lucide-react';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LuxuryImage,
  Section,
  Select,
  Seo,
  Skeleton,
} from '../../../shared/components/index.js';
import { EXPERIENCE_PILLARS } from '../../../shared/constants/media.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { publicApi } from '../api/publicApi.js';

const CATEGORIES = [
  { value: '', label: 'All Services' },
  { value: 'InRoomDining', label: 'In-Room Dining' },
  { value: 'Spa', label: 'Spa & Thermal Wellness' },
  { value: 'Transport', label: 'Private Transport' },
  { value: 'Laundry', label: 'Garment Care' },
  { value: 'Concierge', label: 'Concierge' },
];

export default function ServicesPage() {
  const [searchParams] = useSearchParams();
  const [branchId, setBranchId] = useState(searchParams.get('branchId') || '');
  const [category, setCategory] = useState(searchParams.get('category') || '');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-services', branchId, category],
    queryFn: () =>
      publicApi.getServices({
        ...(branchId ? { branchId } : {}),
        ...(category ? { category } : {}),
      }),
  });

  const branches = data?.branches || [];
  const items = data?.items || [];

  return (
    <>
      <Seo
        title="Experiences, Dining & Wellness"
        description="Discover private dining, thermal spa rituals, chauffeur transfers, and resident facilities."
        path="/services"
      />

      <Section variant="sand" className="py-14 md:py-20">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="h-px w-6 bg-gold" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Resident Services
            </span>
          </div>
          <h1 className="font-serif text-4xl font-medium tracking-tight text-ink md:text-6xl">
            Dining, Spa &amp; Concierge Craft
          </h1>
          <p className="mt-4 text-base text-slate">
            Prepared in-house by our culinary kitchens, thermal therapists, and private drivers.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {EXPERIENCE_PILLARS.map((p) => (
            <Card key={p.key} className="overflow-hidden">
              <LuxuryImage src={p.image.url} alt={p.image.alt} aspectClassName="aspect-[16/10]" />
              <div className="p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink">
                  {p.eyebrow}
                </p>
                <h2 className="mt-1 font-serif text-2xl font-medium text-ink">{p.title}</h2>
                <p className="mt-2 text-sm text-slate">{p.description}</p>
              </div>
            </Card>
          ))}
        </div>
      </Section>

      <Section variant="ivory" className="py-14 md:py-20">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-serif text-3xl font-medium text-ink">
              In-Residence Menu &amp; Facilities
            </h2>
            <p className="mt-1 text-sm text-slate">
              Available for ordering ahead of arrival or directly from your suite portal.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Residence"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              placeholder="All Residences"
              options={branches.map((b) => ({ value: String(b._id), label: b.name }))}
            />
            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={CATEGORIES}
            />
          </div>
        </div>

        {isError ? (
          <ErrorState
            title="Unable to load services catalog"
            description="Please refresh to inspect available property services."
            onRetry={refetch}
          />
        ) : isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-44 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={ConciergeBell}
            title="No listed items for this filter"
            description="Contact our concierge desk for bespoke culinary, wellness, or chauffeur arrangements."
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <Card key={item._id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <Badge variant="gold">{item.category}</Badge>
                    <span className="text-xs text-slate">{item.branch?.name}</span>
                  </div>
                  <h3 className="font-serif text-xl font-medium text-ink">{item.name}</h3>
                  <p className="mt-2 text-sm text-slate">{item.description}</p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-sm">
                  <span className="inline-flex items-center gap-1 text-xs text-slate">
                    <Clock className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />~{item.prepMinutes}{' '}
                    mins
                  </span>
                  <span className="tabular-nums font-semibold text-ink">
                    {formatMoney(item.priceMinor, item.branch?.currency || 'USD')}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        )}

        {branches.length > 0 && (
          <div className="mt-14 border-t border-line pt-12">
            <h2 className="mb-6 font-serif text-2xl font-medium text-ink">
              Property Facilities Directory
            </h2>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {branches.map((b) => (
                <Card key={b._id} className="p-6">
                  <h3 className="font-serif text-xl font-medium text-ink">{b.name}</h3>
                  <p className="mt-1 text-xs text-slate">
                    {b.address?.city}, {b.address?.country}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(b.facilities || []).length > 0 ? (
                      b.facilities.map((f) => (
                        <Badge key={f} variant="neutral">
                          <Sparkles className="h-3 w-3 text-gold" strokeWidth={1.5} />
                          {f}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-slate">24-hour resident concierge desk</span>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}
      </Section>
    </>
  );
}
