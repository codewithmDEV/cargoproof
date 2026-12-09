import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Eye,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  UserPlus,
  X,
} from 'lucide-react';
import axios from 'axios';
import api from '../api/axios';
import { BRAND } from '../config/brand';
import { useAuth } from '../context/AuthContext';

function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusMeta(status) {
  switch (status) {
    case 'pending':
      return { label: 'Pending', className: 'text-slate-600' };
    case 'assigned':
      return { label: 'Assigned', className: 'text-blue-700' };
    case 'picked_up':
      return { label: 'Picked up', className: 'text-blue-700' };
    case 'in_transit':
      return { label: 'In transit', className: 'text-indigo-700' };
    case 'delayed':
      return { label: 'Delayed', className: 'text-amber-700 font-semibold' };
    case 'issue':
      return { label: 'Issue', className: 'text-red-700 font-semibold' };
    case 'delivered':
      return { label: 'Delivered', className: 'text-emerald-700' };
    default:
      return { label: status, className: 'text-slate-600' };
  }
}

export default function AdminDashboard() {
  const { user, logout } = useAuth();

  const [section, setSection] = useState('shipments');
  const [shipments, setShipments] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [filterTab, setFilterTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    client_name: '',
    client_phone: '',
    client_email: '',
    pickup_address: '',
    dropoff_address: '',
    cargo_description: '',
    expected_pieces: '1',
    scheduled_eta: '',
  });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [showDriverModal, setShowDriverModal] = useState(false);
  const [driverForm, setDriverForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    password: '',
    role: 'driver',
    vehicle_info: '',
  });
  const [creatingDriver, setCreatingDriver] = useState(false);
  const [driverError, setDriverError] = useState('');

  const [selectedShipment, setSelectedShipment] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const [shipRes, drvRes] = await Promise.allSettled([
        api.get('/shipments/'),
        api.get('/auth/drivers'),
      ]);

      if (shipRes.status === 'fulfilled') {
        setShipments(shipRes.value.data.shipments || []);
      } else {
        const err = shipRes.reason;
        if (axios.isAxiosError(err) && !err.response) {
          setError('Cannot reach the backend server. Check that Flask is running.');
        } else {
          setError('Failed to load shipments.');
        }
      }

      if (drvRes.status === 'fulfilled') {
        setDrivers(drvRes.value.data.drivers || []);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const stats = useMemo(() => {
    const active = shipments.filter((s) => s.status !== 'delivered').length;
    const delayed = shipments.filter((s) => s.status === 'delayed' || s.status === 'issue').length;
    const unnotified = shipments.filter(
      (s) => (s.status === 'delayed' || s.status === 'issue') && !s.client_notified_at
    ).length;
    const delivered = shipments.filter((s) => s.status === 'delivered').length;
    const totalPieces = shipments.reduce((acc, s) => acc + (s.expected_pieces || 0), 0);
    return { active, delayed, unnotified, delivered, totalPieces };
  }, [shipments]);

  const filteredShipments = useMemo(() => {
    const base =
      section === 'delays'
        ? shipments.filter((s) => s.status === 'delayed' || s.status === 'issue')
        : shipments;

    return base.filter((s) => {
      if (section === 'shipments') {
        if (filterTab === 'pending' && s.status !== 'pending') return false;
        if (
          filterTab === 'active' &&
          !['assigned', 'picked_up', 'in_transit'].includes(s.status)
        ) {
          return false;
        }
        if (filterTab === 'delayed' && s.status !== 'delayed' && s.status !== 'issue') {
          return false;
        }
        if (filterTab === 'delivered' && s.status !== 'delivered') return false;
      }

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        s.tracking_code.toLowerCase().includes(q) ||
        s.client_name.toLowerCase().includes(q) ||
        s.dropoff_address.toLowerCase().includes(q) ||
        (s.driver_name || '').toLowerCase().includes(q) ||
        s.cargo_description.toLowerCase().includes(q)
      );
    });
  }, [shipments, section, filterTab, searchQuery]);

  const handleAssignDriver = async (shipmentId, driverIdValue) => {
    if (!driverIdValue) return;
    try {
      const res = await api.put(`/shipments/${shipmentId}/assign`, {
        driver_id: Number(driverIdValue),
      });
      setShipments((prev) =>
        prev.map((item) => (item.id === shipmentId ? res.data.shipment : item))
      );
    } catch (err) {
      setError(err.response?.data?.error || 'Could not assign driver.');
    }
  };

  const handleNotifyClient = async (shipmentId) => {
    try {
      const res = await api.post(`/shipments/${shipmentId}/notify-client`);
      setShipments((prev) =>
        prev.map((item) => (item.id === shipmentId ? res.data.shipment : item))
      );
      if (selectedShipment?.id === shipmentId) {
        setSelectedShipment((prev) => (prev ? { ...prev, ...res.data.shipment } : null));
      }
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Could not mark client as notified. Check the /notify-client endpoint.'
      );
    }
  };

  const handleInspect = async (shipment) => {
    setSelectedShipment(shipment);
    setConfirmDelete(false);
    setDetailLoading(true);
    try {
      const res = await api.get(`/shipments/${shipment.id}`);
      if (res.data?.shipment) {
        setSelectedShipment(res.data.shipment);
      }
    } catch {
      // Keep basic summary open if detail endpoint is unavailable
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDeleteShipment = async (shipmentId) => {
    setDeleting(true);
    try {
      await api.delete(`/shipments/${shipmentId}`);
      setShipments((prev) => prev.filter((item) => item.id !== shipmentId));
      setSelectedShipment(null);
      setConfirmDelete(false);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not delete shipment.');
    } finally {
      setDeleting(false);
    }
  };

  const handleCreateShipment = async (e) => {
    e.preventDefault();
    setCreateError('');
    setCreating(true);
    try {
      const payload = {
        client_name: createForm.client_name,
        client_phone: createForm.client_phone || null,
        client_email: createForm.client_email || null,
        pickup_address: createForm.pickup_address,
        dropoff_address: createForm.dropoff_address,
        cargo_description: createForm.cargo_description || 'General Cargo',
        expected_pieces: Number(createForm.expected_pieces) || 1,
      };
      if (createForm.scheduled_eta) {
        payload.scheduled_eta = new Date(createForm.scheduled_eta).toISOString();
      }
      const res = await api.post('/shipments/', payload);
      setShipments((prev) => [res.data.shipment, ...prev]);
      setShowCreateModal(false);
      setCreateForm({
        client_name: '',
        client_phone: '',
        client_email: '',
        pickup_address: '',
        dropoff_address: '',
        cargo_description: '',
        expected_pieces: '1',
        scheduled_eta: '',
      });
    } catch (err) {
      setCreateError(err.response?.data?.error || 'Could not create shipment.');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateDriver = async (e) => {
    e.preventDefault();
    setDriverError('');
    setCreatingDriver(true);
    try {
      const res = await api.post('/auth/register', {
        full_name: driverForm.full_name,
        phone: driverForm.phone,
        email: driverForm.email || null,
        password: driverForm.password,
        role: driverForm.role,
        vehicle_info: driverForm.vehicle_info || null,
      });
      if (res.data.user.role === 'driver') {
        setDrivers((prev) => [...prev, res.data.user]);
      }
      setShowDriverModal(false);
      setDriverForm({
        full_name: '',
        phone: '',
        email: '',
        password: '',
        role: 'driver',
        vehicle_info: '',
      });
    } catch (err) {
      setDriverError(err.response?.data?.error || 'Could not register team member.');
    } finally {
      setCreatingDriver(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center">
            <Truck className="w-4 h-4" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            {BRAND.productName}
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setSection('shipments')}
            className={`whitespace-nowrap shrink-0 py-1 cursor-pointer ${
              section === 'shipments'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Shipments
          </button>
          <button
            type="button"
            onClick={() => setSection('delays')}
            className={`whitespace-nowrap shrink-0 py-1 cursor-pointer ${
              section === 'delays'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Delay Alerts
          </button>
          <button
            type="button"
            onClick={() => setSection('drivers')}
            className={`whitespace-nowrap shrink-0 py-1 cursor-pointer ${
              section === 'drivers'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Drivers
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Shipment</span>
          </button>
          <button
            type="button"
            onClick={logout}
            title="Sign out"
            className="h-9 px-3 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      <main className="w-full max-w-7xl mx-auto px-6 lg:px-10 py-6 space-y-6 flex-1">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500">
              {BRAND.companyName} · Signed in as {user?.full_name || 'Operations'}
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
              {section === 'shipments'
                ? 'Dispatch & Accountability'
                : section === 'delays'
                ? 'Delay & Issue Queue'
                : 'Fleet Drivers'}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex md:hidden items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {['shipments', 'delays', 'drivers'].map((tabKey) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setSection(tabKey)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                    section === tabKey ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {tabKey}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <span className="text-xs text-slate-500">Active Shipments</span>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{stats.active}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <span className="text-xs text-slate-500">Delayed / Issues</span>
            <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
              {stats.delayed}
              {stats.unnotified > 0 && (
                <span className="text-xs font-medium text-red-700 ml-2">
                  ({stats.unnotified} unnotified)
                </span>
              )}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <span className="text-xs text-slate-500">Delivered</span>
            <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
              {stats.delivered}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <span className="text-xs text-slate-500">Total Cargo Pieces</span>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {stats.totalPieces}
            </p>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-4"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => loadData(true)}
              className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold hover:bg-red-100 whitespace-nowrap cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {section === 'drivers' ? (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Registered Drivers</h2>
                <p className="text-xs text-slate-500">
                  Add drivers here so they can sign in by phone and receive assigned jobs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDriverModal(true)}
                className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Team Member</span>
              </button>
            </div>

            {drivers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No drivers loaded yet. Add a driver above or verify the{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                  GET /api/auth/drivers
                </code>{' '}
                endpoint.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                      <th className="py-3 px-5 font-medium">Name</th>
                      <th className="py-3 px-4 font-medium">Phone</th>
                      <th className="py-3 px-4 font-medium">Vehicle</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {drivers.map((drv) => (
                      <tr key={drv.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-5 font-medium text-slate-900">{drv.full_name}</td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                          {drv.phone}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{drv.vehicle_info || '—'}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-medium ${
                              drv.is_active ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {drv.is_active ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {section === 'shipments' ? (
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
                  {[
                    ['all', 'All'],
                    ['pending', 'Pending'],
                    ['active', 'In Transit'],
                    ['delayed', 'Delayed'],
                    ['delivered', 'Delivered'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilterTab(key)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                        filterTab === key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm font-medium text-slate-700">
                  Shipments requiring proactive client communication
                </p>
              )}

              <div className="relative w-full lg:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search tracking code, client, driver..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {loading ? (
              <div className="p-6 space-y-3 animate-pulse">
                {[1, 2, 3, 4].map((row) => (
                  <div key={row} className="h-10 bg-slate-100 rounded" />
                ))}
              </div>
            ) : filteredShipments.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-slate-900">No matching shipments</p>
                <p className="text-xs text-slate-500 mt-1">
                  Create a new shipment or clear your active search/filter.
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="mt-4 h-9 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Create Shipment
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                      <th className="py-3 px-4 font-medium">Code</th>
                      <th className="py-3 px-4 font-medium">Client &amp; Route</th>
                      <th className="py-3 px-4 font-medium">Cargo</th>
                      <th className="py-3 px-4 font-medium text-right">Pieces</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium">Assigned Driver</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredShipments.map((s) => {
                      const statusMeta = getStatusMeta(s.status);
                      const needsClientCall =
                        (s.status === 'delayed' || s.status === 'issue') && !s.client_notified_at;

                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                            {s.tracking_code}
                          </td>
                          <td className="py-3 px-4 min-w-[200px]">
                            <div className="font-medium text-slate-900">{s.client_name}</div>
                            <div className="text-xs text-slate-500 truncate max-w-[260px]">
                              {s.pickup_address} → {s.dropoff_address}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-[200px] truncate">
                            {s.cargo_description}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                            {s.expected_pieces}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`text-xs ${statusMeta.className}`}>
                              {statusMeta.label}
                            </span>
                            {s.delay_reason && s.status !== 'delivered' && (
                              <div className="text-xs text-amber-700 truncate max-w-[180px]">
                                {s.delay_reason}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {s.status === 'delivered' ? (
                              <span className="text-xs text-slate-700">
                                {s.driver_name || 'Unassigned'}
                              </span>
                            ) : drivers.length > 0 ? (
                              <select
                                aria-label={`Assign driver for ${s.tracking_code}`}
                                value={s.driver_id ?? ''}
                                onChange={(e) => handleAssignDriver(s.id, e.target.value)}
                                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                              >
                                <option value="">Unassigned</option>
                                {drivers
                                  .filter((d) => d.is_active)
                                  .map((d) => (
                                    <option key={d.id} value={d.id}>
                                      {d.full_name}
                                    </option>
                                  ))}
                              </select>
                            ) : (
                              <span className="text-xs text-slate-600">
                                {s.driver_name || 'Unassigned'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {needsClientCall && (
                                <button
                                  type="button"
                                  onClick={() => handleNotifyClient(s.id)}
                                  className="h-8 px-2.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <BellRing className="w-3.5 h-3.5" />
                                  <span>Notify Client</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleInspect(s)}
                                className="h-8 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Inspect</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Create New Shipment</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateShipment} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Client name *
                  </label>
                  <input
                    required
                    value={createForm.client_name}
                    onChange={(e) => setCreateForm({ ...createForm, client_name: e.target.value })}
                    placeholder="e.g. Naivas Supermarket"
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Client phone
                  </label>
                  <input
                    type="tel"
                    value={createForm.client_phone}
                    onChange={(e) => setCreateForm({ ...createForm, client_phone: e.target.value })}
                    placeholder="0712 345 678"
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Pickup address *
                </label>
                <input
                  required
                  value={createForm.pickup_address}
                  onChange={(e) => setCreateForm({ ...createForm, pickup_address: e.target.value })}
                  placeholder="Mombasa Port Gate 4"
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Drop-off address *
                </label>
                <input
                  required
                  value={createForm.dropoff_address}
                  onChange={(e) => setCreateForm({ ...createForm, dropoff_address: e.target.value })}
                  placeholder="Nairobi CBD Warehouse"
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cargo description *
                  </label>
                  <input
                    required
                    value={createForm.cargo_description}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, cargo_description: e.target.value })
                    }
                    placeholder="50 bags of rice"
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Expected pieces
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={createForm.expected_pieces}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, expected_pieces: e.target.value })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Scheduled ETA (optional)
                </label>
                <input
                  type="datetime-local"
                  value={createForm.scheduled_eta}
                  onChange={(e) => setCreateForm({ ...createForm, scheduled_eta: e.target.value })}
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="h-10 px-4 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="h-10 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create Shipment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDriverModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Add Team Member</h2>
              <button
                type="button"
                onClick={() => setShowDriverModal(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {driverError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {driverError}
              </div>
            )}

            <form onSubmit={handleCreateDriver} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full name *</label>
                <input
                  required
                  value={driverForm.full_name}
                  onChange={(e) => setDriverForm({ ...driverForm, full_name: e.target.value })}
                  placeholder="Driver Ahmed"
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone *</label>
                  <input
                    required
                    type="tel"
                    value={driverForm.phone}
                    onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })}
                    placeholder="0798765432"
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={driverForm.role}
                    onChange={(e) => setDriverForm({ ...driverForm, role: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 px-2.5 text-sm bg-white"
                  >
                    <option value="driver">Driver</option>
                    <option value="dispatcher">Dispatcher</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Vehicle info (optional)
                </label>
                <input
                  value={driverForm.vehicle_info}
                  onChange={(e) => setDriverForm({ ...driverForm, vehicle_info: e.target.value })}
                  placeholder="Isuzu NPR - KDA 123A"
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Initial password *
                </label>
                <input
                  required
                  type="password"
                  value={driverForm.password}
                  onChange={(e) => setDriverForm({ ...driverForm, password: e.target.value })}
                  placeholder="Minimum 6 characters"
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDriverModal(false)}
                  className="h-10 px-4 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingDriver}
                  className="h-10 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {creatingDriver ? 'Saving...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedShipment && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-lg bg-white h-full border-l border-slate-200 p-6 overflow-y-auto space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <span className="font-mono text-xs font-semibold text-blue-700">
                  {selectedShipment.tracking_code}
                </span>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                  {selectedShipment.client_name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedShipment.pickup_address} → {selectedShipment.dropoff_address}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedShipment(null)}
                aria-label="Close drawer"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-xs text-slate-500 block">Cargo</span>
                <span className="font-medium text-slate-900">
                  {selectedShipment.cargo_description} ({selectedShipment.expected_pieces} pcs)
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Driver</span>
                <span className="font-medium text-slate-900">
                  {selectedShipment.driver_name || 'Unassigned'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Scheduled ETA</span>
                <span className="font-mono text-xs text-slate-800 tabular-nums">
                  {formatShortDate(selectedShipment.scheduled_eta)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Client Notification</span>
                <span className="text-xs font-medium text-slate-800">
                  {selectedShipment.client_notified_at
                    ? `Notified ${formatShortDate(selectedShipment.client_notified_at)}`
                    : 'Not notified'}
                </span>
              </div>
            </div>

            {(selectedShipment.status === 'delayed' || selectedShipment.status === 'issue') &&
              !selectedShipment.client_notified_at && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Client has not been notified of this delay</p>
                      <p className="mt-0.5">{selectedShipment.delay_reason}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNotifyClient(selectedShipment.id)}
                    className="px-3 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Mark Notified
                  </button>
                </div>
              )}

            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Proof Photos</h3>
              {detailLoading ? (
                <div className="h-20 bg-slate-100 rounded-xl animate-pulse" />
              ) : !selectedShipment.proofs || selectedShipment.proofs.length === 0 ? (
                <p className="text-xs text-slate-500">No proof photos uploaded yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {selectedShipment.proofs.map((proof) => (
                    <div
                      key={proof.id}
                      className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50"
                    >
                      <img
                        src={proof.photo_url}
                        alt={`${proof.proof_type} proof`}
                        referrerPolicy="no-referrer"
                        className="w-full h-36 object-cover bg-slate-200"
                      />
                      <div className="p-2.5 text-xs space-y-0.5">
                        <div className="flex items-center justify-between font-semibold text-slate-900 capitalize">
                          <span>{proof.proof_type}</span>
                          {proof.actual_pieces !== null && (
                            <span className="font-mono tabular-nums">{proof.actual_pieces} pcs</span>
                          )}
                        </div>
                        {proof.recipient_name && (
                          <p className="text-slate-600">Signed: {proof.recipient_name}</p>
                        )}
                        {proof.notes && <p className="text-slate-500">{proof.notes}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Audit Timeline</h3>
              {detailLoading ? (
                <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
              ) : !selectedShipment.events || selectedShipment.events.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Timeline details load when the <code className="font-mono">GET /shipments/:id</code>{' '}
                  endpoint is connected.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {selectedShipment.events.map((ev) => (
                    <li key={ev.id} className="p-3 text-xs flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                        <div>
                          <p className="font-medium text-slate-900">
                            {ev.to_status ? `Status → ${ev.to_status}` : ev.event_type}
                            {ev.actor_name ? ` · ${ev.actor_name}` : ''}
                          </p>
                          {ev.note && <p className="text-slate-600 mt-0.5">{ev.note}</p>}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {formatShortDate(ev.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {user?.role === 'admin' && (
              <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="h-9 px-3 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Shipment</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 w-full justify-between">
                    <span className="text-xs text-red-700 font-medium">
                      Permanently delete {selectedShipment.tracking_code}?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="h-8 px-3 rounded-md border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => handleDeleteShipment(selectedShipment.id)}
                        className="h-8 px-3 rounded-md bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                      >
                        {deleting ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}