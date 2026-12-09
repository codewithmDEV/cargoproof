import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  LogOut,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Truck,
  X,
} from 'lucide-react';
import axios from 'axios';
import api from '../api/axios';
import { BRAND } from '../config/brand';
import { useAuth } from '../context/AuthContext';

const DELAY_PRESETS = [
  'Heavy traffic',
  'Port or warehouse queue',
  'Vehicle mechanical issue',
  'Client unavailable at drop-off',
];

function formatDateTime(iso) {
  if (!iso) return 'No ETA set';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusDisplay(status) {
  switch (status) {
    case 'pending':
      return { label: 'Pending', colorClass: 'text-slate-600' };
    case 'assigned':
      return { label: 'Assigned', colorClass: 'text-blue-700' };
    case 'picked_up':
      return { label: 'Picked up', colorClass: 'text-blue-700' };
    case 'in_transit':
      return { label: 'In transit', colorClass: 'text-indigo-700' };
    case 'delayed':
      return { label: 'Delayed', colorClass: 'text-amber-700' };
    case 'issue':
      return { label: 'Issue reported', colorClass: 'text-red-700' };
    case 'delivered':
      return { label: 'Delivered', colorClass: 'text-emerald-700' };
    default:
      return { label: status, colorClass: 'text-slate-600' };
  }
}

async function compressImage(file, maxDim = 1280, quality = 0.75) {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    );
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export default function DriverDashboard() {
  const { user, logout } = useAuth();
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('active');
  const [busyId, setBusyId] = useState(null);

  const [issueShipment, setIssueShipment] = useState(null);
  const [issueStatus, setIssueStatus] = useState('delayed');
  const [issueNote, setIssueNote] = useState('');
  const [revisedEta, setRevisedEta] = useState('');
  const [issueSubmitting, setIssueSubmitting] = useState(false);
  const [issueError, setIssueError] = useState('');

  const [proofShipment, setProofShipment] = useState(null);
  const [proofType, setProofType] = useState('delivery');
  const [proofFile, setProofFile] = useState(null);
  const [actualPieces, setActualPieces] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [proofNotes, setProofNotes] = useState('');
  const [proofSubmitting, setProofSubmitting] = useState(false);
  const [proofError, setProofError] = useState('');

  const fetchShipments = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const res = await api.get('/shipments/');
      setShipments(res.data.shipments || []);
    } catch (err) {
      if (axios.isAxiosError(err) && !err.response) {
        setError('Unable to reach the server. Check your mobile data or backend connection.');
      } else {
        setError('Could not load assigned jobs.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchShipments(false);
  }, [fetchShipments]);

  const activeJobs = useMemo(
    () => shipments.filter((s) => s.status !== 'delivered'),
    [shipments]
  );
  const completedJobs = useMemo(
    () => shipments.filter((s) => s.status === 'delivered'),
    [shipments]
  );
  const visibleJobs = tab === 'active' ? activeJobs : completedJobs;

  const handleStatusStep = async (shipment, nextStatus) => {
    setBusyId(shipment.id);
    setError('');
    try {
      const res = await api.put(`/shipments/${shipment.id}/status`, {
        status: nextStatus,
      });
      setShipments((prev) =>
        prev.map((item) => (item.id === shipment.id ? res.data.shipment : item))
      );
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update job status.');
    } finally {
      setBusyId(null);
    }
  };

  const openIssueModal = (shipment) => {
    setIssueShipment(shipment);
    setIssueStatus('delayed');
    setIssueNote('');
    setRevisedEta('');
    setIssueError('');
  };

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    if (!issueShipment) return;
    if (!issueNote.trim()) {
      setIssueError('Please select or enter a reason before submitting.');
      return;
    }

    setIssueSubmitting(true);
    setIssueError('');
    try {
      const payload = {
        status: issueStatus,
        note: issueNote.trim(),
      };
      if (issueStatus === 'delayed' && revisedEta) {
        payload.revised_eta = new Date(revisedEta).toISOString();
      }
      const res = await api.put(`/shipments/${issueShipment.id}/status`, payload);
      setShipments((prev) =>
        prev.map((item) => (item.id === issueShipment.id ? res.data.shipment : item))
      );
      setIssueShipment(null);
    } catch (err) {
      setIssueError(err.response?.data?.error || 'Could not report issue.');
    } finally {
      setIssueSubmitting(false);
    }
  };

  const openProofModal = (shipment, defaultType) => {
    setProofShipment(shipment);
    setProofType(defaultType);
    setProofFile(null);
    setActualPieces(String(shipment.expected_pieces));
    setRecipientName('');
    setProofNotes('');
    setProofError('');
  };

  const handleProofSubmit = async (e) => {
    e.preventDefault();
    if (!proofShipment) return;
    if (!proofFile) {
      setProofError('Take or select a photo to upload.');
      return;
    }

    setProofSubmitting(true);
    setProofError('');
    try {
      const optimizedPhoto = await compressImage(proofFile);
      const formData = new FormData();
      formData.append('photo', optimizedPhoto);
      formData.append('proof_type', proofType);
      if (actualPieces) formData.append('actual_pieces', actualPieces);
      if (recipientName.trim()) formData.append('recipient_name', recipientName.trim());
      if (proofNotes.trim()) formData.append('notes', proofNotes.trim());

      await api.post(`/shipments/${proofShipment.id}/proof`, formData);

      if (proofType === 'delivery' && proofShipment.status !== 'delivered') {
        const res = await api.put(`/shipments/${proofShipment.id}/status`, {
          status: 'delivered',
          note: 'Delivered with photo proof',
        });
        setShipments((prev) =>
          prev.map((item) => (item.id === proofShipment.id ? res.data.shipment : item))
        );
      } else {
        await fetchShipments(true);
      }
      setProofShipment(null);
    } catch (err) {
      setProofError(
        err.response?.data?.error ||
          'Upload failed. Ensure the /proof endpoint is enabled on the server.'
      );
    } finally {
      setProofSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4" />
          </div>
          <span className="font-bold text-slate-900 truncate">{BRAND.productName}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fetchShipments(true)}
            disabled={refreshing}
            aria-label="Refresh jobs"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={logout}
            className="min-h-[40px] px-3 flex items-center gap-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="w-full max-w-5xl mx-auto px-4 py-5 lg:px-8 lg:py-8 flex-1">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs text-slate-500">
              {BRAND.companyName}
              {user?.vehicle_info ? ` · ${user.vehicle_info}` : ''}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
              {user?.full_name || 'Driver Dispatch'}
            </h1>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-xl self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setTab('active')}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-medium whitespace-nowrap cursor-pointer ${
                tab === 'active'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Active ({activeJobs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('completed')}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-medium whitespace-nowrap cursor-pointer ${
                tab === 'completed'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Completed ({completedJobs.length})
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-center justify-between gap-3 text-sm text-red-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => fetchShipments(true)}
              className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 animate-pulse"
              >
                <div className="h-4 w-1/3 bg-slate-200 rounded" />
                <div className="h-5 w-2/3 bg-slate-200 rounded" />
                <div className="h-12 w-full bg-slate-100 rounded-xl" />
              </div>
            ))}
          </div>
        ) : visibleJobs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
            <Package className="w-8 h-8 text-slate-400 mx-auto mb-3" />
            <h2 className="text-base font-semibold text-slate-900">
              {tab === 'active' ? 'No active shipments assigned' : 'No completed deliveries yet'}
            </h2>
            <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
              {tab === 'active'
                ? 'When dispatch assigns a shipment to you, it will appear here with pickup and drop-off instructions.'
                : 'Shipments you mark delivered with proof will move here.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleJobs.map((shipment) => {
              const statusInfo = getStatusDisplay(shipment.status);
              const isBusy = busyId === shipment.id;

              return (
                <article
                  key={shipment.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-slate-500 min-w-0 truncate">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {shipment.tracking_code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{shipment.expected_pieces} pcs</span>
                      </div>
                      <span className={`font-semibold whitespace-nowrap ${statusInfo.colorClass}`}>
                        {statusInfo.label}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900 leading-snug">
                          {shipment.client_name}
                        </h2>
                        <p className="text-sm text-slate-600 mt-0.5">{shipment.cargo_description}</p>
                      </div>
                      {shipment.client_phone && (
                        <a
                          href={`tel:${shipment.client_phone}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0"
                          aria-label={`Call ${shipment.client_name}`}
                        >
                          <Phone className="w-4 h-4" />
                        </a>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 space-y-2 text-sm">
                      <div className="flex items-start gap-2.5">
                        <MapPin className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <span className="text-xs text-slate-500 block">Pickup</span>
                          <span className="text-slate-900 font-medium break-words">
                            {shipment.pickup_address}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <ArrowRight className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <span className="text-xs text-slate-500 block">Drop-off</span>
                          <span className="text-slate-900 font-medium break-words">
                            {shipment.dropoff_address}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 pt-1 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          ETA: {formatDateTime(shipment.revised_eta || shipment.scheduled_eta)}
                        </span>
                      </div>
                    </div>

                    {shipment.delay_reason && shipment.status !== 'delivered' && (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        <span className="font-semibold">Delay reason:</span> {shipment.delay_reason}
                      </div>
                    )}
                  </div>

                  {shipment.status !== 'delivered' ? (
                    <div className="pt-2 space-y-2.5">
                      {(shipment.status === 'assigned' || shipment.status === 'pending') && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusStep(shipment, 'picked_up')}
                          className="w-full h-12 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                        >
                          {isBusy ? 'Updating...' : 'Confirm Pickup'}
                        </button>
                      )}

                      {shipment.status === 'picked_up' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusStep(shipment, 'in_transit')}
                          className="w-full h-12 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                        >
                          {isBusy ? 'Updating...' : 'Start Transit'}
                        </button>
                      )}

                      {(shipment.status === 'in_transit' ||
                        shipment.status === 'delayed' ||
                        shipment.status === 'issue') && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openProofModal(shipment, 'delivery')}
                          className="w-full h-12 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Upload POD &amp; Mark Delivered</span>
                        </button>
                      )}

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            openProofModal(
                              shipment,
                              shipment.status === 'assigned' ? 'pickup' : 'delivery'
                            )
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Camera className="w-4 h-4 text-slate-600" />
                          <span>Add Photo</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openIssueModal(shipment)}
                          className="min-h-[44px] px-3 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 text-amber-900 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <AlertTriangle className="w-4 h-4 text-amber-700" />
                          <span>Report Delay</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-emerald-700 font-medium">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Delivered
                      </span>
                      <span className="text-slate-500 font-normal tabular-nums">
                        {formatDateTime(shipment.delivered_at)}
                      </span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>

      {issueShipment && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 border border-slate-200">
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Report Delay or Issue</h2>
                <p className="text-xs text-slate-500 font-mono">{issueShipment.tracking_code}</p>
              </div>
              <button
                type="button"
                onClick={() => setIssueShipment(null)}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {issueError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {issueError}
              </div>
            )}

            <form onSubmit={handleIssueSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setIssueStatus('delayed')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer ${
                    issueStatus === 'delayed'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Delayed
                </button>
                <button
                  type="button"
                  onClick={() => setIssueStatus('issue')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer ${
                    issueStatus === 'issue'
                      ? 'bg-white text-red-700 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Cargo / Route Issue
                </button>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-2">Quick reason</span>
                <div className="flex flex-wrap gap-2">
                  {DELAY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setIssueNote(preset)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                        issueNote === preset
                          ? 'bg-blue-50 border-blue-600 text-blue-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="issue-note" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Details for dispatch &amp; client
                </label>
                <textarea
                  id="issue-note"
                  rows={3}
                  required
                  value={issueNote}
                  onChange={(e) => setIssueNote(e.target.value)}
                  placeholder="Describe what happened and current location..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {issueStatus === 'delayed' && (
                <div>
                  <label htmlFor="revised-eta" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Revised ETA (optional)
                  </label>
                  <input
                    id="revised-eta"
                    type="datetime-local"
                    value={revisedEta}
                    onChange={(e) => setRevisedEta(e.target.value)}
                    className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={issueSubmitting}
                className="w-full h-12 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {issueSubmitting ? 'Submitting...' : 'Send Update to Dispatch'}
              </button>
            </form>
          </div>
        </div>
      )}

      {proofShipment && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Upload Photo Proof</h2>
                <p className="text-xs text-slate-500 font-mono">
                  {proofShipment.tracking_code} · {proofShipment.client_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProofShipment(null)}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {proofError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {proofError}
              </div>
            )}

            <form onSubmit={handleProofSubmit} className="space-y-4">
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                {['pickup', 'delivery', 'issue'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setProofType(type)}
                    className={`min-h-[40px] rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                      proofType === type
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>

              <label
                htmlFor="proof-photo"
                className="flex flex-col items-center justify-center gap-2 border border-dashed border-slate-300 rounded-xl p-5 bg-slate-50 hover:bg-slate-100/70 cursor-pointer"
              >
                <Camera className="w-6 h-6 text-blue-700" />
                <span className="text-sm font-medium text-slate-800 text-center">
                  {proofFile ? proofFile.name : 'Tap to take photo or choose image'}
                </span>
                <span className="text-xs text-slate-500">
                  JPG or PNG showing cargo &amp; condition
                </span>
                <input
                  id="proof-photo"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  className="sr-only"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="actual-pieces" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Pieces counted
                  </label>
                  <input
                    id="actual-pieces"
                    type="number"
                    min={0}
                    value={actualPieces}
                    onChange={(e) => setActualPieces(e.target.value)}
                    className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="recipient-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Recipient name
                  </label>
                  <input
                    id="recipient-name"
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Signed / received by"
                    className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="proof-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Notes (optional)
                </label>
                <input
                  id="proof-notes"
                  type="text"
                  value={proofNotes}
                  onChange={(e) => setProofNotes(e.target.value)}
                  placeholder="Any shortage, damage, or drop-off note"
                  className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={proofSubmitting}
                className="w-full h-12 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {proofSubmitting
                  ? 'Uploading photo...'
                  : proofType === 'delivery'
                  ? 'Submit POD & Complete Delivery'
                  : 'Upload Proof Photo'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}