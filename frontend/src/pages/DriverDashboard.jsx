import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  LogOut,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Trash2,
  Truck,
  X,
  ZoomIn,
  ZoomOut,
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
      return { label: 'Pending', colorClass: 'text-slate-600 dark:text-slate-400' };
    case 'assigned':
      return { label: 'Assigned', colorClass: 'text-blue-700 dark:text-blue-400' };
    case 'picked_up':
      return { label: 'Picked up', colorClass: 'text-blue-700 dark:text-blue-400' };
    case 'in_transit':
      return { label: 'In transit', colorClass: 'text-indigo-700 dark:text-indigo-400' };
    case 'delayed':
      return { label: 'Delayed', colorClass: 'text-amber-700 dark:text-amber-400' };
    case 'issue':
      return { label: 'Issue reported', colorClass: 'text-red-700 dark:text-red-400' };
    case 'delivered':
      return { label: 'Delivered', colorClass: 'text-emerald-700 dark:text-emerald-400' };
    default:
      return { label: status || 'Pending', colorClass: 'text-slate-600 dark:text-slate-400' };
  }
}

async function compressImage(file, maxDim = 1280, quality = 0.78) {
  if (!file.type.startsWith('image/')) return file;
  let bitmap = null;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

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
  } finally {
    bitmap?.close();
  }
}

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const PREVIEW_ZOOM_STEPS = [1, 2, 3];

function getPreviewZoomClass(zoom) {
  switch (zoom) {
    case 1:
      return 'max-h-[75vh] w-auto object-contain mx-auto';
    case 2:
      return 'w-[200%] max-w-none h-auto';
    case 3:
      return 'w-[300%] max-w-none h-auto';
    default:
      return 'max-h-[75vh] w-auto object-contain mx-auto';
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
  const [zoomPreviewOpen, setZoomPreviewOpen] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(1);

  const proofPreviewUrl = useMemo(() => {
    if (!proofFile) return null;
    return URL.createObjectURL(proofFile);
  }, [proofFile]);

  useEffect(() => {
    return () => {
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    };
  }, [proofPreviewUrl]);

  const fetchShipments = useCallback(async (mode = 'initial') => {
    if (mode === 'refresh') setRefreshing(true);
    else if (mode === 'initial') setLoading(true);
    if (mode !== 'silent') setError('');

    try {
      const res = await api.get('/shipments/');
      setShipments(res.data.shipments || []);
    } catch (err) {
      if (mode !== 'silent') {
        if (axios.isAxiosError(err) && !err.response) {
          setError('Unable to reach the server. Check your mobile data or connection.');
        } else {
          setError('Could not load assigned jobs.');
        }
      }
    } finally {
      if (mode === 'initial') setLoading(false);
      if (mode === 'refresh') setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchShipments('initial');
    const timer = window.setInterval(() => {
      void fetchShipments('silent');
    }, 20000);
    return () => window.clearInterval(timer);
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
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.error || 'Failed to update job status.');
      } else {
        setError('Failed to update job status.');
      }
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
      const res = await api.put(
        `/shipments/${issueShipment.id}/status`,
        payload
      );
      setShipments((prev) =>
        prev.map((item) => (item.id === issueShipment.id ? res.data.shipment : item))
      );
      setIssueShipment(null);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setIssueError(err.response?.data?.error || 'Could not report issue.');
      } else {
        setIssueError('Could not report issue.');
      }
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

  const handlePhotoPick = (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProofError('Please choose a valid photo file (JPG, PNG, or HEIC).');
      return;
    }
    setProofError('');
    setProofFile(file);
  };

  const handleProofSubmit = async (e) => {
    e.preventDefault();
    if (!proofShipment) return;
    if (!proofFile) {
      setProofError('Take or choose a photo before submitting.');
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
        const res = await api.put(
          `/shipments/${proofShipment.id}/status`,
          { status: 'delivered', note: 'Delivered with photo proof' }
        );
        setShipments((prev) =>
          prev.map((item) => (item.id === proofShipment.id ? res.data.shipment : item))
        );
      } else {
        await fetchShipments('refresh');
      }
      setProofShipment(null);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setProofError(
          err.response?.data?.error ||
            'Photo upload failed. Please check your connection and try again.'
        );
      } else {
        setProofError('Photo upload failed. Please try again.');
      }
    } finally {
      setProofSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9] dark:bg-[#070b12] text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      {/* Compact Sticky App Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white dark:bg-[#0d131f] border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-700 dark:bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4" />
          </div>
          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">{BRAND.productName}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchShipments('refresh')}
            disabled={refreshing}
            aria-label="Refresh jobs"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={logout}
            className="min-h-[40px] px-3 flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="w-full max-w-5xl mx-auto px-4 py-5 lg:px-8 lg:py-8 flex-1">
        {/* Driver Identity & Segmented Switch */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {BRAND.companyName}
              {user?.vehicle_info ? ` · ${user.vehicle_info}` : ''}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              {user?.full_name || 'Driver Dispatch'}
            </h1>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-200/70 dark:bg-[#131b2b] rounded-xl self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setTab('active')}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'active'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Active ({activeJobs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('completed')}
              className={`min-h-[40px] px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'completed'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Completed ({completedJobs.length})
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 flex items-center justify-between gap-3 text-sm text-red-700 dark:text-red-300">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void fetchShipments('refresh')}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#131b2b] border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 whitespace-nowrap cursor-pointer"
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
                className="bg-white dark:bg-[#0d131f] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 animate-pulse"
              >
                <div className="h-4 w-1/3 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-5 w-2/3 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-12 w-full bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
              </div>
            ))}
          </div>
        ) : visibleJobs.length === 0 ? (
          <div className="bg-white dark:bg-[#0d131f] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
            <Package className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto mb-3" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {tab === 'active' ? 'No active shipments assigned' : 'No completed deliveries yet'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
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
                  className="bg-white dark:bg-[#0d131f] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 min-w-0 truncate">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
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
                        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug">
                          {shipment.client_name}
                        </h2>
                        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                          {shipment.cargo_description}
                        </p>
                      </div>
                      {shipment.client_phone && (
                        <a
                          href={`tel:${shipment.client_phone}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                          aria-label={`Call ${shipment.client_name}`}
                        >
                          <Phone className="w-4 h-4" />
                        </a>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-sm">
                      <div className="flex items-start gap-2.5">
                        <MapPin className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <span className="text-xs text-slate-500 dark:text-slate-400 block">Pickup</span>
                          <span className="text-slate-900 dark:text-slate-100 font-medium break-words">
                            {shipment.pickup_address}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <ArrowRight className="w-4 h-4 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <span className="text-xs text-slate-500 dark:text-slate-400 block">Drop-off</span>
                          <span className="text-slate-900 dark:text-slate-100 font-medium break-words">
                            {shipment.dropoff_address}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                        <span>
                          ETA: {formatDateTime(shipment.revised_eta || shipment.scheduled_eta)}
                        </span>
                      </div>
                    </div>

                    {shipment.delay_reason && shipment.status !== 'delivered' && (
                      <div className="mt-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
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
                          onClick={() => void handleStatusStep(shipment, 'picked_up')}
                          className="w-full h-12 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                        >
                          {isBusy ? 'Updating...' : 'Confirm Pickup'}
                        </button>
                      )}

                      {shipment.status === 'picked_up' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusStep(shipment, 'in_transit')}
                          className="w-full h-12 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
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
                          className="w-full h-12 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Upload POD &amp; Mark Delivered</span>
                        </button>
                      )}

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            openProofModal(
                              shipment,
                              shipment.status === 'pending' || shipment.status === 'assigned'
                                ? 'pickup'
                                : shipment.status === 'issue' || shipment.status === 'delayed'
                                ? 'issue'
                                : 'delivery'
                            )
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131b2b] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Camera className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                          <span>Add Photo</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openIssueModal(shipment)}
                          className="min-h-[44px] px-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100/70 dark:hover:bg-amber-900/50 disabled:opacity-60 text-amber-900 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                          <span>Report Delay</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Delivered
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 font-normal tabular-nums">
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

      {/* Delay / Issue Bottom Sheet */}
      {issueShipment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#0d131f] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800">
            <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Report Delay or Issue
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {issueShipment.tracking_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIssueShipment(null)}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {issueError && (
              <div className="mb-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {issueError}
              </div>
            )}

            <form onSubmit={handleIssueSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-[#131b2b] rounded-xl">
                <button
                  type="button"
                  onClick={() => setIssueStatus('delayed')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    issueStatus === 'delayed'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Delayed
                </button>
                <button
                  type="button"
                  onClick={() => setIssueStatus('issue')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    issueStatus === 'issue'
                      ? 'bg-white dark:bg-slate-800 text-red-700 dark:text-red-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Cargo / Route Issue
                </button>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Quick reason
                </span>
                <div className="flex flex-wrap gap-2">
                  {DELAY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setIssueNote(preset)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        issueNote === preset
                          ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-800 dark:text-blue-300'
                          : 'bg-white dark:bg-[#131b2b] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="issue-note"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Details for dispatch &amp; client
                </label>
                <textarea
                  id="issue-note"
                  rows={3}
                  required
                  value={issueNote}
                  onChange={(e) => setIssueNote(e.target.value)}
                  placeholder="Describe what happened and current location..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131b2b] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {issueStatus === 'delayed' && (
                <div>
                  <label
                    htmlFor="revised-eta"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Revised ETA (optional)
                  </label>
                  <input
                    id="revised-eta"
                    type="datetime-local"
                    value={revisedEta}
                    onChange={(e) => setRevisedEta(e.target.value)}
                    className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131b2b] px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={issueSubmitting}
                className="w-full h-12 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {issueSubmitting ? 'Submitting...' : 'Send Update to Dispatch'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Photo Proof Upload Bottom Sheet */}
      {proofShipment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#0d131f] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Upload Photo Proof
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {proofShipment.tracking_code} · {proofShipment.client_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProofShipment(null)}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {proofError && (
              <div className="mb-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {proofError}
              </div>
            )}

            <form onSubmit={handleProofSubmit} className="space-y-4">
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-[#131b2b] rounded-xl">
                {['pickup', 'delivery', 'issue'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setProofType(type)}
                    className={`min-h-[40px] rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                      proofType === type
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5">
                {proofFile && proofPreviewUrl ? (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50 dark:bg-[#131b2b]">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewZoom(1);
                        setZoomPreviewOpen(true);
                      }}
                      className="relative group block w-full h-44 bg-slate-900 cursor-pointer"
                      aria-label="Zoom into selected photo"
                    >
                      <img
                        src={proofPreviewUrl}
                        alt="Selected proof preview"
                        className="w-full h-full object-contain"
                      />
                      <span className="absolute right-2 bottom-2 px-2 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-medium inline-flex items-center gap-1">
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span>Tap to zoom</span>
                      </span>
                    </button>
                    <div className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {proofFile.name}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {formatFileSize(proofFile.size)} · Optimized on upload
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setProofFile(null)}
                        className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-2.5">
                  <label
                    htmlFor="proof-camera"
                    className="min-h-[52px] flex items-center justify-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100/70 dark:hover:bg-blue-900/50 px-3 py-2.5 text-xs font-semibold text-blue-800 dark:text-blue-300 cursor-pointer transition-colors"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span>{proofFile ? 'Retake Photo' : 'Take Photo'}</span>
                    <input
                      id="proof-camera"
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => {
                        handlePhotoPick(e.target.files?.[0] || null);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>

                  <label
                    htmlFor="proof-gallery"
                    className="min-h-[52px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131b2b] hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
                  >
                    <ImageIcon className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />
                    <span>{proofFile ? 'Replace File' : 'Choose Gallery'}</span>
                    <input
                      id="proof-gallery"
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        handlePhotoPick(e.target.files?.[0] || null);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="actual-pieces"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Pieces counted
                  </label>
                  <input
                    id="actual-pieces"
                    type="number"
                    min={0}
                    value={actualPieces}
                    onChange={(e) => setActualPieces(e.target.value)}
                    className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131b2b] px-3 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="recipient-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Recipient name
                  </label>
                  <input
                    id="recipient-name"
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Signed / received by"
                    className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131b2b] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="proof-notes"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Notes (optional)
                </label>
                <input
                  id="proof-notes"
                  type="text"
                  value={proofNotes}
                  onChange={(e) => setProofNotes(e.target.value)}
                  placeholder="Any shortage, damage, or drop-off note"
                  className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131b2b] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={proofSubmitting}
                className="w-full h-12 rounded-xl bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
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

      {/* Pre-Upload Photo / Receipt Zoom Modal */}
      {zoomPreviewOpen && proofPreviewUrl && (
        <div
          onClick={() => setZoomPreviewOpen(false)}
          className="fixed inset-0 z-[60] bg-slate-950/90 flex flex-col"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="h-14 px-4 bg-white dark:bg-[#0d131f] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0"
          >
            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#131b2b] rounded-lg">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={previewZoom === 1}
                onClick={() => {
                  const idx = PREVIEW_ZOOM_STEPS.indexOf(previewZoom);
                  if (idx > 0) setPreviewZoom(PREVIEW_ZOOM_STEPS[idx - 1]);
                }}
                className="min-h-[36px] min-w-[36px] rounded-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              {PREVIEW_ZOOM_STEPS.map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setPreviewZoom(level)}
                  className={`px-2.5 min-h-[36px] rounded-md text-xs font-mono tabular-nums cursor-pointer ${
                    previewZoom === level
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {level}x
                </button>
              ))}
              <button
                type="button"
                aria-label="Zoom in"
                disabled={previewZoom === 3}
                onClick={() => {
                  const idx = PREVIEW_ZOOM_STEPS.indexOf(previewZoom);
                  if (idx < PREVIEW_ZOOM_STEPS.length - 1) {
                    setPreviewZoom(PREVIEW_ZOOM_STEPS[idx + 1]);
                  }
                }}
                className="min-h-[36px] min-w-[36px] rounded-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setZoomPreviewOpen(false)}
              className="min-h-[40px] px-3 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex-1 overflow-auto p-3 flex items-center justify-center"
          >
            <img
              src={proofPreviewUrl}
              alt="Zoomed photo check"
              className={getPreviewZoomClass(previewZoom)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
