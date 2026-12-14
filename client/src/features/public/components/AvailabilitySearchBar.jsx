import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Button } from '../../../shared/components/Button.jsx';
import { Input, Select } from '../../../shared/components/FormControls.jsx';
import { cn } from '../../../shared/utils/cn.js';
import { validateAvailabilitySearch } from '../utils/searchValidation.js';

function isoOffsetDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function AvailabilitySearchBar({
  branches = [],
  initialValues = {},
  onSearch,
  variant = 'floating',
  className,
}) {
  const navigate = useNavigate();
  const defaultIn = initialValues.checkIn || isoOffsetDays(3);
  const defaultOut = initialValues.checkOut || isoOffsetDays(5);

  const [branchId, setBranchId] = useState(initialValues.branchId || branches[0]?._id || '');
  const [checkIn, setCheckIn] = useState(defaultIn);
  const [checkOut, setCheckOut] = useState(defaultOut);
  const [adults, setAdults] = useState(String(initialValues.adults || 2));
  const [children, setChildren] = useState(String(initialValues.children || 0));
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!branchId && branches[0]?._id) {
      setBranchId(String(branches[0]._id));
    }
  }, [branches, branchId]);

  useEffect(() => {
    if (initialValues.branchId) setBranchId(initialValues.branchId);
    if (initialValues.checkIn) setCheckIn(initialValues.checkIn);
    if (initialValues.checkOut) setCheckOut(initialValues.checkOut);
    if (initialValues.adults !== undefined) setAdults(String(initialValues.adults));
    if (initialValues.children !== undefined) setChildren(String(initialValues.children));
  }, [
    initialValues.branchId,
    initialValues.checkIn,
    initialValues.checkOut,
    initialValues.adults,
    initialValues.children,
  ]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const validation = validateAvailabilitySearch({ branchId, checkIn, checkOut, adults });
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    const payload = {
      branchId,
      checkIn,
      checkOut,
      adults: Number(adults) || 2,
      children: Number(children) || 0,
    };

    if (onSearch) {
      onSearch(payload);
      return;
    }

    const params = new URLSearchParams({
      branchId: payload.branchId,
      checkIn: payload.checkIn,
      checkOut: payload.checkOut,
      adults: String(payload.adults),
      children: String(payload.children),
    });
    navigate(`/availability?${params.toString()}`);
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      data-testid="availability-search-bar"
      className={cn(
        'rounded-[var(--radius-card)] border border-line bg-ivory p-4 text-left shadow-[var(--shadow-soft)] md:p-5',
        variant === 'floating' && 'border-gold-light/60',
        className
      )}
    >
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <Select
            label="Destination"
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value);
              setErrors((prev) => ({ ...prev, branchId: undefined }));
            }}
            placeholder={branches.length === 0 ? 'Loading properties…' : 'Select property'}
            options={branches.map((b) => ({
              value: String(b._id),
              label: b.address?.city ? `${b.name} (${b.address.city})` : b.name,
            }))}
            error={errors.branchId}
            data-testid="search-branch-select"
          />
        </div>

        <div className="lg:col-span-2">
          <Input
            label="Check-In"
            type="date"
            value={checkIn}
            onChange={(e) => {
              setCheckIn(e.target.value);
              setErrors((prev) => ({ ...prev, checkIn: undefined }));
            }}
            error={errors.checkIn}
            data-testid="search-checkin-input"
          />
        </div>

        <div className="lg:col-span-2">
          <Input
            label="Check-Out"
            type="date"
            value={checkOut}
            onChange={(e) => {
              setCheckOut(e.target.value);
              setErrors((prev) => ({ ...prev, checkOut: undefined }));
            }}
            error={errors.checkOut}
            data-testid="search-checkout-input"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 lg:col-span-3">
          <Select
            label="Adults"
            value={adults}
            onChange={(e) => setAdults(e.target.value)}
            options={[1, 2, 3, 4, 5, 6].map((n) => ({
              value: String(n),
              label: `${n} Adult${n > 1 ? 's' : ''}`,
            }))}
            error={errors.adults}
            data-testid="search-adults-select"
          />
          <Select
            label="Children"
            value={children}
            onChange={(e) => setChildren(e.target.value)}
            options={[0, 1, 2, 3, 4].map((n) => ({
              value: String(n),
              label: `${n} Child${n === 1 ? '' : 'ren'}`,
            }))}
            data-testid="search-children-select"
          />
        </div>

        <div className="lg:col-span-2 lg:pt-[26px]">
          <Button
            type="submit"
            size="md"
            className="h-[42px] w-full"
            leftIcon={<Search className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />}
            data-testid="search-availability-btn"
          >
            Search
          </Button>
        </div>
      </div>
    </form>
  );
}
