import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Badge, PageHeader, Tabs } from '../../../shared/components/index.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { roomsApi } from '../api/roomsApi.js';
import { AvailabilityCheckerPanel } from '../components/AvailabilityCheckerPanel.jsx';
import { LiveRoomRackView } from '../components/LiveRoomRackView.jsx';
import { RoomsInventoryView } from '../components/RoomsInventoryView.jsx';
import { RoomTypesGridView } from '../components/RoomTypesGridView.jsx';

export default function RoomsWorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get('view') || 'rack';

  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const user = useAuthStore((s) => s.user);

  const fallbackBranchId =
    selectedBranchId || user?.branches?.[0]?._id || user?.branches?.[0] || null;

  const { data: rackMeta } = useQuery({
    queryKey: ['room-rack', fallbackBranchId || 'default'],
    queryFn: () => roomsApi.getRoomRack({ branchId: fallbackBranchId || undefined }),
  });

  const resolvedBranchId = rackMeta?.branchId || fallbackBranchId;
  const branchName = rackMeta?.branch?.name || null;
  const currency = rackMeta?.branch?.currency || 'USD';
  const roomTypes = rackMeta?.roomTypes || [];

  const handleTabChange = (nextId) => {
    setSearchParams({ view: nextId }, { replace: true });
  };

  const tabs = [
    {
      id: 'rack',
      label: 'Live Room Rack',
      content: <LiveRoomRackView branchId={resolvedBranchId} />,
    },
    {
      id: 'inventory',
      label: 'Rooms Inventory',
      content: <RoomsInventoryView branchId={resolvedBranchId} roomTypes={roomTypes} />,
    },
    {
      id: 'types',
      label: 'Room Categories',
      content: <RoomTypesGridView branchId={resolvedBranchId} currency={currency} />,
    },
    {
      id: 'availability',
      label: 'Availability Checker',
      content: <AvailabilityCheckerPanel branchId={resolvedBranchId} currency={currency} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Property Operations"
        title="Rooms & Live Room Rack"
        subtitle="Real-time floor status board, suite inventory, room categories, and date-range availability."
        actions={
          branchName ? (
            <Badge variant="gold">
              {branchName} {rackMeta?.branch?.code ? `(${rackMeta.branch.code})` : ''}
            </Badge>
          ) : null
        }
      />

      <Tabs tabs={tabs} activeId={activeView} onChange={handleTabChange} />
    </div>
  );
}
