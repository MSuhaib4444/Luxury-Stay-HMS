import { useMemo, useState } from 'react';
import { Clock, Minus, Plus, ShoppingBag, Sparkles, Star, Trash2, Utensils } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  Input,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { servicesApi } from '../api/servicesApi.js';

const CATEGORY_LABELS = {
  All: 'All Services',
  RoomService: 'Room Service',
  InRoomDining: 'In-Room Dining',
  Laundry: 'Laundry & Dry Cleaning',
  Spa: 'Spa & Wellness',
  Transport: 'Chauffeur & Transport',
  Amenities: 'Room Amenities',
  TableReservation: 'Dining Reservation',
  Concierge: 'Concierge',
};

function formatPrice(minor = 0) {
  return `$${(Number(minor || 0) / 100).toFixed(2)}`;
}

export function ServiceMenuCart({
  catalog = [],
  bookingId = null,
  roomId = null,
  isInHouse = true,
  onOrderCreated,
}) {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [dietaryFilter, setDietaryFilter] = useState('');
  const [cart, setCart] = useState([]);
  const [notes, setNotes] = useState('');
  const [preferredTime, setPreferredTime] = useState('');
  const [transportForm, setTransportForm] = useState({
    flightNumber: '',
    vehicleType: 'Mercedes S-Class Sedan',
    dropoffLocation: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const categories = useMemo(() => {
    const present = [...new Set(catalog.map((c) => c.category))];
    return ['All', ...present];
  }, [catalog]);

  const dietaryTags = useMemo(() => {
    return [...new Set(catalog.flatMap((c) => c.dietaryTags || []))];
  }, [catalog]);

  const visibleItems = useMemo(() => {
    return catalog.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (dietaryFilter && !(item.dietaryTags || []).includes(dietaryFilter)) return false;
      return true;
    });
  }, [catalog, categoryFilter, dietaryFilter]);

  const cartQtyMap = useMemo(
    () => new Map(cart.map((entry) => [entry.item._id, entry.quantity])),
    [cart]
  );

  const addItem = (item) => {
    setCart((prev) => {
      const idx = prev.findIndex((e) => e.item._id === item._id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { item, quantity: 1 }];
    });
  };

  const updateQty = (itemId, delta) => {
    setCart((prev) =>
      prev
        .map((e) => (e.item._id === itemId ? { ...e, quantity: e.quantity + delta } : e))
        .filter((e) => e.quantity > 0)
    );
  };

  const subtotalMinor = useMemo(
    () => cart.reduce((sum, e) => sum + e.item.priceMinor * e.quantity, 0),
    [cart]
  );
  const hasChargeable = subtotalMinor > 0;
  const hasTransport = cart.some((e) => e.item.category === 'Transport');

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    if (!cart.length) {
      toast.error('Select at least one item first');
      return;
    }
    if (hasChargeable && !isInHouse) {
      toast.error('Chargeable room service requires an active checked-in stay');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        bookingId,
        roomId,
        items: cart.map((entry) => ({
          catalogItemId: entry.item._id,
          quantity: entry.quantity,
        })),
        notes,
        ...(preferredTime ? { preferredTime: new Date(preferredTime).toISOString() } : {}),
        ...(hasTransport ? { transportDetails: transportForm } : {}),
      };
      const created = await servicesApi.createRequest(payload);
      toast.success(`Order ${created.requestNumber} sent to ${created.department}`);
      setCart([]);
      setNotes('');
      setPreferredTime('');
      await onOrderCreated?.(created);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to place service order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12" data-testid="service-menu-cart">
      <div className="space-y-4 lg:col-span-8">
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              data-testid={`menu-cat-${cat}`}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium tracking-wide transition-colors ${
                categoryFilter === cat
                  ? 'border-navy bg-navy text-ivory'
                  : 'border-line bg-white text-ink hover:border-gold'
              }`}
            >
              {CATEGORY_LABELS[cat] || cat}
            </button>
          ))}
        </div>

        {dietaryTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-muted">Dietary:</span>
            {dietaryTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setDietaryFilter((prev) => (prev === tag ? '' : tag))}
                className={`rounded-full border px-2.5 py-0.5 text-xs ${
                  dietaryFilter === tag
                    ? 'border-gold bg-gold/20 text-ink font-semibold'
                    : 'border-line bg-ivory text-slate'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {visibleItems.map((item) => {
            const qty = cartQtyMap.get(item._id) || 0;
            const availableNow = item.availableNow !== false && item.isAvailable;
            const windowText = item.availability?.alwaysAvailable
              ? 'Available 24/7'
              : `${item.availability?.startTime || '00:00'}–${item.availability?.endTime || '23:59'}`;

            return (
              <Card
                key={item._id}
                data-testid={`menu-item-${item._id}`}
                className="flex flex-col justify-between overflow-hidden border-line bg-white transition-shadow hover:shadow-[var(--shadow-soft)]"
              >
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt={item.name} className="h-40 w-full object-cover" />
                ) : (
                  <div className="flex h-28 items-center justify-center border-b border-line bg-ivory">
                    <Utensils className="h-6 w-6 text-gold/70" />
                  </div>
                )}

                <CardBody className="flex flex-1 flex-col justify-between space-y-3 p-4">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-serif text-xl font-medium text-ink">{item.name}</h4>
                      <span className="tabular-nums font-serif text-lg font-semibold text-gold shrink-0">
                        {item.priceMinor === 0 ? 'Complimentary' : formatPrice(item.priceMinor)}
                      </span>
                    </div>
                    {item.description && (
                      <p className="text-sm leading-relaxed text-slate">{item.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Badge variant={availableNow ? 'info' : 'warning'}>
                        <Clock className="h-3 w-3" /> {windowText}
                      </Badge>
                      {item.prepMinutes > 0 && (
                        <Badge variant="neutral">{item.prepMinutes} min</Badge>
                      )}
                      {(item.dietaryTags || []).map((t) => (
                        <Badge key={t} variant="gold">
                          {t}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-line pt-3">
                    {!availableNow ? (
                      <span className="text-xs font-medium text-warning">
                        Outside service window ({windowText})
                      </span>
                    ) : qty === 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => addItem(item)}
                        data-testid={`menu-add-${item._id}`}
                        className="w-full justify-center"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add to Order
                      </Button>
                    ) : (
                      <div className="flex w-full items-center justify-between rounded-[var(--radius-input)] border border-gold bg-ivory px-2 py-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => updateQty(item._id, -1)}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </Button>
                        <span className="tabular-nums text-sm font-semibold text-ink">{qty}</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => updateQty(item._id, 1)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-4">
        <Card className="sticky top-6 border-line bg-white">
          <CardBody className="space-y-4 p-5">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="flex items-center gap-2 font-serif text-2xl font-medium text-ink">
                <ShoppingBag className="h-5 w-5 text-gold" />
                Your Stay Order
              </h3>
              <Badge variant="gold">{cart.reduce((s, e) => s + e.quantity, 0)} items</Badge>
            </div>

            {cart.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted">
                <Sparkles className="mx-auto mb-2 h-6 w-6 text-gold/60" />
                Select dishes, spa treatments, or concierge requests from the menu.
              </div>
            ) : (
              <form onSubmit={handleSubmitOrder} className="space-y-4">
                <ul className="divide-y divide-line">
                  {cart.map(({ item, quantity }) => (
                    <li
                      key={item._id}
                      className="flex items-center justify-between gap-2 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-ink truncate">{item.name}</p>
                        <p className="text-xs text-slate">
                          {quantity} × {formatPrice(item.priceMinor)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="tabular-nums font-medium text-ink">
                          {formatPrice(item.priceMinor * quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(item._id, -quantity)}
                          aria-label={`Remove ${item.name}`}
                          className="text-muted hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                {hasTransport && (
                  <div className="space-y-2 rounded-[var(--radius-input)] border border-line bg-ivory p-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Chauffeur &amp; Flight Details
                    </p>
                    <Input
                      label="Flight Number"
                      placeholder="e.g. EK 602"
                      value={transportForm.flightNumber}
                      onChange={(e) =>
                        setTransportForm((f) => ({ ...f, flightNumber: e.target.value }))
                      }
                    />
                    <Input
                      label="Destination / Pickup"
                      placeholder="e.g. Dubai International Airport (DXB)"
                      value={transportForm.dropoffLocation}
                      onChange={(e) =>
                        setTransportForm((f) => ({ ...f, dropoffLocation: e.target.value }))
                      }
                    />
                  </div>
                )}

                <Input
                  label="Preferred Delivery Time (optional)"
                  type="datetime-local"
                  value={preferredTime}
                  onChange={(e) => setPreferredTime(e.target.value)}
                />

                <Textarea
                  label="Special Preparation or Dietary Notes"
                  rows={2}
                  placeholder="e.g. Extra lemon, no nuts"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />

                <div className="flex items-center justify-between border-t border-line pt-3">
                  <span className="text-sm font-medium text-slate">
                    Subtotal (excl. branch tax)
                  </span>
                  <span className="tabular-nums font-serif text-xl font-semibold text-ink">
                    {formatPrice(subtotalMinor)}
                  </span>
                </div>

                {!isInHouse && hasChargeable && (
                  <p className="rounded bg-warning/15 p-2 text-xs text-ink">
                    Chargeable services become available once you check in to your suite.
                  </p>
                )}

                <Button
                  type="submit"
                  loading={submitting}
                  data-testid="menu-cart-submit"
                  className="w-full justify-center"
                >
                  Place Order ({formatPrice(subtotalMinor)})
                </Button>
              </form>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

export function ServiceRatingPrompt({ request, onRated }) {
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  if (!request || request.status !== 'Delivered') return null;
  if (request.serviceRating?.rating) {
    return (
      <div className="flex items-center gap-1.5 text-xs font-medium text-success">
        <Star className="h-3.5 w-3.5 fill-gold text-gold" />
        Rated {request.serviceRating.rating}/5
      </div>
    );
  }

  const handleRate = async () => {
    setBusy(true);
    try {
      await servicesApi.rateRequest(request._id, { rating: stars, comment });
      toast.success('Thank you for your service feedback');
      await onRated?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Rating failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="space-y-2 rounded border border-gold/40 bg-ivory p-2.5"
      data-testid={`rate-prompt-${request.requestNumber}`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-ink">Rate this service:</span>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setStars(n)}
              aria-label={`${n} stars`}
              className="p-0.5"
            >
              <Star className={`h-4 w-4 ${n <= stars ? 'fill-gold text-gold' : 'text-line'}`} />
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          placeholder="Quick comment (optional)..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="h-8 flex-1 rounded border border-line bg-white px-2 text-xs text-ink"
        />
        <Button type="button" size="sm" loading={busy} onClick={handleRate}>
          Send
        </Button>
      </div>
    </div>
  );
}
