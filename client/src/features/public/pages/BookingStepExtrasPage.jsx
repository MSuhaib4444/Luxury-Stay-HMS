import { useNavigate, useOutletContext } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Plus } from 'lucide-react';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Select,
  Skeleton,
  Textarea,
} from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { publicApi } from '../api/publicApi.js';
import { useBookingWizardStore } from '../hooks/useBookingWizardStore.js';

export default function BookingStepExtrasPage() {
  const navigate = useNavigate();
  const { activeBranch, quote, holdExpired } = useOutletContext();
  const wizard = useBookingWizardStore();

  const { data, isLoading } = useQuery({
    queryKey: ['public-extras'],
    queryFn: publicApi.getExtrasCatalog,
  });

  const catalog = data?.items || [];
  const nights = quote?.nights || 1;
  const currency = activeBranch?.currency || 'USD';

  const getSelectedExtra = (code) => wizard.extras.find((e) => e.code === code) || null;

  const toggleExtra = (item) => {
    const existing = getSelectedExtra(item.code);
    if (existing) {
      wizard.setExtras(wizard.extras.filter((e) => e.code !== item.code));
    } else {
      const defaultQty = item.perNightDefault ? nights : 1;
      wizard.setExtras([...wizard.extras, { code: item.code, quantity: defaultQty }]);
    }
  };

  const updateExtraQty = (code, qty) => {
    wizard.setExtras(
      wizard.extras.map((e) => (e.code === code ? { ...e, quantity: Number(qty) } : e))
    );
  };

  return (
    <Card>
      <CardHeader
        title="Tailor Your Stay"
        subtitle="Enhance your arrival with artisanal dining, private chauffeur transfers, or unhurried check-out."
      />
      <CardBody className="space-y-6">
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-24 w-full" />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {catalog.map((item) => {
              const selected = getSelectedExtra(item.code);
              const qty = selected?.quantity || (item.perNightDefault ? nights : 1);
              return (
                <div
                  key={item.code}
                  className={`rounded-[var(--radius-card)] border p-5 transition-colors ${
                    selected ? 'border-gold bg-sand/40' : 'border-line bg-white'
                  }`}
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="font-serif text-xl font-medium text-ink">{item.name}</h2>
                      <p className="mt-1 text-sm text-slate">{item.description}</p>
                      <p className="mt-2 tabular-nums text-sm font-semibold text-ink">
                        {formatMoney(item.unitPriceMinor, currency)}{' '}
                        <span className="text-xs font-normal text-slate">{item.unitLabel}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      {selected && (
                        <div className="w-24">
                          <Select
                            aria-label={`Quantity for ${item.name}`}
                            value={String(qty)}
                            onChange={(e) => updateExtraQty(item.code, e.target.value)}
                            options={Array.from(
                              { length: Math.min(10, item.maxQuantity || 10) },
                              (_, i) => ({
                                value: String(i + 1),
                                label: `×${i + 1}`,
                              })
                            )}
                            data-testid={`extra-qty-${item.code}`}
                          />
                        </div>
                      )}
                      <Button
                        variant={selected ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() => toggleExtra(item)}
                        leftIcon={
                          selected ? (
                            <Check className="h-4 w-4" strokeWidth={2} />
                          ) : (
                            <Plus className="h-4 w-4" strokeWidth={1.5} />
                          )
                        }
                        data-testid={`extra-toggle-${item.code}`}
                      >
                        {selected ? 'Added' : 'Add'}
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <Textarea
          label="Special Requests & Preferences (Optional)"
          placeholder="High floor, quiet garden wing, feather-free pillows, or dietary notes…"
          rows={3}
          value={wizard.specialRequests}
          onChange={(e) => wizard.setSpecialRequests(e.target.value)}
          data-testid="step2-special-requests"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <Button
            variant="secondary"
            leftIcon={<ArrowLeft className="h-4 w-4" strokeWidth={1.5} />}
            onClick={() => navigate('/book/room')}
          >
            Back to Room
          </Button>
          <Button
            size="lg"
            disabled={holdExpired}
            onClick={() => navigate('/book/details')}
            rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.5} />}
            data-testid="step2-continue-btn"
          >
            Continue to Guest Details
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
