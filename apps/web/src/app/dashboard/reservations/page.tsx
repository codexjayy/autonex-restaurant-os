'use client';

import * as React from 'react';
import {
  ReservationSource,
  ReservationStatus,
  WaitlistStatus,
  getReservationBadgeStyle,
  getWaitlistBadgeStyle,
} from '@autonex/shared';
import {
  Armchair,
  BellRing,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { Button, useToast } from '@autonex/ui';

interface ReservationItem {
  id: string;
  confirmationCode: string;
  guestName: string;
  guestPhoneMasked: string;
  guestPhone: string;
  guestEmail?: string;
  partySize: number;
  reservationDate: string;
  startTime: string;
  endTime: string;
  status: ReservationStatus;
  source: ReservationSource;
  tableId?: string;
  table?: {
    id: string;
    tableNumber: string;
    capacity: number;
    floorSection?: string;
  };
  specialRequests?: string;
}

interface WaitlistEntryItem {
  id: string;
  queuePosition: number;
  guestName: string;
  guestPhoneMasked: string;
  guestPhone: string;
  partySize: number;
  status: WaitlistStatus;
  estimatedWaitMinutes: number;
  preferredSection?: string;
  specialRequests?: string;
  createdAt: string;
}

interface RestaurantTableSummary {
  id: string;
  tableNumber: string;
  capacity: number;
  status: string;
  floorSection?: string;
}

// Initial mock state for immediate responsiveness and offline resilience
const INITIAL_TABLES: RestaurantTableSummary[] = [
  { id: 'tbl-1', tableNumber: 'T-01', capacity: 2, status: 'AVAILABLE', floorSection: 'AC Hall' },
  { id: 'tbl-2', tableNumber: 'T-02', capacity: 2, status: 'OCCUPIED', floorSection: 'AC Hall' },
  { id: 'tbl-3', tableNumber: 'T-03', capacity: 4, status: 'AVAILABLE', floorSection: 'AC Hall' },
  { id: 'tbl-4', tableNumber: 'T-04', capacity: 4, status: 'RESERVED', floorSection: 'AC Hall' },
  { id: 'tbl-5', tableNumber: 'T-05', capacity: 6, status: 'AVAILABLE', floorSection: 'Garden' },
  {
    id: 'tbl-6',
    tableNumber: 'T-06',
    capacity: 8,
    status: 'AVAILABLE',
    floorSection: 'Family Hall',
  },
];

const INITIAL_RESERVATIONS: ReservationItem[] = [
  {
    id: 'res-1',
    confirmationCode: 'RSV-D7K2',
    guestName: 'Arjun Mehta',
    guestPhone: '+919876543210',
    guestPhoneMasked: '+91XXXXXX3210',
    partySize: 4,
    reservationDate: new Date().toISOString().slice(0, 10),
    startTime: '19:30',
    endTime: '21:00',
    status: ReservationStatus.CONFIRMED,
    source: ReservationSource.PHONE,
    tableId: 'tbl-4',
    table: { id: 'tbl-4', tableNumber: 'T-04', capacity: 4, floorSection: 'AC Hall' },
    specialRequests: 'Window seat preferred. Celebrating birthday.',
  },
  {
    id: 'res-2',
    confirmationCode: 'RSV-N9P4',
    guestName: 'Neha Sharma',
    guestPhone: '+919811122334',
    guestPhoneMasked: '+91XXXXXX2334',
    partySize: 2,
    reservationDate: new Date().toISOString().slice(0, 10),
    startTime: '20:00',
    endTime: '21:15',
    status: ReservationStatus.PENDING,
    source: ReservationSource.WEBSITE,
    specialRequests: 'Quiet corner table for anniversary.',
  },
  {
    id: 'res-3',
    confirmationCode: 'RSV-B3X8',
    guestName: 'Rajesh Nair',
    guestPhone: '+919765432190',
    guestPhoneMasked: '+91XXXXXX2190',
    partySize: 6,
    reservationDate: new Date().toISOString().slice(0, 10),
    startTime: '20:30',
    endTime: '22:00',
    status: ReservationStatus.CONFIRMED,
    source: ReservationSource.POS,
    tableId: 'tbl-5',
    table: { id: 'tbl-5', tableNumber: 'T-05', capacity: 6, floorSection: 'Garden' },
  },
];

const INITIAL_WAITLIST: WaitlistEntryItem[] = [
  {
    id: 'wl-1',
    queuePosition: 1,
    guestName: 'Kunal Sen',
    guestPhone: '+919920192834',
    guestPhoneMasked: '+91XXXXXX2834',
    partySize: 4,
    status: WaitlistStatus.NOTIFIED,
    estimatedWaitMinutes: 5,
    preferredSection: 'AC Hall',
    specialRequests: 'High chair needed for child',
    createdAt: new Date(Date.now() - 15 * 60000).toISOString(),
  },
  {
    id: 'wl-2',
    queuePosition: 2,
    guestName: 'Priya Verma',
    guestPhone: '+919830192847',
    guestPhoneMasked: '+91XXXXXX2847',
    partySize: 2,
    status: WaitlistStatus.WAITING,
    estimatedWaitMinutes: 15,
    preferredSection: 'Any',
    createdAt: new Date(Date.now() - 8 * 60000).toISOString(),
  },
  {
    id: 'wl-3',
    queuePosition: 3,
    guestName: 'Amit Patel',
    guestPhone: '+919821039485',
    guestPhoneMasked: '+91XXXXXX9485',
    partySize: 6,
    status: WaitlistStatus.WAITING,
    estimatedWaitMinutes: 25,
    preferredSection: 'Family Hall',
    createdAt: new Date(Date.now() - 2 * 60000).toISOString(),
  },
];

export default function ReservationsDashboardPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = React.useState<'reservations' | 'waitlist'>('reservations');

  const [reservations, setReservations] = React.useState<ReservationItem[]>(INITIAL_RESERVATIONS);
  const [waitlist, setWaitlist] = React.useState<WaitlistEntryItem[]>(INITIAL_WAITLIST);
  const [tables] = React.useState<RestaurantTableSummary[]>(INITIAL_TABLES);

  // Filters
  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedStatus, setSelectedStatus] = React.useState<string>('ALL');
  const [selectedDate, setSelectedDate] = React.useState<string>(
    new Date().toISOString().slice(0, 10),
  );

  // Modals state
  const [showResModal, setShowResModal] = React.useState(false);
  const [showWlModal, setShowWlModal] = React.useState(false);
  const [showSeatModal, setShowSeatModal] = React.useState(false);
  const [seatingTarget, setSeatingTarget] = React.useState<{
    type: 'reservation' | 'waitlist';
    id: string;
    guestName: string;
    partySize: number;
    currentTableId?: string;
  } | null>(null);
  const [selectedTableForSeating, setSelectedTableForSeating] = React.useState('');

  // Form states
  const [newRes, setNewRes] = React.useState({
    guestName: '',
    guestPhone: '',
    guestEmail: '',
    partySize: 2,
    reservationDate: new Date().toISOString().slice(0, 10),
    startTime: '19:30',
    tableId: '',
    source: ReservationSource.PHONE,
    specialRequests: '',
  });

  const [newWl, setNewWl] = React.useState({
    guestName: '',
    guestPhone: '',
    partySize: 2,
    preferredSection: 'AC Hall',
    specialRequests: '',
  });

  // Filtered reservations
  const filteredReservations = React.useMemo(() => {
    return reservations.filter((r) => {
      const matchSearch =
        !searchQuery.trim() ||
        r.guestName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.confirmationCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.guestPhone.includes(searchQuery);

      const matchStatus = selectedStatus === 'ALL' || r.status === selectedStatus;
      const matchDate = !selectedDate || r.reservationDate === selectedDate;

      return matchSearch && matchStatus && matchDate;
    });
  }, [reservations, searchQuery, selectedStatus, selectedDate]);

  // Statistics
  const resStats = React.useMemo(() => {
    const todayList = reservations.filter((r) => r.reservationDate === selectedDate);
    const confirmed = todayList.filter((r) => r.status === ReservationStatus.CONFIRMED);
    const pending = todayList.filter((r) => r.status === ReservationStatus.PENDING);
    const seated = todayList.filter((r) => r.status === ReservationStatus.SEATED);
    const totalCovers = confirmed.reduce((acc, curr) => acc + curr.partySize, 0);

    return {
      total: todayList.length,
      confirmed: confirmed.length,
      pending: pending.length,
      seated: seated.length,
      totalCovers,
    };
  }, [reservations, selectedDate]);

  // Handlers for Reservations
  const handleCreateReservation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRes.guestName.trim() || !newRes.guestPhone.trim()) {
      toast.error('Guest name and phone number are required', 'Validation Error');
      return;
    }

    const assignedTable = tables.find((t) => t.id === newRes.tableId);
    const code = `RSV-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    const item: ReservationItem = {
      id: `res-${Date.now()}`,
      confirmationCode: code,
      guestName: newRes.guestName.trim(),
      guestPhone: newRes.guestPhone,
      guestPhoneMasked: `+91XXXXXX${newRes.guestPhone.slice(-4)}`,
      guestEmail: newRes.guestEmail || undefined,
      partySize: Number(newRes.partySize),
      reservationDate: newRes.reservationDate,
      startTime: newRes.startTime,
      endTime: '21:00',
      status: assignedTable ? ReservationStatus.CONFIRMED : ReservationStatus.PENDING,
      source: newRes.source,
      tableId: assignedTable?.id,
      table: assignedTable
        ? {
            id: assignedTable.id,
            tableNumber: assignedTable.tableNumber,
            capacity: assignedTable.capacity,
            floorSection: assignedTable.floorSection,
          }
        : undefined,
      specialRequests: newRes.specialRequests || undefined,
    };

    setReservations((prev) => [item, ...prev]);
    setShowResModal(false);
    toast.success(`Reservation ${code} confirmed for ${item.guestName}`, 'Booking Created');

    // Reset form
    setNewRes({
      guestName: '',
      guestPhone: '',
      guestEmail: '',
      partySize: 2,
      reservationDate: new Date().toISOString().slice(0, 10),
      startTime: '19:30',
      tableId: '',
      source: ReservationSource.PHONE,
      specialRequests: '',
    });
  };

  const handleConfirmReservation = (id: string) => {
    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: ReservationStatus.CONFIRMED } : r)),
    );
    toast.success('Reservation marked as Confirmed', 'Status Updated');
  };

  const handleCancelReservation = (id: string) => {
    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: ReservationStatus.CANCELLED } : r)),
    );
    toast.warning('Reservation has been cancelled', 'Cancelled');
  };

  const handleNoShow = (id: string) => {
    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: ReservationStatus.NO_SHOW } : r)),
    );
    toast.error('Guest marked as No-Show', 'No-Show');
  };

  const handleCompleteReservation = (id: string) => {
    setReservations((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: ReservationStatus.COMPLETED } : r)),
    );
    toast.success('Reservation completed', 'Dining Finished');
  };

  // Handlers for Waitlist
  const handleAddToWaitlist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWl.guestName.trim() || !newWl.guestPhone.trim()) {
      toast.error('Guest name and phone number are required', 'Validation Error');
      return;
    }

    const pos = waitlist.length + 1;
    const item: WaitlistEntryItem = {
      id: `wl-${Date.now()}`,
      queuePosition: pos,
      guestName: newWl.guestName.trim(),
      guestPhone: newWl.guestPhone,
      guestPhoneMasked: `+91XXXXXX${newWl.guestPhone.slice(-4)}`,
      partySize: Number(newWl.partySize),
      status: WaitlistStatus.WAITING,
      estimatedWaitMinutes: pos * 10,
      preferredSection: newWl.preferredSection,
      specialRequests: newWl.specialRequests || undefined,
      createdAt: new Date().toISOString(),
    };

    setWaitlist((prev) => [...prev, item]);
    setShowWlModal(false);
    toast.success(
      `${item.guestName} added to waitlist at Queue #${pos} (~${item.estimatedWaitMinutes}m wait)`,
      'Queue Updated',
    );

    setNewWl({
      guestName: '',
      guestPhone: '',
      partySize: 2,
      preferredSection: 'AC Hall',
      specialRequests: '',
    });
  };

  const handleNotifyWaitlist = (id: string) => {
    setWaitlist((prev) =>
      prev.map((w) => (w.id === id ? { ...w, status: WaitlistStatus.NOTIFIED } : w)),
    );
    toast.info('Table ready notification dispatched via WhatsApp/SMS', 'Guest Alerted');
  };

  const handleCancelWaitlist = (id: string) => {
    setWaitlist((prev) => {
      const filtered = prev.filter((w) => w.id !== id);
      return filtered.map((w, idx) => ({ ...w, queuePosition: idx + 1 }));
    });
    toast.warning('Party removed from waitlist queue', 'Waitlist Updated');
  };

  // Seating Modal Action
  const handleConfirmSeating = () => {
    if (!seatingTarget || !selectedTableForSeating) {
      toast.error('Please select an available table', 'Table Required');
      return;
    }

    const assignedTable = tables.find((t) => t.id === selectedTableForSeating);

    if (seatingTarget.type === 'reservation') {
      setReservations((prev) =>
        prev.map((r) =>
          r.id === seatingTarget.id
            ? {
                ...r,
                status: ReservationStatus.SEATED,
                tableId: assignedTable?.id,
                table: assignedTable
                  ? {
                      id: assignedTable.id,
                      tableNumber: assignedTable.tableNumber,
                      capacity: assignedTable.capacity,
                      floorSection: assignedTable.floorSection,
                    }
                  : undefined,
              }
            : r,
        ),
      );
      toast.success(
        `Seated ${seatingTarget.guestName} at Table ${assignedTable?.tableNumber}`,
        'Guest Seated',
      );
    } else {
      setWaitlist((prev) => {
        const remaining = prev.filter((w) => w.id !== seatingTarget.id);
        return remaining.map((w, idx) => ({ ...w, queuePosition: idx + 1 }));
      });
      toast.success(
        `Waitlist guest ${seatingTarget.guestName} seated at Table ${assignedTable?.tableNumber}`,
        'Party Seated',
      );
    }

    setShowSeatModal(false);
    setSeatingTarget(null);
    setSelectedTableForSeating('');
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] p-4 md:p-6 space-y-6 max-w-7xl mx-auto w-full">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black tracking-tight text-foreground">
              Reservations & Waitlist
            </h1>
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800">
              Floor Active
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Table bookings, guest arrival timeline, and real-time live queue management
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              toast.info('Refreshed floor reservations & waitlist queue', 'Synced');
            }}
            className="gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowWlModal(true)}
            className="gap-1.5 border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100"
          >
            <Users className="h-3.5 w-3.5" />+ Waitlist
          </Button>
          <Button
            size="sm"
            onClick={() => setShowResModal(true)}
            className="gap-1.5 bg-primary text-primary-foreground"
          >
            <Calendar className="h-3.5 w-3.5" />+ New Reservation
          </Button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-3 border-b border-border">
        <button
          onClick={() => setActiveTab('reservations')}
          className={`flex items-center gap-2 pb-3 px-1 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'reservations'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <CalendarDays className="h-4 w-4" />
          Table Bookings
          <span className="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-primary/10 text-primary">
            {reservations.length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('waitlist')}
          className={`flex items-center gap-2 pb-3 px-1 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'waitlist'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Clock className="h-4 w-4" />
          Live Waitlist Queue
          <span className="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-amber-100 text-amber-800 font-bold">
            {waitlist.length}
          </span>
        </button>
      </div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* TAB 1: RESERVATIONS */}
      {/* ─────────────────────────────────────────────────────────── */}
      {activeTab === 'reservations' && (
        <div className="space-y-6">
          {/* Metrics Overview */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-lg border border-border bg-card">
              <span className="text-xs text-muted-foreground font-medium">
                Today&apos;s Bookings
              </span>
              <div className="text-xl font-bold mt-1 text-foreground">{resStats.total}</div>
            </div>
            <div className="p-3.5 rounded-lg border border-border bg-card">
              <span className="text-xs text-muted-foreground font-medium">Confirmed Covers</span>
              <div className="text-xl font-bold mt-1 text-blue-600">
                {resStats.totalCovers} guests
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-border bg-card">
              <span className="text-xs text-muted-foreground font-medium">
                Pending Confirmation
              </span>
              <div className="text-xl font-bold mt-1 text-amber-600">{resStats.pending}</div>
            </div>
            <div className="p-3.5 rounded-lg border border-border bg-card">
              <span className="text-xs text-muted-foreground font-medium">Currently Seated</span>
              <div className="text-xl font-bold mt-1 text-emerald-600">{resStats.seated}</div>
            </div>
            <div className="p-3.5 rounded-lg border border-border bg-card">
              <span className="text-xs text-muted-foreground font-medium">Available Tables</span>
              <div className="text-xl font-bold mt-1 text-foreground">
                {tables.filter((t) => t.status === 'AVAILABLE').length}
              </div>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between bg-card p-3 rounded-lg border border-border">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px]">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search guest or code..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
              />

              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="ALL">All Statuses</option>
                <option value={ReservationStatus.CONFIRMED}>Confirmed</option>
                <option value={ReservationStatus.PENDING}>Pending</option>
                <option value={ReservationStatus.SEATED}>Seated</option>
                <option value={ReservationStatus.COMPLETED}>Completed</option>
                <option value={ReservationStatus.NO_SHOW}>No Show</option>
                <option value={ReservationStatus.CANCELLED}>Cancelled</option>
              </select>
            </div>

            <div className="text-xs text-muted-foreground self-end md:self-center">
              Showing {filteredReservations.length} reservation
              {filteredReservations.length === 1 ? '' : 's'}
            </div>
          </div>

          {/* Reservations List */}
          {filteredReservations.length === 0 ? (
            <div className="p-12 text-center border border-dashed rounded-lg bg-card">
              <Calendar className="h-10 w-10 text-muted-foreground mx-auto mb-2 opacity-50" />
              <h3 className="text-sm font-semibold text-foreground">No reservations found</h3>
              <p className="text-xs text-muted-foreground mt-1">
                There are no bookings matching the selected date or search filter.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowResModal(true)}
                className="mt-4 gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Booking
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredReservations.map((res) => {
                const badge = getReservationBadgeStyle(res.status);
                return (
                  <div
                    key={res.id}
                    className="border border-border rounded-lg bg-card p-4 flex flex-col justify-between hover:shadow-sm transition-shadow"
                  >
                    <div>
                      {/* Top Bar: Code & Status */}
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-muted text-foreground">
                          {res.confirmationCode}
                        </span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-semibold ${badge.bg} ${badge.text}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      {/* Guest Info */}
                      <h3 className="font-bold text-base text-foreground flex items-center justify-between">
                        {res.guestName}
                        <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          {res.partySize} Guests
                        </span>
                      </h3>

                      {/* Time & Table Info */}
                      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                        <div className="flex items-center gap-2">
                          <Clock className="h-3.5 w-3.5 text-primary" />
                          <span className="font-semibold text-foreground">
                            {res.startTime} - {res.endTime}
                          </span>
                          <span>({res.reservationDate})</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <Armchair className="h-3.5 w-3.5 text-muted-foreground" />
                          {res.table ? (
                            <span className="font-medium text-foreground">
                              Table {res.table.tableNumber} ({res.table.floorSection || 'Standard'})
                            </span>
                          ) : (
                            <span className="text-amber-600 italic">No table assigned</span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                          <span>{res.guestPhoneMasked}</span>
                        </div>
                      </div>

                      {/* Special Requests */}
                      {res.specialRequests && (
                        <div className="mt-3 p-2 rounded bg-muted/60 text-xs text-muted-foreground italic border-l-2 border-primary">
                          &ldquo;{res.specialRequests}&rdquo;
                        </div>
                      )}
                    </div>

                    {/* Action Bar */}
                    <div className="mt-4 pt-3 border-t border-border flex items-center justify-end gap-2">
                      {res.status === ReservationStatus.PENDING && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleCancelReservation(res.id)}
                            className="text-xs text-red-600 hover:text-red-700"
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => handleConfirmReservation(res.id)}
                            className="text-xs"
                          >
                            Confirm
                          </Button>
                        </>
                      )}

                      {res.status === ReservationStatus.CONFIRMED && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleNoShow(res.id)}
                            className="text-xs text-muted-foreground"
                          >
                            No-Show
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleCancelReservation(res.id)}
                            className="text-xs text-red-600"
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => {
                              setSeatingTarget({
                                type: 'reservation',
                                id: res.id,
                                guestName: res.guestName,
                                partySize: res.partySize,
                                currentTableId: res.tableId,
                              });
                              setSelectedTableForSeating(res.tableId || '');
                              setShowSeatModal(true);
                            }}
                            className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            Seat Guest
                          </Button>
                        </>
                      )}

                      {res.status === ReservationStatus.SEATED && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleCompleteReservation(res.id)}
                          className="text-xs gap-1 text-emerald-700 border-emerald-300"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Finished Dining
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* TAB 2: LIVE WAITLIST */}
      {/* ─────────────────────────────────────────────────────────── */}
      {activeTab === 'waitlist' && (
        <div className="space-y-6">
          {/* Waitlist Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-lg border border-border bg-card flex items-center justify-between">
              <div>
                <span className="text-xs text-muted-foreground font-medium">Parties in Queue</span>
                <div className="text-2xl font-black mt-1 text-foreground">{waitlist.length}</div>
              </div>
              <div className="h-10 w-10 rounded-full bg-amber-100 flex items-center justify-center text-amber-800">
                <Users className="h-5 w-5" />
              </div>
            </div>

            <div className="p-4 rounded-lg border border-border bg-card flex items-center justify-between">
              <div>
                <span className="text-xs text-muted-foreground font-medium">
                  Total Waiting Covers
                </span>
                <div className="text-2xl font-black mt-1 text-blue-600">
                  {waitlist.reduce((acc, curr) => acc + curr.partySize, 0)} guests
                </div>
              </div>
              <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-800">
                <UtensilsCrossed className="h-5 w-5" />
              </div>
            </div>

            <div className="p-4 rounded-lg border border-border bg-card flex items-center justify-between">
              <div>
                <span className="text-xs text-muted-foreground font-medium">
                  Est. Wait For Next Walk-In
                </span>
                <div className="text-2xl font-black mt-1 text-emerald-600">
                  ~{(waitlist.length + 1) * 10} mins
                </div>
              </div>
              <div className="h-10 w-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-800">
                <Clock className="h-5 w-5" />
              </div>
            </div>
          </div>

          {/* Waitlist Queue List */}
          {waitlist.length === 0 ? (
            <div className="p-12 text-center border border-dashed rounded-lg bg-card">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto mb-2 opacity-80" />
              <h3 className="text-sm font-semibold text-foreground">No guests in waitlist queue</h3>
              <p className="text-xs text-muted-foreground mt-1">
                All walk-in parties have been seated or the floor is clear.
              </p>
              <Button
                size="sm"
                onClick={() => setShowWlModal(true)}
                className="mt-4 gap-1.5 bg-primary text-primary-foreground"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Walk-in to Queue
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {waitlist.map((item) => {
                const badge = getWaitlistBadgeStyle(item.status);
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-lg border border-border bg-card flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4">
                      {/* Position Badge */}
                      <div className="h-12 w-12 rounded-lg bg-amber-500 text-white font-black text-xl flex flex-col items-center justify-center shadow-sm">
                        <span className="text-[10px] uppercase font-bold tracking-wider leading-none">
                          Queue
                        </span>
                        <span>#{item.queuePosition}</span>
                      </div>

                      {/* Details */}
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-base text-foreground">{item.guestName}</h3>
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full font-semibold ${badge.bg} ${badge.text}`}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1 text-foreground font-medium">
                            <Users className="h-3.5 w-3.5 text-muted-foreground" />
                            {item.partySize} Guests
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-primary" />
                            Est. Wait: ~{item.estimatedWaitMinutes} mins
                          </span>
                          <span className="flex items-center gap-1">
                            <Armchair className="h-3.5 w-3.5 text-muted-foreground" />
                            Pref: {item.preferredSection || 'Any'}
                          </span>
                          <span className="flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                            {item.guestPhoneMasked}
                          </span>
                        </div>

                        {item.specialRequests && (
                          <p className="text-xs text-muted-foreground italic mt-1.5">
                            Note: &ldquo;{item.specialRequests}&rdquo;
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 self-end md:self-center">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleNotifyWaitlist(item.id)}
                        className="gap-1.5 text-xs text-blue-700 border-blue-200 hover:bg-blue-50"
                      >
                        <BellRing className="h-3.5 w-3.5" />
                        Notify Ready
                      </Button>

                      <Button
                        size="sm"
                        onClick={() => {
                          setSeatingTarget({
                            type: 'waitlist',
                            id: item.id,
                            guestName: item.guestName,
                            partySize: item.partySize,
                          });
                          setSelectedTableForSeating('');
                          setShowSeatModal(true);
                        }}
                        className="gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Seat Party
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleCancelWaitlist(item.id)}
                        className="text-xs text-red-600 hover:bg-red-50"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* MODAL: CREATE RESERVATION */}
      {/* ─────────────────────────────────────────────────────────── */}
      {showResModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-4 border-b border-border bg-muted/40">
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <Calendar className="h-4 w-4 text-primary" />
                New Table Reservation
              </h2>
              <button
                onClick={() => setShowResModal(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateReservation} className="p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-foreground">Guest Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Vikram Sharma"
                    value={newRes.guestName}
                    onChange={(e) => setNewRes({ ...newRes, guestName: e.target.value })}
                    className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-foreground">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    placeholder="10-digit mobile"
                    value={newRes.guestPhone}
                    onChange={(e) => setNewRes({ ...newRes, guestPhone: e.target.value })}
                    className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-foreground">Party Size *</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    required
                    value={newRes.partySize}
                    onChange={(e) => setNewRes({ ...newRes, partySize: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-foreground">Date *</label>
                  <input
                    type="date"
                    required
                    value={newRes.reservationDate}
                    onChange={(e) => setNewRes({ ...newRes, reservationDate: e.target.value })}
                    className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-foreground">Start Time *</label>
                  <input
                    type="time"
                    required
                    value={newRes.startTime}
                    onChange={(e) => setNewRes({ ...newRes, startTime: e.target.value })}
                    className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-foreground">
                    Assign Table (Optional)
                  </label>
                  <select
                    value={newRes.tableId}
                    onChange={(e) => setNewRes({ ...newRes, tableId: e.target.value })}
                    className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="">Select Table Later</option>
                    {tables
                      .filter((t) => t.capacity >= newRes.partySize)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.tableNumber} ({t.capacity}p - {t.floorSection || 'Standard'}) -{' '}
                          {t.status}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-foreground">Source</label>
                  <select
                    value={newRes.source}
                    onChange={(e) =>
                      setNewRes({ ...newRes, source: e.target.value as ReservationSource })
                    }
                    className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value={ReservationSource.PHONE}>Phone Call</option>
                    <option value={ReservationSource.WALK_IN}>Walk-In</option>
                    <option value={ReservationSource.WEBSITE}>Website</option>
                    <option value={ReservationSource.POS}>POS Terminal</option>
                    <option value={ReservationSource.WHATSAPP}>WhatsApp</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground">
                  Special Requests / Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Birthday celebration, window seat, high-chair needed"
                  value={newRes.specialRequests}
                  onChange={(e) => setNewRes({ ...newRes, specialRequests: e.target.value })}
                  className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowResModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="bg-primary text-primary-foreground">
                  Confirm Booking
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* MODAL: ADD TO WAITLIST */}
      {/* ─────────────────────────────────────────────────────────── */}
      {showWlModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-md shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-4 border-b border-border bg-muted/40">
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <Users className="h-4 w-4 text-amber-600" />
                Add Walk-in Party to Waitlist
              </h2>
              <button
                onClick={() => setShowWlModal(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddToWaitlist} className="p-4 space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-foreground">Guest Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Kunal Sen"
                  value={newWl.guestName}
                  onChange={(e) => setNewWl({ ...newWl, guestName: e.target.value })}
                  className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-foreground">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    placeholder="10-digit mobile"
                    value={newWl.guestPhone}
                    onChange={(e) => setNewWl({ ...newWl, guestPhone: e.target.value })}
                    className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-foreground">Party Size *</label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    required
                    value={newWl.partySize}
                    onChange={(e) => setNewWl({ ...newWl, partySize: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground">Preferred Section</label>
                <select
                  value={newWl.preferredSection}
                  onChange={(e) => setNewWl({ ...newWl, preferredSection: e.target.value })}
                  className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="AC Hall">AC Hall</option>
                  <option value="Garden">Garden</option>
                  <option value="Family Hall">Family Hall</option>
                  <option value="Rooftop">Rooftop</option>
                  <option value="Any">First Available Table</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground">
                  Special Request / Notes
                </label>
                <input
                  type="text"
                  placeholder="e.g. Baby chair, corner preference"
                  value={newWl.specialRequests}
                  onChange={(e) => setNewWl({ ...newWl, specialRequests: e.target.value })}
                  className="w-full mt-1 px-3 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowWlModal(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="bg-amber-600 hover:bg-amber-700 text-white"
                >
                  Add to Queue
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* MODAL: SEAT GUEST AT TABLE */}
      {/* ─────────────────────────────────────────────────────────── */}
      {showSeatModal && seatingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-sm shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-4 border-b border-border bg-muted/40">
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-emerald-600" />
                Seat {seatingTarget.guestName}
              </h2>
              <button
                onClick={() => {
                  setShowSeatModal(false);
                  setSeatingTarget(null);
                }}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div className="p-3 rounded-lg bg-muted text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Guest:</span>
                  <span className="font-semibold text-foreground">{seatingTarget.guestName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Party Size:</span>
                  <span className="font-semibold text-foreground">
                    {seatingTarget.partySize} Guests
                  </span>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground">Select Table *</label>
                <select
                  value={selectedTableForSeating}
                  onChange={(e) => setSelectedTableForSeating(e.target.value)}
                  className="w-full mt-1 px-3 py-2 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="">-- Choose Table --</option>
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.tableNumber} (Capacity: {t.capacity}p, {t.floorSection || 'Standard'}) -{' '}
                      {t.status}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowSeatModal(false);
                    setSeatingTarget(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!selectedTableForSeating}
                  onClick={handleConfirmSeating}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  Confirm Seating
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
