import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, BookOpen, ChefHat, ShoppingBag, Sparkles } from 'lucide-react';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { Button, PageHeader, Tabs, toast } from '../../../shared/components/index.js';
import { reservationsApi } from '../../reservations/api/reservationsApi.js';
import { roomsApi } from '../../rooms/api/roomsApi.js';
import { servicesApi } from '../api/servicesApi.js';
import { useServicesSocket } from '../hooks/useServicesSocket.js';
import { CatalogueManagerTab } from '../components/CatalogueManagerTab.jsx';
import { DepartmentQueuesTab } from '../components/DepartmentQueuesTab.jsx';
import { ServiceMenuCart } from '../components/ServiceMenuCart.jsx';
import { StaffCreateRequestModal } from '../components/StaffCreateRequestModal.jsx';
import { WakeUpCallBoard } from '../components/WakeUpCallBoard.jsx';

export default function ServicesWorkspacePage() {
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.role);
  const permissions = useAuthStore((s) => s.permissions);
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchId = selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || undefined;

  const canManageCatalog =
    permissions.includes('services.manage') || ['Super Admin', 'Branch Manager'].includes(role);
  const canProcess =
    permissions.includes('services.write') || canManageCatalog || role === 'Service Staff';

  const [activeTab, setActiveTab] = useState('queues');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [newOrderOpen, setNewOrderOpen] = useState(false);

  useServicesSocket({ branchId, soundEnabled });

  const catalogQuery = useQuery({
    queryKey: ['service-catalogue', branchId],
    queryFn: () => servicesApi.listCatalog({ branchId }),
  });

  const requestsQuery = useQuery({
    queryKey: ['service-requests', branchId],
    queryFn: () => servicesApi.listRequests({ branchId, limit: 100 }),
  });

  const wakeUpQuery = useQuery({
    queryKey: ['wake-up-calls', branchId],
    queryFn: () => servicesApi.listWakeUpCalls({ branchId }),
  });

  const bookingsQuery = useQuery({
    queryKey: ['reservations-list', branchId, 'services'],
    queryFn: () => reservationsApi.listBookings({ branchId, limit: 50 }),
  });

  const roomsQuery = useQuery({
    queryKey: ['rooms-list', branchId, 'services'],
    queryFn: () => roomsApi.listRooms({ branchId, limit: 100 }),
  });

  const refreshAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['service-catalogue'] }),
      queryClient.invalidateQueries({ queryKey: ['service-requests'] }),
      queryClient.invalidateQueries({ queryKey: ['wake-up-calls'] }),
      queryClient.invalidateQueries({ queryKey: ['front-desk-dashboard'] }),
    ]);
  }, [queryClient]);

  const handleGenerateOccasions = async () => {
    try {
      const res = await servicesApi.generateOccasions({ branchId });
      toast.success(
        res.createdCount > 0
          ? `Prepared ${res.createdCount} pre-arrival celebration amenity request(s)`
          : 'All upcoming birthday/anniversary arrivals already have amenities queued'
      );
      await refreshAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to check special occasions');
    }
  };

  const catalog = useMemo(() => catalogQuery.data?.items || [], [catalogQuery.data]);
  const requests = useMemo(() => requestsQuery.data?.items || [], [requestsQuery.data]);
  const wakeUps = useMemo(() => wakeUpQuery.data?.items || [], [wakeUpQuery.data]);
  const bookings = useMemo(() => bookingsQuery.data?.items || [], [bookingsQuery.data]);
  const rooms = useMemo(() => roomsQuery.data?.items || [], [roomsQuery.data]);
  const activeBooking = bookings.find((b) => b.status === 'Checked-in') || bookings[0] || null;

  const tabs = useMemo(
    () => [
      {
        id: 'queues',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <ChefHat className="h-4 w-4" /> Department Queues
          </span>
        ),
        content: (
          <DepartmentQueuesTab
            requests={requests}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((s) => !s)}
            onOpenNewRequest={() => setNewOrderOpen(true)}
            isLoading={requestsQuery.isLoading}
            onRefresh={refreshAll}
          />
        ),
      },
      {
        id: 'wakeup',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <AlarmClock className="h-4 w-4" /> Wake-Up Calls
          </span>
        ),
        content: (
          <WakeUpCallBoard
            calls={wakeUps}
            rooms={rooms}
            branchId={branchId}
            canManage={canProcess}
            onRefresh={refreshAll}
          />
        ),
      },
      ...(canManageCatalog
        ? [
            {
              id: 'catalogue',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="h-4 w-4" /> Catalogue Manager
                </span>
              ),
              content: (
                <CatalogueManagerTab
                  catalog={catalog}
                  branchId={branchId}
                  canManage={canManageCatalog}
                  onRefresh={refreshAll}
                />
              ),
            },
          ]
        : []),
      {
        id: 'menu-preview',
        label: (
          <span className="inline-flex items-center gap-1.5">
            <ShoppingBag className="h-4 w-4" /> Guest Menu &amp; Cart
          </span>
        ),
        content: (
          <ServiceMenuCart
            catalog={catalog.filter((i) => i.isAvailable)}
            bookingId={activeBooking?._id || null}
            isInHouse={activeBooking?.status === 'Checked-in'}
            onOrderCreated={refreshAll}
          />
        ),
      },
    ],
    [
      activeBooking,
      branchId,
      canManageCatalog,
      canProcess,
      catalog,
      refreshAll,
      requests,
      requestsQuery.isLoading,
      rooms,
      soundEnabled,
      wakeUps,
    ]
  );

  return (
    <div className="space-y-6" data-testid="services-workspace">
      <PageHeader
        eyebrow="Hospitality & Concierge"
        title="Guest Services & Room Service"
        subtitle="Coordinate dining, spa, laundry, chauffeur transfers, pre-arrival celebrations, and wake-up calls."
        actions={
          canProcess && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleGenerateOccasions}
              data-testid="svc-occasions-btn"
            >
              <Sparkles className="h-3.5 w-3.5 text-gold" /> Check Pre-Arrival Occasions
            </Button>
          )
        }
      />

      <Tabs tabs={tabs} activeId={activeTab} onChange={setActiveTab} />

      <StaffCreateRequestModal
        open={newOrderOpen}
        onClose={() => setNewOrderOpen(false)}
        bookings={bookings}
        rooms={rooms}
        catalog={catalog.filter((c) => c.isAvailable)}
        onCreated={refreshAll}
      />
    </div>
  );
}
