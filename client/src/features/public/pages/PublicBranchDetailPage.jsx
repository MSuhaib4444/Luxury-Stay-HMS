import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Mail, MapPin, Phone, Star } from 'lucide-react';
import {
  Badge,
  Breadcrumbs,
  Card,
  CardBody,
  EmptyState,
  ErrorState,
  LuxuryImage,
  Section,
  Seo,
  Skeleton,
} from '../../../shared/components/index.js';
import { resolveBranchImage, resolveRoomImage } from '../../../shared/constants/media.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { publicApi } from '../api/publicApi.js';
import { AvailabilitySearchBar } from '../components/AvailabilitySearchBar.jsx';

export default function PublicBranchDetailPage() {
  const { idOrSlug } = useParams();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-branch-detail', idOrSlug],
    queryFn: () => publicApi.getBranchDetail(idOrSlug),
    enabled: Boolean(idOrSlug),
  });

  if (isLoading) {
    return (
      <Section variant="ivory">
        <Skeleton className="h-80 w-full" />
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </Section>
    );
  }

  if (isError || !data?.branch) {
    return (
      <Section variant="ivory">
        <ErrorState
          title="Residence not found"
          description="We could not locate that LuxuryStay property."
          onRetry={refetch}
        />
      </Section>
    );
  }

  const { branch, roomTypes = [], ratePlans = [] } = data;
  const heroPhoto = resolveBranchImage(branch);

  return (
    <>
      <Seo
        title={branch.name}
        description={
          branch.description ||
          `${branch.name} in ${branch.address?.city}, ${branch.address?.country}.`
        }
        image={heroPhoto.url}
        path={`/branches/${branch.slug || branch._id}`}
      />

      <Section variant="sand" className="py-12 md:py-16">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: 'Destinations', to: '/branches' },
            { label: branch.name },
          ]}
          className="mb-6"
        />

        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-slate">
              <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-[0.14em] text-ink">
                <MapPin className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                {branch.address?.city}, {branch.address?.country}
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Star className="h-3.5 w-3.5 fill-gold text-gold" strokeWidth={1.5} />
                {branch.starRating}-Star Sanctuary
              </span>
            </div>
            <h1 className="font-serif text-4xl font-medium tracking-tight text-ink md:text-6xl">
              {branch.name}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate">
              {branch.description ||
                `Experience calm craftsmanship at ${branch.address?.line1}, ${branch.address?.city}.`}
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 border-t border-line pt-5 text-sm text-ink sm:grid-cols-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-gold" strokeWidth={1.5} />
                <span>
                  Check-in {branch.checkInTime || '14:00'} · Check-out{' '}
                  {branch.checkOutTime || '12:00'}
                </span>
              </div>
              {branch.phone && (
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-gold" strokeWidth={1.5} />
                  <span>{branch.phone}</span>
                </div>
              )}
              {branch.email && (
                <div className="flex items-center gap-2 sm:col-span-2">
                  <Mail className="h-4 w-4 text-gold" strokeWidth={1.5} />
                  <span>{branch.email}</span>
                </div>
              )}
            </div>

            {branch.facilities?.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {branch.facilities.map((fac) => (
                  <Badge key={fac} variant="neutral">
                    {fac}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <LuxuryImage
              src={heroPhoto.url}
              alt={heroPhoto.alt}
              loading="eager"
              aspectClassName="aspect-[4/3]"
              className="rounded-[var(--radius-card)] border border-line"
            />
          </div>
        </div>

        <div className="mt-10">
          <AvailabilitySearchBar
            branches={[branch]}
            initialValues={{ branchId: String(branch._id) }}
          />
        </div>
      </Section>

      <Section
        variant="ivory"
        eyebrow="Accommodations"
        title={`Suites at ${branch.name}`}
        subtitle="Select any suite to inspect its gallery, floorplan details, and live availability."
      >
        {roomTypes.length === 0 ? (
          <EmptyState
            title="Suites coming soon"
            description="Room categories at this residence are being prepared."
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {roomTypes.map((rt) => {
              const photo = resolveRoomImage(rt);
              return (
                <Link
                  key={rt._id}
                  to={`/rooms/${rt.slug || rt._id}?branchId=${branch._id}`}
                  className="group block h-full"
                >
                  <Card interactive className="flex h-full flex-col overflow-hidden">
                    <LuxuryImage
                      src={photo.url}
                      alt={photo.alt}
                      hoverZoom
                      aspectClassName="aspect-[4/3]"
                    />
                    <CardBody className="flex flex-1 flex-col justify-between gap-4">
                      <div>
                        <h3 className="font-serif text-2xl font-medium text-ink group-hover:text-gold">
                          {rt.name}
                        </h3>
                        <p className="mt-1 text-xs text-slate">
                          {rt.bedConfig} · {rt.sizeSqm} m&sup2; · Up to {rt.maxOccupancy} guests
                        </p>
                        <p className="mt-2 line-clamp-2 text-sm text-slate">{rt.description}</p>
                      </div>
                      <div className="flex items-center justify-between border-t border-line pt-3">
                        <span className="tabular-nums font-serif text-xl font-semibold text-ink">
                          {formatMoney(rt.baseRateMinor, branch.currency)}
                          <span className="font-sans text-xs font-normal text-slate"> / night</span>
                        </span>
                        <ArrowRight
                          className="h-4 w-4 text-ink group-hover:text-gold"
                          strokeWidth={1.5}
                        />
                      </div>
                    </CardBody>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </Section>

      {ratePlans.length > 0 && (
        <Section
          variant="sand"
          eyebrow="Rate Plans & Policies"
          title="Booking Options at This Residence"
        >
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {ratePlans.map((plan) => (
              <Card key={plan._id} className="p-6">
                <div className="mb-2 flex items-center justify-between">
                  <Badge variant={plan.refundable ? 'success' : 'warning'}>
                    {plan.refundable ? 'Flexible' : 'Non-Refundable'}
                  </Badge>
                  <span className="text-xs text-slate">{plan.mealPlan}</span>
                </div>
                <h3 className="font-serif text-xl font-medium text-ink">{plan.name}</h3>
                <p className="mt-2 text-sm text-slate">
                  {plan.description ||
                    plan.policyTemplate?.description ||
                    'Direct seasonal rate plan.'}
                </p>
              </Card>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}
