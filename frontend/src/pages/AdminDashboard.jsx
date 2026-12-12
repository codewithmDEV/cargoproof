import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  Image as ImageIcon,
  KeyRound,
  Link2,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Truck,
  UserPlus,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import axios from 'axios';
import api from '../api/axios';
import { BRAND } from '../config/brand';
import { useAuth } from '../context/AuthContext';

function getInitialTheme() {
  if (typeof window === 'undefined') return 'light';
  try {
    return localStorage.getItem('cargoproof_theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function getInitials(name) {
  if (!name) return 'OP';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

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
      return { label: 'Pending', className: 'text-slate-600 dark:text-slate-400' };
    case 'assigned':
      return { label: 'Assigned', className: 'text-blue-700 dark:text-blue-400 font-medium' };
    case 'picked_up':
      return { label: 'Picked up', className: 'text-blue-700 dark:text-blue-400 font-medium' };
    case 'in_transit':
      return { label: 'In transit', className: 'text-indigo-700 dark:text-indigo-400 font-medium' };
    case 'delayed':
      return { label: 'Delayed', className: 'text-amber-700 dark:text-amber-400 font-semibold' };
    case 'issue':
      return { label: 'Issue', className: 'text-red-700 dark:text-red-400 font-semibold' };
    case 'delivered':
      return { label: 'Delivered', className: 'text-emerald-700 dark:text-emerald-400 font-medium' };
    default:
      return { label: status, className: 'text-slate-600 dark:text-slate-400' };
  }
}

function formatWhatsAppPhone(rawPhone) {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('0') && digits.length === 10) {
    return `254${digits.slice(1)}`;
  }
  return digits;
}

function getDefaultClientTemplate(status) {
  if (status === 'delivered') return 'arrived';
  if (status === 'delayed' || status === 'issue') return 'delay';
  return 'transit';
}

function buildClientMessageText(shipment, companyName, template) {
  if (template === 'arrived') {
    const deliveredNote = shipment.delivered_at
      ? ` at ${formatShortDate(shipment.delivered_at)}`
      : '';
    return `Hello ${shipment.client_name}, good news from ${companyName}! Your shipment ${shipment.tracking_code} (${shipment.cargo_description}, ${shipment.expected_pieces} pcs) has arrived and been delivered to ${shipment.dropoff_address}${deliveredNote}. Thank you for shipping with us!`;
  }

  if (template === 'delay') {
    const etaNote = shipment.revised_eta
      ? ` Revised ETA: ${formatShortDate(shipment.revised_eta)}.`
      : '';
    const reasonNote = shipment.delay_reason ? ` Reason: ${shipment.delay_reason}.` : '';
    const statusWord = shipment.status === 'issue' ? 'an issue' : 'a delay';
    return `Hello ${shipment.client_name}, this is ${companyName} with an update on shipment ${shipment.tracking_code} (${shipment.cargo_description}). It is currently experiencing ${statusWord}.${reasonNote}${etaNote} We will keep you updated until delivery.`;
  }

  const statusLabel = getStatusMeta(shipment.status).label.toLowerCase();
  const etaNote = shipment.scheduled_eta
    ? ` Scheduled ETA: ${formatShortDate(shipment.scheduled_eta)}.`
    : '';
  return `Hello ${shipment.client_name}, this is ${companyName} with an update on shipment ${shipment.tracking_code} (${shipment.cargo_description}). Current status: ${statusLabel} on route to ${shipment.dropoff_address}.${etaNote}`;
}

function buildWhatsAppUrl(rawPhone, message) {
  const intlPhone = formatWhatsAppPhone(rawPhone);
  if (!intlPhone) return null;
  return `https://wa.me/${intlPhone}?text=${encodeURIComponent(message)}`;
}

function buildSmsUrl(rawPhone, message) {
  if (!rawPhone) return null;
  const cleaned = rawPhone.replace(/\s+/g, '').trim();
  if (!cleaned) return null;
  return `sms:${cleaned}?body=${encodeURIComponent(message)}`;
}

function buildDriverPortalUrl(phone) {
  const appOrigin = (
    import.meta.env.VITE_PUBLIC_APP_URL ||
    (typeof window !== 'undefined' ? window.location.origin : '')
  ).replace(/\/$/, '');
  const cleanPhone = phone.replace(/[\s-]/g, '').trim();
  return appOrigin ? `${appOrigin}/login?phone=${encodeURIComponent(cleanPhone)}` : '';
}

function buildDriverJobWhatsAppUrl(driver, shipment, companyName) {
  if (!driver?.phone) return null;
  const etaPart = shipment.scheduled_eta
    ? `\nETA: ${formatShortDate(shipment.scheduled_eta)}`
    : '';
  const clientPhonePart = shipment.client_phone ? ` (${shipment.client_phone})` : '';
  const portalUrl = buildDriverPortalUrl(driver.phone);
  const portalLine = portalUrl
    ? `\n\nOpen Driver Portal (updates & POD upload):\n${portalUrl}`
    : '\nPlease log in to update pickup & upload POD.';
  const message = `Hi ${driver.full_name}, new ${companyName} job assigned:\nCode: ${shipment.tracking_code}\nClient: ${shipment.client_name}${clientPhonePart}\nPickup: ${shipment.pickup_address}\nDrop-off: ${shipment.dropoff_address}\nCargo: ${shipment.cargo_description} (${shipment.expected_pieces} pcs)${etaPart}${portalLine}`;
  return buildWhatsAppUrl(driver.phone, message);
}

function buildDriverCredentialsMessage(fullName, phone, password, companyName) {
  const cleanPhone = phone.replace(/[\s-]/g, '').trim();
  const portalUrl = buildDriverPortalUrl(phone);
  const portalLine = portalUrl ? `\nPortal: ${portalUrl}` : '';
  return `Hi ${fullName}, your ${companyName} driver login is ready:${portalLine}\nPhone: ${cleanPhone}\nPassword: ${password}\nPlease sign in once and save it on your phone.`;
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const ZOOM_STEPS = [1, 1.5, 2, 3];

function getZoomImageClass(zoom) {
  switch (zoom) {
    case 1:
      return 'max-h-[70vh] w-auto object-contain mx-auto';
    case 1.5:
      return 'w-[150%] max-w-none h-auto';
    case 2:
      return 'w-[200%] max-w-none h-auto';
    case 3:
      return 'w-[300%] max-w-none h-auto';
    default:
      return 'max-h-[70vh] w-auto object-contain mx-auto';
  }
}

const SHIPMENTS_PAGE_SIZE = 25;

export default function AdminDashboard() {
  const { user, logout } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [theme, setTheme] = useState(getInitialTheme);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [section, setSection] = useState('shipments');
  const [shipments, setShipments] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [filterTab, setFilterTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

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
    driver_id: '',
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
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resetError, setResetError] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  const [togglingDriverId, setTogglingDriverId] = useState(null);
  const [driverCredentials, setDriverCredentials] = useState(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);
  const [copiedLinkDriverId, setCopiedLinkDriverId] = useState(null);

  const [selectedShipment, setSelectedShipment] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [assigningId, setAssigningId] = useState(null);
  const [zoomedProof, setZoomedProof] = useState(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [downloadingProofId, setDownloadingProofId] = useState(null);
  const [brokenImageIds, setBrokenImageIds] = useState({});

  const [notifyShipment, setNotifyShipment] = useState(null);
  const [notifyTemplate, setNotifyTemplate] = useState('delay');
  const [notifyDraft, setNotifyDraft] = useState('');
  const [copiedNotify, setCopiedNotify] = useState(false);
  const [notifying, setNotifying] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('cargoproof_theme', theme);
    } catch {
      // Ignore storage restrictions
    }
  }, [theme]);

  const loadData = useCallback(async (mode = 'initial') => {
    if (mode === 'refresh') setRefreshing(true);
    else if (mode === 'initial') setLoading(true);
    if (mode !== 'silent') setError('');

    try {
      const [shipRes, drvRes] = await Promise.allSettled([
        api.get('/shipments/'),
        api.get('/auth/drivers'),
      ]);

      if (shipRes.status === 'fulfilled') {
        const nextShipments = shipRes.value.data.shipments || [];
        setShipments(nextShipments);
        setSelectedShipment((prev) => {
          if (!prev) return null;
          const updated = nextShipments.find((item) => item.id === prev.id);
          return updated ? { ...prev, ...updated } : prev;
        });
      } else if (mode !== 'silent') {
        const err = shipRes.reason;
        if (axios.isAxiosError(err) && !err.response) {
          setError('Unable to reach the server. Please check your connection and try again.');
        } else {
          setError('Failed to load shipments.');
        }
      }

      if (drvRes.status === 'fulfilled') {
        setDrivers(drvRes.value.data.drivers || []);
      }
    } finally {
      if (mode === 'initial') setLoading(false);
      if (mode === 'refresh') setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData('initial');
    const timer = window.setInterval(() => {
      void loadData('silent');
    }, 20000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  const stats = useMemo(() => {
    const active = shipments.filter((s) => s.status !== 'delivered').length;
    const pending = shipments.filter((s) => s.status === 'pending').length;
    const inTransit = shipments.filter((s) =>
      ['assigned', 'picked_up', 'in_transit'].includes(s.status)
    ).length;
    const delayed = shipments.filter((s) => s.status === 'delayed' || s.status === 'issue').length;
    const unnotified = shipments.filter(
      (s) => (s.status === 'delayed' || s.status === 'issue') && !s.client_notified_at
    ).length;
    const delivered = shipments.filter((s) => s.status === 'delivered').length;
    const totalPieces = shipments.reduce((acc, s) => acc + (s.expected_pieces || 0), 0);
    const activeDrivers = drivers.filter((d) => d.is_active).length;
    return { active, pending, inTransit, delayed, unnotified, delivered, totalPieces, activeDrivers };
  }, [shipments, drivers]);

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

  useEffect(() => {
    setCurrentPage(1);
  }, [section, filterTab, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredShipments.length / SHIPMENTS_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedShipments = useMemo(() => {
    const start = (safePage - 1) * SHIPMENTS_PAGE_SIZE;
    return filteredShipments.slice(start, start + SHIPMENTS_PAGE_SIZE);
  }, [filteredShipments, safePage]);

  const handleExportCsv = () => {
    if (filteredShipments.length === 0) return;
    const headers = [
      'Tracking Code',
      'Client',
      'Client Phone',
      'Pickup',
      'Drop-off',
      'Cargo',
      'Expected Pieces',
      'Status',
      'Assigned Driver',
      'Delay Reason',
      'Scheduled ETA',
      'Delivered At',
    ];
    const rows = filteredShipments.map((s) => [
      s.tracking_code,
      s.client_name,
      s.client_phone || '',
      s.pickup_address,
      s.dropoff_address,
      s.cargo_description,
      s.expected_pieces,
      getStatusMeta(s.status).label,
      s.driver_name || 'Unassigned',
      s.delay_reason || '',
      s.scheduled_eta || '',
      s.delivered_at || '',
    ]);
    const csvContent = [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cargoproof-shipments-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleAssignDriver = async (shipmentId, driverIdValue) => {
    if (!driverIdValue) return;
    setAssigningId(shipmentId);
    setError('');
    try {
      const res = await api.put(`/shipments/${shipmentId}/assign`, {
        driver_id: Number(driverIdValue),
      });
      setShipments((prev) =>
        prev.map((item) => (item.id === shipmentId ? res.data.shipment : item))
      );
      if (selectedShipment?.id === shipmentId) {
        setSelectedShipment((prev) => (prev ? { ...prev, ...res.data.shipment } : null));
      }
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.error || 'Could not assign driver.');
      }
    } finally {
      setAssigningId(null);
    }
  };

  const openNotifyModal = (shipment, forcedTemplate) => {
    const template = forcedTemplate || getDefaultClientTemplate(shipment.status);
    setNotifyShipment(shipment);
    setNotifyTemplate(template);
    setNotifyDraft(buildClientMessageText(shipment, BRAND.companyName, template));
    setCopiedNotify(false);
  };

  const handleSwitchNotifyTemplate = (template) => {
    if (!notifyShipment) return;
    setNotifyTemplate(template);
    setNotifyDraft(buildClientMessageText(notifyShipment, BRAND.companyName, template));
    setCopiedNotify(false);
  };

  const handleCopyNotify = async () => {
    if (!notifyDraft) return;
    try {
      await navigator.clipboard.writeText(notifyDraft);
      setCopiedNotify(true);
      window.setTimeout(() => setCopiedNotify(false), 2000);
    } catch {
      // Clipboard blocked in some non-HTTPS contexts
    }
  };

  const handleNotifyClient = async (shipmentId) => {
    setNotifying(true);
    try {
      const res = await api.post(`/shipments/${shipmentId}/notify-client`);
      setShipments((prev) =>
        prev.map((item) => (item.id === shipmentId ? res.data.shipment : item))
      );
      if (selectedShipment?.id === shipmentId) {
        setSelectedShipment((prev) => (prev ? { ...prev, ...res.data.shipment } : null));
      }
      setNotifyShipment(null);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.error ||
            'Could not mark client as notified. Please try again.'
        );
      }
    } finally {
      setNotifying(false);
    }
  };

  const handleDownloadProof = async (proof, trackingCode) => {
    setDownloadingProofId(proof.id);
    const filename = `${trackingCode || 'POD'}-${proof.proof_type}-${proof.id}.jpg`;
    try {
      const res = await fetch(proof.photo_url);
      if (!res.ok) throw new Error('Failed to fetch proof image');
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      const link = document.createElement('a');
      link.href = proof.photo_url.replace('/upload/', '/upload/fl_attachment/');
      link.download = filename;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      setDownloadingProofId(null);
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
      // Keep basic shipment summary open even if detail endpoint isn't added yet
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
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.error || 'Could not delete shipment.');
      }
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
      let createdShipment = res.data.shipment;

      if (createForm.driver_id) {
        try {
          const assignRes = await api.put(`/shipments/${createdShipment.id}/assign`, {
            driver_id: Number(createForm.driver_id),
          });
          createdShipment = assignRes.data.shipment;
        } catch {
          // Shipment was created; user can still assign from the table
        }
      }

      setShipments((prev) => [createdShipment, ...prev]);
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
        driver_id: '',
      });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setCreateError(err.response?.data?.error || 'Could not create shipment.');
      } else {
        setCreateError('Could not create shipment.');
      }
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
      const createdPassword = driverForm.password;
      if (res.data.user.role === 'driver') {
        setDrivers((prev) => [...prev, res.data.user]);
      }
      setShowDriverModal(false);
      setDriverCredentials({
        fullName: res.data.user.full_name,
        phone: res.data.user.phone,
        password: createdPassword,
      });
      setCopiedCredentials(false);
      setDriverForm({
        full_name: '',
        phone: '',
        email: '',
        password: '',
        role: 'driver',
        vehicle_info: '',
      });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setDriverError(err.response?.data?.error || 'Could not register team member.');
      } else {
        setDriverError('Could not register team member.');
      }
    } finally {
      setCreatingDriver(false);
    }
  };

  const handleToggleDriverActive = async (drv) => {
    setTogglingDriverId(drv.id);
    setError('');
    try {
      const res = await api.put(`/auth/users/${drv.id}/toggle-active`);
      setDrivers((prev) =>
        prev.map((item) => (item.id === drv.id ? res.data.user : item))
      );
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.error || 'Could not update driver status.');
      }
    } finally {
      setTogglingDriverId(null);
    }
  };

  const handleResetDriverPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetPasswordValue.length < 6) {
      setResetError('Password must be at least 6 characters.');
      return;
    }
    setResetError('');
    setResettingPassword(true);
    try {
      const nextPassword = resetPasswordValue;
      const targetUser = resetTarget;
      await api.put(`/auth/users/${targetUser.id}/reset-password`, {
        new_password: nextPassword,
      });
      setResetTarget(null);
      setResetPasswordValue('');
      setDriverCredentials({
        fullName: targetUser.full_name,
        phone: targetUser.phone,
        password: nextPassword,
      });
      setCopiedCredentials(false);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setResetError(err.response?.data?.error || 'Could not reset password.');
      } else {
        setResetError('Could not reset password.');
      }
    } finally {
      setResettingPassword(false);
    }
  };

  const sectionTitle =
    section === 'shipments'
      ? 'Dispatch & Accountability'
      : section === 'delays'
      ? 'Delay & Issue Queue'
      : 'Drivers & Fleet Partners';

  const selectSection = (next) => {
    setSection(next);
    setMobileNavOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0f1623] border-r border-slate-200 dark:border-slate-800 select-none">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-700 dark:bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="block text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {BRAND.productName}
            </span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {BRAND.companyName}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-3 py-5 flex-1 overflow-y-auto space-y-6">
        <div>
          <p className="px-3 mb-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Operations
          </p>
          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => selectSection('shipments')}
              className={`w-full h-10 px-3 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                section === 'shipments'
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
              }`}
            >
              <span>Shipments</span>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {shipments.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => selectSection('delays')}
              className={`w-full h-10 px-3 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                section === 'delays'
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
              }`}
            >
              <span>Delay Alerts</span>
              <span
                className={`font-mono text-xs tabular-nums ${
                  stats.unnotified > 0
                    ? 'text-amber-700 dark:text-amber-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {stats.delayed}
              </span>
            </button>

            <button
              type="button"
              onClick={() => selectSection('drivers')}
              className={`w-full h-10 px-3 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                section === 'drivers'
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
              }`}
            >
              <span>Drivers &amp; Fleet</span>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {drivers.length}
              </span>
            </button>
          </nav>
        </div>

        <div>
          <p className="px-3 mb-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Quick Actions
          </p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                setShowCreateModal(true);
              }}
              className="w-full h-9 px-3 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>Create Shipment</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                setShowDriverModal(true);
              }}
              className="w-full h-9 px-3 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>Add Team Member</span>
            </button>
          </div>
        </div>
      </div>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
        <div
          role="group"
          aria-label="Color theme"
          className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#151e2e] border border-slate-200/70 dark:border-slate-800"
        >
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`h-8 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              theme === 'light'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`h-8 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              theme === 'dark'
                ? 'bg-slate-800 text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Dark</span>
          </button>
        </div>

        <div className="px-2 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {getInitials(user?.full_name)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {user?.full_name || 'Operations'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                {isAdmin && <ShieldCheck className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" />}
                <span>{isAdmin ? 'Admin · All access' : 'Dispatcher'}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={logout}
            title="Sign out"
            aria-label="Sign out"
            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f6f8fb] dark:bg-[#090d16] text-slate-900 dark:text-slate-100 flex transition-colors">
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs lg:hidden flex"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-[260px] h-full">
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#0f1623]/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                <span>{BRAND.companyName}</span>
                <span aria-hidden="true">/</span>
                <span className="text-slate-900 dark:text-slate-100 font-medium truncate">
                  {sectionTitle}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadData('refresh')}
              disabled={refreshing}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Shipment</span>
            </button>
          </div>
        </header>

        <main className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 flex-1">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                {sectionTitle}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {section === 'shipments'
                  ? 'Monitor dispatch progress, verify driver photo proofs, and update clients in real time.'
                  : section === 'delays'
                  ? 'Review active delays or route issues and notify affected clients immediately.'
                  : 'Manage fleet drivers, dispatchers, portal login credentials, and account status.'}
              </p>
            </div>
          </div>

          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active Shipments
              </span>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1.5 tabular-nums font-mono">
                {stats.active}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {stats.pending > 0 ? `${stats.pending} awaiting pickup` : 'No pending queue'}
              </p>
            </div>

            <div className="bg-white dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Delayed / Issues
              </span>
              <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1.5 tabular-nums font-mono">
                {stats.delayed}
              </p>
              <p
                className={`text-xs mt-1 tabular-nums ${
                  stats.unnotified > 0
                    ? 'text-red-700 dark:text-red-400 font-medium'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {stats.unnotified > 0
                  ? `${stats.unnotified} client${stats.unnotified === 1 ? '' : 's'} unnotified`
                  : 'All clients updated'}
              </p>
            </div>

            <div className="bg-white dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Delivered PODs
              </span>
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1.5 tabular-nums font-mono">
                {stats.delivered}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Verified completions
              </p>
            </div>

            <div className="bg-white dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Cargo Pieces
              </span>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1.5 tabular-nums font-mono">
                {stats.totalPieces}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {stats.activeDrivers} active driver{stats.activeDrivers === 1 ? '' : 's'} ready
              </p>
            </div>
          </section>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-4"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadData('refresh')}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#151e2e] border border-red-200 dark:border-red-800 text-xs font-semibold hover:bg-red-100 dark:hover:bg-red-900/30 whitespace-nowrap cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {section === 'drivers' ? (
            <section className="bg-white dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Registered Drivers
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Add independent or partner drivers so they can sign in by phone and receive assigned jobs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDriverModal(true)}
                  className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Team Member</span>
                </button>
              </div>

              {drivers.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    No drivers registered yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Add a driver or partner courier so they can sign in and receive assigned deliveries.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowDriverModal(true)}
                    className="mt-4 h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Add Driver</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#151e2e] text-xs text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-5 font-medium">Name</th>
                        <th className="py-3 px-4 font-medium">Phone</th>
                        <th className="py-3 px-4 font-medium">Vehicle</th>
                        <th className="py-3 px-4 font-medium">Status</th>
                        <th className="py-3 px-4 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {drivers.map((drv) => {
                        const portalUrl = buildDriverPortalUrl(drv.phone);
                        return (
                          <tr
                            key={drv.id}
                            className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">
                              {drv.full_name}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                              {drv.phone}
                            </td>
                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                              {drv.vehicle_info || '—'}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`text-xs font-medium ${
                                  drv.is_active
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {drv.is_active ? 'Active' : 'Disabled'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                {portalUrl && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await navigator.clipboard.writeText(portalUrl);
                                        setCopiedLinkDriverId(drv.id);
                                        window.setTimeout(() => setCopiedLinkDriverId(null), 2000);
                                      } catch {
                                        // Clipboard blocked
                                      }
                                    }}
                                    className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    {copiedLinkDriverId === drv.id ? (
                                      <>
                                        <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                                        <span>Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Link2 className="w-3.5 h-3.5" />
                                        <span>Copy Link</span>
                                      </>
                                    )}
                                  </button>
                                )}
                                {isAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setResetTarget(drv);
                                        setResetPasswordValue('');
                                        setResetError('');
                                      }}
                                      className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <KeyRound className="w-3.5 h-3.5" />
                                      <span>Reset Password</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={togglingDriverId === drv.id}
                                      onClick={() => void handleToggleDriverActive(drv)}
                                      className={`h-8 px-2.5 rounded-md border text-xs font-medium cursor-pointer disabled:opacity-60 ${
                                        drv.is_active
                                          ? 'border-red-200 dark:border-red-900/60 bg-white dark:bg-[#151e2e] hover:bg-red-50 dark:hover:bg-red-950/40 text-red-700 dark:text-red-400'
                                          : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                                      }`}
                                    >
                                      {togglingDriverId === drv.id
                                        ? 'Updating...'
                                        : drv.is_active
                                        ? 'Disable'
                                        : 'Enable'}
                                    </button>
                                  </>
                                )}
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
          ) : (
            <section className="bg-white dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                {section === 'shipments' ? (
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#151e2e] rounded-lg self-start">
                    {[
                      ['all', 'All', shipments.length],
                      ['pending', 'Pending', stats.pending],
                      ['active', 'In Transit', stats.inTransit],
                      ['delayed', 'Delayed', stats.delayed],
                      ['delivered', 'Delivered', stats.delivered],
                    ].map(([key, label, count]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFilterTab(key)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          filterTab === key
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        <span>{label}</span>
                        <span className="font-mono text-[11px] tabular-nums opacity-75">
                          {count}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Shipments requiring proactive client communication
                  </p>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full xl:w-auto">
                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search tracking code, client, driver..."
                      className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={filteredShipments.length === 0}
                    onClick={handleExportCsv}
                    className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="p-6 space-y-3 animate-pulse">
                  {[1, 2, 3, 4].map((row) => (
                    <div key={row} className="h-10 bg-slate-100 dark:bg-slate-800 rounded" />
                  ))}
                </div>
              ) : filteredShipments.length === 0 ? (
                shipments.length === 0 && section === 'shipments' ? (
                  <div className="p-8 sm:p-10">
                    <div className="max-w-2xl mx-auto text-center">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Ready for dispatch
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Your shipments table is clear. Log an order or prepare your driver roster before dispatch begins.
                      </p>
                      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setShowCreateModal(true)}
                          className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Create Shipment</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowDriverModal(true)}
                          className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Add Driver ({drivers.length})</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          01. Confirm driver accounts
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                          {drivers.length > 0
                            ? `${stats.activeDrivers} active driver${stats.activeDrivers === 1 ? '' : 's'} registered and ready to receive jobs.`
                            : 'Register your partner drivers so they can log in by phone and upload cargo photos.'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          02. Create &amp; assign shipments
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                          Generate a unique tracking code, assign a driver, and send route instructions via WhatsApp in one tap.
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          03. Verify POD &amp; notify clients
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                          Inspect timestamped delivery photos, piece counts, and send arrival or delay notices to clients.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-12 text-center">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      No matching shipments
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {section === 'delays'
                        ? 'No shipments currently have reported delays or route issues.'
                        : 'Create a new shipment or clear your active search/filter.'}
                    </p>
                    {(searchQuery || filterTab !== 'all') && section === 'shipments' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setFilterTab('all');
                          setSearchQuery('');
                        }}
                        className="mt-4 h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                      >
                        Clear Filters
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowCreateModal(true)}
                        className="mt-4 h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        Create Shipment
                      </button>
                    )}
                  </div>
                )
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#151e2e] text-xs text-slate-500 dark:text-slate-400">
                          <th className="py-3 px-4 font-medium">Code</th>
                          <th className="py-3 px-4 font-medium">Client &amp; Route</th>
                          <th className="py-3 px-4 font-medium">Cargo</th>
                          <th className="py-3 px-4 font-medium text-right">Pieces</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium">Assigned Driver</th>
                          <th className="py-3 px-4 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {paginatedShipments.map((s) => {
                          const statusMeta = getStatusMeta(s.status);
                          const needsClientCall =
                            (s.status === 'delayed' || s.status === 'issue') && !s.client_notified_at;

                          return (
                            <tr
                              key={s.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                            >
                              <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap tabular-nums">
                                {s.tracking_code}
                              </td>
                              <td className="py-3 px-4 min-w-[200px]">
                                <div className="font-medium text-slate-900 dark:text-slate-100">
                                  {s.client_name}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                                  {s.pickup_address} → {s.dropoff_address}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-[200px] truncate">
                                {s.cargo_description}
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                                {s.expected_pieces}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className={`text-xs ${statusMeta.className}`}>
                                  {statusMeta.label}
                                </span>
                                {s.delay_reason && s.status !== 'delivered' && (
                                  <div className="text-xs text-amber-700 dark:text-amber-400 truncate max-w-[180px]">
                                    {s.delay_reason}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {s.status === 'delivered' ? (
                                  <span className="text-xs text-slate-700 dark:text-slate-300">
                                    {s.driver_name || 'Unassigned'}
                                  </span>
                                ) : drivers.length > 0 ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <select
                                      aria-label={`Assign driver for ${s.tracking_code}`}
                                      value={s.driver_id ?? ''}
                                      disabled={assigningId === s.id}
                                      onChange={(e) => void handleAssignDriver(s.id, e.target.value)}
                                      className="h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-2 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                                    {(() => {
                                      const assignedDriver = drivers.find((d) => d.id === s.driver_id);
                                      const driverWaUrl = buildDriverJobWhatsAppUrl(
                                        assignedDriver,
                                        s,
                                        BRAND.companyName
                                      );
                                      if (!driverWaUrl) return null;
                                      return (
                                        <a
                                          href={driverWaUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          title={`WhatsApp job details to ${assignedDriver?.full_name}`}
                                          aria-label={`WhatsApp job details to ${assignedDriver?.full_name}`}
                                          className="h-8 w-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:border-emerald-300 dark:hover:border-emerald-800 text-emerald-700 dark:text-emerald-400 inline-flex items-center justify-center shrink-0"
                                        >
                                          <Send className="w-3.5 h-3.5" />
                                        </a>
                                      );
                                    })()}
                                  </div>
                                ) : (
                                  <span className="text-xs text-slate-600 dark:text-slate-400">
                                    {s.driver_name || 'Unassigned'}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  {needsClientCall ? (
                                    <button
                                      type="button"
                                      onClick={() => openNotifyModal(s, 'delay')}
                                      className="h-8 px-2.5 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <BellRing className="w-3.5 h-3.5" />
                                      <span>Notify Client</span>
                                    </button>
                                  ) : s.status === 'delivered' ? (
                                    <button
                                      type="button"
                                      onClick={() => openNotifyModal(s, 'arrived')}
                                      className="h-8 px-2.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <MessageSquare className="w-3.5 h-3.5" />
                                      <span>Notify Arrival</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openNotifyModal(s)}
                                      className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:border-emerald-200 dark:hover:border-emerald-800 text-slate-700 dark:text-slate-200 hover:text-emerald-800 dark:hover:text-emerald-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <MessageSquare className="w-3.5 h-3.5" />
                                      <span>Message Client</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void handleInspect(s)}
                                    className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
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
                  <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#151e2e]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
                    <span className="tabular-nums">
                      Showing {(safePage - 1) * SHIPMENTS_PAGE_SIZE + 1}–
                      {Math.min(safePage * SHIPMENTS_PAGE_SIZE, filteredShipments.length)} of{' '}
                      {filteredShipments.length} shipments
                    </span>
                    {totalPages > 1 && (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                          className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
                        >
                          Previous
                        </button>
                        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          Page {safePage} of {totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                          className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          )}
        </main>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#0f1623] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Create New Shipment
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="mb-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateShipment} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Client name *
                  </label>
                  <input
                    required
                    value={createForm.client_name}
                    onChange={(e) => setCreateForm({ ...createForm, client_name: e.target.value })}
                    placeholder="e.g. Naivas Supermarket"
                    className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Client phone
                  </label>
                  <input
                    type="tel"
                    value={createForm.client_phone}
                    onChange={(e) => setCreateForm({ ...createForm, client_phone: e.target.value })}
                    placeholder="0712 345 678"
                    className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Pickup address *
                </label>
                <input
                  required
                  value={createForm.pickup_address}
                  onChange={(e) => setCreateForm({ ...createForm, pickup_address: e.target.value })}
                  placeholder="Mombasa Port Gate 4"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Drop-off address *
                </label>
                <input
                  required
                  value={createForm.dropoff_address}
                  onChange={(e) => setCreateForm({ ...createForm, dropoff_address: e.target.value })}
                  placeholder="Nairobi CBD Warehouse"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cargo description *
                  </label>
                  <input
                    required
                    value={createForm.cargo_description}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, cargo_description: e.target.value })
                    }
                    placeholder="50 bags of rice"
                    className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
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
                    className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Assign driver (optional)
                  </label>
                  <select
                    value={createForm.driver_id}
                    onChange={(e) => setCreateForm({ ...createForm, driver_id: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="">Assign later</option>
                    {drivers
                      .filter((d) => d.is_active)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.full_name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Scheduled ETA (optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={createForm.scheduled_eta}
                    onChange={(e) => setCreateForm({ ...createForm, scheduled_eta: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="h-10 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create Shipment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDriverModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0f1623] rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Add Team Member
              </h2>
              <button
                type="button"
                onClick={() => setShowDriverModal(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {driverError && (
              <div className="mb-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {driverError}
              </div>
            )}

            <form onSubmit={handleCreateDriver} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full name *
                </label>
                <input
                  required
                  value={driverForm.full_name}
                  onChange={(e) => setDriverForm({ ...driverForm, full_name: e.target.value })}
                  placeholder="Driver Ahmed"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Phone *
                  </label>
                  <input
                    required
                    type="tel"
                    value={driverForm.phone}
                    onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })}
                    placeholder="0798765432"
                    className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Role
                  </label>
                  <select
                    value={driverForm.role}
                    onChange={(e) =>
                      setDriverForm({
                        ...driverForm,
                        role: e.target.value,
                      })
                    }
                    className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="driver">Driver</option>
                    <option value="dispatcher">Dispatcher</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Vehicle / Plate or Partner (optional)
                </label>
                <input
                  value={driverForm.vehicle_info}
                  onChange={(e) => setDriverForm({ ...driverForm, vehicle_info: e.target.value })}
                  placeholder="Plate / Truck or Partner name"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Initial password *
                </label>
                <input
                  required
                  type="password"
                  value={driverForm.password}
                  onChange={(e) => setDriverForm({ ...driverForm, password: e.target.value })}
                  placeholder="Minimum 6 characters"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDriverModal(false)}
                  className="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingDriver}
                  className="h-10 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {creatingDriver ? 'Saving...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#0f1623] rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Reset Password
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {resetTarget.full_name} ({resetTarget.phone})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Close"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetError && (
              <div className="mb-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {resetError}
              </div>
            )}

            <form onSubmit={handleResetDriverPassword} className="space-y-4">
              <div>
                <label
                  htmlFor="reset-driver-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  New password *
                </label>
                <input
                  id="reset-driver-password"
                  required
                  minLength={6}
                  type="password"
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resettingPassword}
                  className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {resettingPassword ? 'Saving...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {driverCredentials && (() => {
        const credsText = buildDriverCredentialsMessage(
          driverCredentials.fullName,
          driverCredentials.phone,
          driverCredentials.password,
          BRAND.companyName
        );
        const credsWaUrl = buildWhatsAppUrl(driverCredentials.phone, credsText);
        return (
          <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white dark:bg-[#0f1623] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Share Driver Login
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Send these credentials once to {driverCredentials.fullName} so they can sign in on their phone.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDriverCredentials(null)}
                  aria-label="Close"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151e2e] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Phone</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {driverCredentials.phone}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Password</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {driverCredentials.password}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {credsWaUrl && (
                  <a
                    href={credsWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Send via WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(credsText);
                      setCopiedCredentials(true);
                      window.setTimeout(() => setCopiedCredentials(false), 2000);
                    } catch {
                      // Clipboard blocked
                    }
                  }}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#151e2e] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copiedCredentials ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Login</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDriverCredentials(null)}
                  className="ml-auto h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {selectedShipment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-lg bg-white dark:bg-[#0f1623] h-full border-l border-slate-200 dark:border-slate-800 p-6 overflow-y-auto space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                  {selectedShipment.tracking_code}
                </span>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedShipment.client_name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedShipment.pickup_address} → {selectedShipment.dropoff_address}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedShipment(null)}
                aria-label="Close drawer"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Cargo</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {selectedShipment.cargo_description} ({selectedShipment.expected_pieces} pcs)
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block mb-1">Driver</span>
                <div className="flex items-center gap-2 flex-wrap">
                  {selectedShipment.status !== 'delivered' && drivers.length > 0 ? (
                    <select
                      aria-label={`Assign driver in drawer for ${selectedShipment.tracking_code}`}
                      value={selectedShipment.driver_id ?? ''}
                      disabled={assigningId === selectedShipment.id}
                      onChange={(e) => void handleAssignDriver(selectedShipment.id, e.target.value)}
                      className="h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-2 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {selectedShipment.driver_name || 'Unassigned'}
                    </span>
                  )}
                  {selectedShipment.status !== 'delivered' && (() => {
                    const assignedDriver = drivers.find((d) => d.id === selectedShipment.driver_id);
                    const driverWaUrl = buildDriverJobWhatsAppUrl(
                      assignedDriver,
                      selectedShipment,
                      BRAND.companyName
                    );
                    if (!driverWaUrl) return null;
                    return (
                      <a
                        href={driverWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                      >
                        <Send className="w-3 h-3" />
                        <span>Send Job</span>
                      </a>
                    );
                  })()}
                </div>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  Scheduled ETA
                </span>
                <span className="font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums">
                  {formatShortDate(selectedShipment.scheduled_eta)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  Client Notification
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {selectedShipment.client_notified_at
                      ? `Notified ${formatShortDate(selectedShipment.client_notified_at)}`
                      : 'Not notified'}
                  </span>
                  {!(
                    (selectedShipment.status === 'delayed' ||
                      selectedShipment.status === 'issue') &&
                    !selectedShipment.client_notified_at
                  ) && (
                    <button
                      type="button"
                      onClick={() => openNotifyModal(selectedShipment)}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>
                        {selectedShipment.status === 'delivered'
                          ? 'Notify Arrival'
                          : 'Message Client'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {(selectedShipment.status === 'delayed' || selectedShipment.status === 'issue') &&
              !selectedShipment.client_notified_at && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Client has not been notified of this delay</p>
                      {selectedShipment.delay_reason && (
                        <p className="mt-0.5">{selectedShipment.delay_reason}</p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openNotifyModal(selectedShipment, 'delay')}
                    className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Notify Client</span>
                  </button>
                </div>
              )}

            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Proof Photos
              </h3>
              {detailLoading ? (
                <div className="h-20 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
              ) : !selectedShipment.proofs || selectedShipment.proofs.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No proof photos uploaded yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {selectedShipment.proofs.map((proof) => {
                    const isBroken = Boolean(brokenImageIds[proof.id]);
                    return (
                      <div
                        key={proof.id}
                        className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50 dark:bg-[#151e2e]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setZoomLevel(1);
                            setZoomedProof(proof);
                          }}
                          className="relative group block w-full h-36 bg-slate-200 dark:bg-slate-900 overflow-hidden cursor-pointer"
                          aria-label={`Inspect ${proof.proof_type} proof photo`}
                        >
                          {isBroken ? (
                            <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-900">
                              <ImageIcon className="w-5 h-5" />
                              <span className="text-[11px]">Photo unavailable</span>
                            </div>
                          ) : (
                            <img
                              src={proof.photo_url}
                              alt={`${proof.proof_type} proof`}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImageIds((prev) => ({ ...prev, [proof.id]: true }))
                              }
                              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                            />
                          )}
                          <span className="absolute right-2 bottom-2 w-7 h-7 rounded-lg bg-slate-900/75 text-white flex items-center justify-center opacity-90 group-hover:opacity-100">
                            <ZoomIn className="w-3.5 h-3.5" />
                          </span>
                        </button>
                        <div className="p-2.5 text-xs space-y-1">
                          <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-slate-100 capitalize">
                            <span>{proof.proof_type}</span>
                            {proof.actual_pieces !== null && (
                              <span className="font-mono tabular-nums">
                                {proof.actual_pieces} pcs
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatShortDate(proof.created_at)}
                          </p>
                          {proof.recipient_name && (
                            <p className="text-slate-600 dark:text-slate-300">
                              Signed: {proof.recipient_name}
                            </p>
                          )}
                          {proof.notes && (
                            <p className="text-slate-500 dark:text-slate-400">{proof.notes}</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Audit Timeline
              </h3>
              {detailLoading ? (
                <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
              ) : !selectedShipment.events || selectedShipment.events.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No timeline events recorded yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                  {selectedShipment.events.map((ev) => (
                    <li key={ev.id} className="p-3 text-xs flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0" />
                        <div>
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {ev.to_status ? `Status → ${ev.to_status}` : ev.event_type}
                            {ev.actor_name ? ` · ${ev.actor_name}` : ''}
                          </p>
                          {ev.note && (
                            <p className="text-slate-600 dark:text-slate-400 mt-0.5">{ev.note}</p>
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {formatShortDate(ev.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {isAdmin && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="h-9 px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Shipment</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 w-full justify-between">
                    <span className="text-xs text-red-700 dark:text-red-400 font-medium">
                      Permanently delete {selectedShipment.tracking_code}?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="h-8 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => void handleDeleteShipment(selectedShipment.id)}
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

      {notifyShipment && (() => {
        const waUrl = buildWhatsAppUrl(notifyShipment.client_phone, notifyDraft);
        const smsUrl = buildSmsUrl(notifyShipment.client_phone, notifyDraft);
        return (
          <div
            onClick={() => setNotifyShipment(null)}
            className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-white dark:bg-[#0f1623] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span
                    className={`font-mono text-xs font-semibold ${
                      notifyTemplate === 'arrived'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : notifyTemplate === 'delay'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-blue-700 dark:text-blue-400'
                    }`}
                  >
                    {notifyShipment.tracking_code}
                  </span>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    Notify {notifyShipment.client_name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {notifyShipment.client_phone
                      ? `Phone: ${notifyShipment.client_phone}`
                      : 'No client phone saved on this shipment — copy the message below.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNotifyShipment(null)}
                  aria-label="Close"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Message template
                </span>
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#151e2e] rounded-lg">
                  {[
                    ['arrived', 'Cargo Arrived'],
                    ['delay', 'Delay Notice'],
                    ['transit', 'In Transit Update'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleSwitchNotifyTemplate(key)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        notifyTemplate === key
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="notify-draft"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Message preview (editable before sending)
                </label>
                <textarea
                  id="notify-draft"
                  rows={4}
                  value={notifyDraft}
                  onChange={(e) => setNotifyDraft(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Send via WhatsApp</span>
                  </a>
                )}
                {smsUrl && (
                  <a
                    href={smsUrl}
                    className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Send via SMS</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopyNotify()}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#151e2e] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copiedNotify ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Message</span>
                    </>
                  )}
                </button>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNotifyShipment(null)}
                  className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={notifying}
                  onClick={() => void handleNotifyClient(notifyShipment.id)}
                  className={`h-9 px-4 rounded-lg disabled:opacity-60 text-white text-xs font-semibold cursor-pointer ${
                    notifyTemplate === 'delay'
                      ? 'bg-amber-700 hover:bg-amber-800'
                      : 'bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                  }`}
                >
                  {notifying ? 'Saving...' : 'Mark as Notified'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {zoomedProof && (
        <div
          onClick={() => setZoomedProof(null)}
          className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-white dark:bg-[#0f1623] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100 capitalize">
                  {zoomedProof.proof_type} Proof
                </span>
                <span className="text-slate-400 mx-2">·</span>
                <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                  {formatShortDate(zoomedProof.created_at)}
                </span>
                {zoomedProof.recipient_name && (
                  <>
                    <span className="text-slate-400 mx-2">·</span>
                    <span className="text-slate-700 dark:text-slate-300">
                      Signed: {zoomedProof.recipient_name}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#151e2e] rounded-lg">
                  <button
                    type="button"
                    aria-label="Zoom out"
                    disabled={zoomLevel === 1}
                    onClick={() => {
                      const idx = ZOOM_STEPS.indexOf(zoomLevel);
                      if (idx > 0) setZoomLevel(ZOOM_STEPS[idx - 1]);
                    }}
                    className="w-7 h-7 rounded-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  {ZOOM_STEPS.map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setZoomLevel(level)}
                      className={`px-2 h-7 rounded-md text-xs font-mono tabular-nums cursor-pointer ${
                        zoomLevel === level
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {level}x
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label="Zoom in"
                    disabled={zoomLevel === 3}
                    onClick={() => {
                      const idx = ZOOM_STEPS.indexOf(zoomLevel);
                      if (idx < ZOOM_STEPS.length - 1) setZoomLevel(ZOOM_STEPS[idx + 1]);
                    }}
                    className="w-7 h-7 rounded-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={downloadingProofId === zoomedProof.id}
                  onClick={() =>
                    void handleDownloadProof(zoomedProof, selectedShipment?.tracking_code)
                  }
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151e2e] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadingProofId === zoomedProof.id ? 'Saving...' : 'Download'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setZoomedProof(null)}
                  aria-label="Close photo preview"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="bg-slate-950 overflow-auto max-h-[70vh] p-2">
              <img
                src={zoomedProof.photo_url}
                alt={`${zoomedProof.proof_type} proof full view`}
                referrerPolicy="no-referrer"
                onClick={() => {
                  const idx = ZOOM_STEPS.indexOf(zoomLevel);
                  setZoomLevel(ZOOM_STEPS[(idx + 1) % ZOOM_STEPS.length]);
                }}
                className={`${getZoomImageClass(zoomLevel)} cursor-zoom-in select-none`}
              />
            </div>

            {(zoomedProof.actual_pieces !== null || zoomedProof.notes) && (
              <div className="px-5 py-3 bg-slate-50 dark:bg-[#151e2e] border-t border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-4">
                {zoomedProof.actual_pieces !== null && (
                  <span className="font-mono tabular-nums font-medium">
                    Pieces counted: {zoomedProof.actual_pieces}
                  </span>
                )}
                {zoomedProof.notes && <span>Notes: {zoomedProof.notes}</span>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
