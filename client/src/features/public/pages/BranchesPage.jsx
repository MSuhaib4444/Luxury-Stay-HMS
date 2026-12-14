import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, MapPin, Search, Star } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  Container,
  EmptyState,
  ErrorState,
  Input,
  LuxuryImage,
  Section,
  Seo,
  Skeleton,
} from '../../../shared/components/index.js';
import { RevealItem, RevealStagger } from '../../../shared/motion/index.js';
import { resolveBranchImage } from '../../../shared/constants/media.js';
import { publicApi } from '../api/publicApi.js';

export default function BranchesPage() {
  const [search, setSearch] = useState('');
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-branches'],
    queryFn: publicApi.listBranches,
  });

  const branches = useMemo(() => {
    const items = data?.items || [];
    if (!search.trim()) return items;
    const q = search.trim().toLowerCase();
    return items.filter(
      (b) =>
        b.name?.toLowerCase().includes(q) ||
        b.address?.city?.toLowerCase().includes(q) ||
        b.address?.country?.toLowerCase().includes(q)
    );
  }, [data, search]);

  return (
    <>
      <Seo
        title="Destinations & Residences"
        description="Explore all LuxuryStay Hospitality residences, city suites, and coastal retreats."
        path="/branches"
      />

      <Section variant="sand" className="py-14 md:py-20">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="h-px w-6 bg-gold" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">
              Our Portfolio
            </span>
          </div>
          <h1 className="font-serif text-4xl font-medium tracking-tight text-ink md:text-6xl">
            Destinations &amp; Flagship Residences
          </h1>
          <p className="mt-4 text-base text-slate">
            Each address pairs regional architectural heritage with consistent LuxuryStay warmth and
            serene hospitality.
          </p>
        </div>

        <div className="mt-8 max-w-md">
          <Input
            label="Filter by city, country, or property"
            placeholder="Dubai, Karachi, Lahore..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="branches-search-input"
          />
        </div>
      </Section>

      <Section variant="ivory" className="py-14 md:py-20">
        <Container className="px-0">
          {isError ? (
            <ErrorState
              title="Unable to load destinations"
              description="Please check your connection and try again."
              onRetry={refetch}
            />
          ) : isLoading ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[1, 2, 3, 4].map((n) => (
                <Skeleton key={n} className="h-96 w-full" />
              ))}
            </div>
          ) : branches.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No matching residences"
              description="Try another city or clear the search filter."
              actionLabel={search ? 'Clear filter' : undefined}
              onAction={search ? () => setSearch('') : undefined}
            />
          ) : (
            <RevealStagger className="grid grid-cols-1 gap-8 md:grid-cols-2">
              {branches.map((branch) => {
                const photo = resolveBranchImage(branch);
                return (
                  <RevealItem key={branch._id}>
                    <Card interactive className="group flex h-full flex-col overflow-hidden">
                      <LuxuryImage
                        src={photo.url}
                        alt={photo.alt}
                        hoverZoom
                        aspectClassName="aspect-[16/10]"
                      />
                      <CardBody className="flex flex-1 flex-col justify-between gap-5">
                        <div>
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <MapPin className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                              {branch.address?.city}, {branch.address?.country}
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums font-medium">
                              <Star className="h-3.5 w-3.5 fill-gold text-gold" strokeWidth={1.5} />
                              {branch.starRating} Stars
                            </span>
                          </div>
                          <h2 className="font-serif text-3xl font-medium text-ink">
                            {branch.name}
                          </h2>
                          <p className="mt-2 text-sm leading-relaxed text-slate">
                            {branch.description ||
                              `Located at ${branch.address?.line1}. Check-in opens at ${branch.checkInTime || '14:00'}.`}
                          </p>
                          {branch.facilities?.length > 0 && (
                            <div className="mt-4 flex flex-wrap gap-2">
                              {branch.facilities.slice(0, 4).map((fac) => (
                                <Badge key={fac} variant="neutral">
                                  {fac}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                          <Link to={`/branches/${branch.slug || branch._id}`}>
                            <Button
                              variant="secondary"
                              size="sm"
                              rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.5} />}
                            >
                              Explore Residence
                            </Button>
                          </Link>
                          <Link to={`/availability?branchId=${branch._id}`}>
                            <Button size="sm">Check Dates</Button>
                          </Link>
                        </div>
                      </CardBody>
                    </Card>
                  </RevealItem>
                );
              })}
            </RevealStagger>
          )}
        </Container>
      </Section>
    </>
  );
}
