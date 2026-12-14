import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BedDouble, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  Input,
  LuxuryImage,
  Section,
  Select,
  Seo,
  Skeleton,
} from '../../../shared/components/index.js';
import { RevealItem, RevealStagger } from '../../../shared/motion/index.js';
import { resolveRoomImage } from '../../../shared/constants/media.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { publicApi } from '../api/publicApi.js';

export default function RoomsPage() {
  const [branchId, setBranchId] = useState('');
  const [minOccupancy, setMinOccupancy] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('featured');

  const { data: branchesData } = useQuery({
    queryKey: ['public-branches'],
    queryFn: publicApi.listBranches,
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-room-types', branchId, minOccupancy, search, sort],
    queryFn: () =>
      publicApi.listRoomTypes({
        ...(branchId ? { branchId } : {}),
        ...(minOccupancy ? { minOccupancy } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        sort,
      }),
  });

  const branches = branchesData?.items || [];
  const roomTypes = data?.items || [];

  const resetFilters = () => {
    setBranchId('');
    setMinOccupancy('');
    setSearch('');
    setSort('featured');
  };

  return (
    <>
      <Seo
        title="Suites & Villas"
        description="Browse signature rooms, garden suites, and penthouses across LuxuryStay residences."
        path="/rooms"
      />

      <Section variant="sand" className="py-14 md:py-20">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="h-px w-6 bg-gold" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Accommodations
            </span>
          </div>
          <h1 className="font-serif text-4xl font-medium tracking-tight text-ink md:text-6xl">
            Suites &amp; Private Villas
          </h1>
          <p className="mt-4 text-base text-slate">
            Filter by residence, guest capacity, or preferred layout across our collection.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 rounded-[var(--radius-card)] border border-line bg-ivory p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Residence"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            placeholder="All Residences"
            options={branches.map((b) => ({ value: String(b._id), label: b.name }))}
            data-testid="rooms-filter-branch"
          />
          <Select
            label="Guests"
            value={minOccupancy}
            onChange={(e) => setMinOccupancy(e.target.value)}
            placeholder="Any Occupancy"
            options={[1, 2, 3, 4, 6].map((n) => ({
              value: String(n),
              label: `${n}+ Guests`,
            }))}
            data-testid="rooms-filter-occupancy"
          />
          <Input
            label="Keyword"
            placeholder="Terrace, Harbour, King…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="rooms-filter-search"
          />
          <Select
            label="Sort By"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            options={[
              { value: 'featured', label: 'Featured' },
              { value: 'price-asc', label: 'Rate: Low to High' },
              { value: 'price-desc', label: 'Rate: High to Low' },
              { value: 'size-desc', label: 'Suite Size (m²)' },
            ]}
            data-testid="rooms-filter-sort"
          />
        </div>
      </Section>

      <Section variant="ivory" className="py-14 md:py-20">
        {isError ? (
          <ErrorState
            title="Unable to load suites"
            description="Please refresh to browse available room categories."
            onRetry={refetch}
          />
        ) : isLoading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <Skeleton key={n} className="h-96 w-full" />
            ))}
          </div>
        ) : roomTypes.length === 0 ? (
          <EmptyState
            icon={BedDouble}
            title="No suites match your filters"
            description="Try widening your occupancy or residence selection."
            actionLabel="Reset Filters"
            onAction={resetFilters}
          />
        ) : (
          <RevealStagger className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {roomTypes.map((rt) => {
              const photo = resolveRoomImage(rt);
              const currency = rt.branch?.currency || 'USD';
              return (
                <RevealItem key={rt._id}>
                  <Card interactive className="group flex h-full flex-col overflow-hidden">
                    <LuxuryImage
                      src={photo.url}
                      alt={photo.alt}
                      hoverZoom
                      aspectClassName="aspect-[4/3]"
                    />
                    <CardBody className="flex flex-1 flex-col justify-between gap-4">
                      <div>
                        <div className="mb-1.5 flex items-center justify-between text-xs text-slate">
                          <span className="font-medium uppercase tracking-[0.12em]">
                            {rt.branch?.name || 'LuxuryStay'}
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Users className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                            Up to {rt.maxOccupancy}
                          </span>
                        </div>
                        <h2 className="font-serif text-2xl font-medium text-ink">{rt.name}</h2>
                        <p className="mt-1 text-xs text-slate">
                          {rt.bedConfig} · {rt.sizeSqm} m&sup2;{rt.view ? ` · ${rt.view}` : ''}
                        </p>
                        <p className="mt-2.5 line-clamp-2 text-sm text-slate">{rt.description}</p>
                        {rt.amenities?.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {rt.amenities.slice(0, 3).map((a) => (
                              <Badge key={a._id} variant="neutral">
                                {a.name}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between border-t border-line pt-4">
                        <div>
                          <span className="block text-xs text-slate">Nightly From</span>
                          <span className="tabular-nums font-serif text-xl font-semibold text-ink">
                            {formatMoney(rt.baseRateMinor, currency)}
                          </span>
                        </div>
                        <Link to={`/rooms/${rt.slug || rt._id}?branchId=${rt.branch?._id || ''}`}>
                          <Button
                            size="sm"
                            rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.5} />}
                          >
                            Details
                          </Button>
                        </Link>
                      </div>
                    </CardBody>
                  </Card>
                </RevealItem>
              );
            })}
          </RevealStagger>
        )}
      </Section>
    </>
  );
}
