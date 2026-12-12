'use client';

import Link from 'next/link';
import QRCode from 'qrcode';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatTableDisplayName } from '@autonex/shared';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  cn,
} from '@autonex/ui';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  ApiError,
  TableDto,
  apiRequest,
  downloadProtectedPdf,
  getStoredSession,
  getWorkspaceOverview,
  initializeDefaultTables,
  listOutlets,
  subscribeRealtimeStream,
  subscribeWorkspaceSync,
} from '@/lib/api-client';

function validateTableFields(
  rawNumber: string,
  rawCapacity: string,
  existingTables: TableDto[],
  excludeId?: string,
): string | null {
  const num = rawNumber.trim();
  if (!num) return 'Table name/number is required (e.g. Table 1).';
  if (num.length > 20) return 'Table name must be 20 characters or fewer.';

  const duplicate = existingTables.find(
    (t) => t.id !== excludeId && t.tableNumber.trim().toLowerCase() === num.toLowerCase(),
  );
  if (duplicate) {
    return `${formatTableDisplayName(num)} already exists in this outlet.`;
  }

  const parsedSeats = Number(rawCapacity.trim());
  if (
    !rawCapacity.trim() ||
    !Number.isInteger(parsedSeats) ||
    parsedSeats < 1 ||
    parsedSeats > 50
  ) {
    return 'Seating capacity must be a whole number between 1 and 50.';
  }

  return null;
}

function extractTokenPath(qrUrl: string): string {
  try {
    const parsed = new URL(qrUrl);
    return parsed.pathname;
  } catch {
    return qrUrl;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function generateStickerPngDataUrl(table: TableDto, outletName: string): Promise<string> {
  if (!table.activeQr) {
    throw new Error('This table has no active QR token.');
  }

  const qrDataUrl = await QRCode.toDataURL(table.activeQr.qrUrl, {
    width: 440,
    margin: 2,
    errorCorrectionLevel: 'M',
  });

  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 760;
  const ctx = canvas.getContext('2d');
  if (!ctx) return qrDataUrl;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, 560, 720);

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(outletName || 'ORDINO Restaurant', 300, 82, 500);

  ctx.fillStyle = '#ea580c';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(formatTableDisplayName(table.tableNumber), 300, 142, 500);

  ctx.fillStyle = '#475569';
  ctx.font = '20px sans-serif';
  const subtitle = table.label
    ? `${table.label} • ${table.capacity} seats`
    : `${table.capacity} seats`;
  ctx.fillText(subtitle, 300, 180, 500);

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to render QR graphic'));
    img.src = qrDataUrl;
  });
  ctx.drawImage(img, 100, 210, 400, 400);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('Scan QR to View Menu & Order', 300, 658);

  ctx.fillStyle = '#64748b';
  ctx.font = '16px sans-serif';
  ctx.fillText(
    `ORDINO — Powered by AutoNex Technologies • QR v${table.activeQr.qrVersion}`,
    300,
    700,
  );

  return canvas.toDataURL('image/png');
}

function TableQrPreview({
  qrUrl,
  tableNumber,
  size = 148,
  onClick,
}: {
  qrUrl: string;
  tableNumber: string;
  size?: number;
  onClick?: () => void;
}) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrUrl, { width: Math.max(220, size * 2), margin: 1 })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrUrl, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-xl border border-border bg-muted/40 text-xs text-muted-foreground"
      >
        Loading QR...
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={`QR code for ${formatTableDisplayName(tableNumber)}`}
      style={{ width: size, height: size }}
      onClick={onClick}
      className={cn(
        'rounded-xl border border-border bg-white p-1.5 shadow-xs',
        onClick && 'cursor-pointer transition hover:border-primary/60',
      )}
    />
  );
}

function getTableStatusMeta(status: string): {
  label: string;
  variant: 'success' | 'warning' | 'destructive' | 'info' | 'secondary';
} {
  switch (status) {
    case 'OCCUPIED':
      return { label: 'Occupied', variant: 'warning' };
    case 'BILL_REQUESTED':
      return { label: 'Bill Requested', variant: 'destructive' };
    case 'RESERVED':
      return { label: 'Reserved', variant: 'info' };
    case 'AVAILABLE':
    default:
      return { label: 'Available', variant: 'success' };
  }
}

export default function TablesAndQrPage() {
  const [tables, setTables] = useState<TableDto[]>([]);
  const [activeOutletName, setActiveOutletName] = useState<string>('');
  const [currentRole, setCurrentRole] = useState<string>('');
  const [planQuota, setPlanQuota] = useState<{
    planName: string;
    maxTables: number;
    activeCount: number;
  } | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ALL' | 'INACTIVE'>('ACTIVE');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const canManageTables = currentRole === 'OWNER' || currentRole === 'MANAGER';

  // Single table creation
  const tableNumberInputRef = useRef<HTMLInputElement | null>(null);
  const [tableNumber, setTableNumber] = useState('');
  const [label, setLabel] = useState('');
  const [floorSection, setFloorSection] = useState('');
  const [capacity, setCapacity] = useState('4');
  const [creating, setCreating] = useState(false);
  const [initializingDefaults, setInitializingDefaults] = useState(false);

  // Batch add modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchPrefix, setBatchPrefix] = useState('Table ');
  const [batchStart, setBatchStart] = useState('1');
  const [batchCount, setBatchCount] = useState('12');
  const [batchSection, setBatchSection] = useState('');
  const [batchCapacity, setBatchCapacity] = useState('4');
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchCreating, setBatchCreating] = useState(false);

  // Downloads & per-table actions
  const [downloadingBulkPdf, setDownloadingBulkPdf] = useState(false);
  const [downloadingTableId, setDownloadingTableId] = useState<string | null>(null);

  // Modals
  const [viewQrTable, setViewQrTable] = useState<TableDto | null>(null);
  const [editingTable, setEditingTable] = useState<TableDto | null>(null);
  const [editNumber, setEditNumber] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [editFloorSection, setEditFloorSection] = useState('');
  const [editCapacity, setEditCapacity] = useState('4');
  const [editActive, setEditActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteTable, setConfirmDeleteTable] = useState<TableDto | null>(null);
  const [deletingTable, setDeletingTable] = useState(false);

  const [confirmRotateTable, setConfirmRotateTable] = useState<TableDto | null>(null);
  const [rotatingQr, setRotatingQr] = useState(false);

  const [confirmRevokeTable, setConfirmRevokeTable] = useState<TableDto | null>(null);
  const [revokingQr, setRevokingQr] = useState(false);
  const [regeneratingTableId, setRegeneratingTableId] = useState<string | null>(null);

  const loadTables = useCallback(async () => {
    setError(null);
    const session = getStoredSession('tenant');
    setCurrentRole(session?.user?.role ?? '');

    try {
      const [tablesData, outlets, overview] = await Promise.all([
        apiRequest<TableDto[]>('/tables'),
        listOutlets().catch(() => []),
        getWorkspaceOverview().catch(() => null),
      ]);
      setTables(tablesData);

      const sessionOutletId = session?.user?.outletId;
      const activeOutlet = outlets.find((o) => o.id === sessionOutletId) ?? outlets[0] ?? null;
      setActiveOutletName(activeOutlet?.name ?? overview?.activeOutlet?.name ?? '');

      if (overview?.subscription && typeof overview.subscription.maxTables === 'number') {
        setPlanQuota({
          planName: overview.subscription.planName,
          maxTables: overview.subscription.maxTables,
          activeCount: tablesData.filter((t) => t.isActive).length,
        });
      } else {
        setPlanQuota(null);
      }

      setViewQrTable((prev) => (prev ? (tablesData.find((t) => t.id === prev.id) ?? null) : null));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load tables');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTables();
    const unsubSync = subscribeWorkspaceSync(() => {
      void loadTables();
    });
    const unsubRealtime = subscribeRealtimeStream('tenant', (event) => {
      const normalizedType = event.type.toUpperCase();
      if (
        normalizedType.startsWith('TABLE') ||
        normalizedType.startsWith('SESSION') ||
        normalizedType.startsWith('BILL') ||
        normalizedType.startsWith('ORDER')
      ) {
        void loadTables();
      }
    });
    return () => {
      unsubSync();
      unsubRealtime();
    };
  }, [loadTables]);

  const activeTablesCount = useMemo(() => tables.filter((t) => t.isActive).length, [tables]);
  const inactiveTablesCount = useMemo(() => tables.filter((t) => !t.isActive).length, [tables]);

  const filteredTables = useMemo(() => {
    if (statusFilter === 'ACTIVE') return tables.filter((t) => t.isActive);
    if (statusFilter === 'INACTIVE') return tables.filter((t) => !t.isActive);
    return tables;
  }, [tables, statusFilter]);

  const activeQrCount = useMemo(
    () => tables.filter((t) => t.isActive && t.activeQr).length,
    [tables],
  );

  const liveStatusCounts = useMemo(() => {
    const activeTables = tables.filter((t) => t.isActive);
    return {
      active: activeTables.length,
      available: activeTables.filter((t) => t.status === 'AVAILABLE').length,
      occupied: activeTables.filter((t) => t.status === 'OCCUPIED').length,
      billRequested: activeTables.filter((t) => t.status === 'BILL_REQUESTED').length,
      reserved: activeTables.filter((t) => t.status === 'RESERVED').length,
    };
  }, [tables]);

  const isAtTableLimit = useMemo(
    () =>
      planQuota !== null &&
      planQuota.maxTables > 0 &&
      liveStatusCounts.active >= planQuota.maxTables,
    [planQuota, liveStatusCounts.active],
  );

  const sectionSuggestions = useMemo(() => {
    const dynamic = tables
      .map((t) => t.floorSection?.trim())
      .filter((s): s is string => Boolean(s));
    return Array.from(new Set(dynamic));
  }, [tables]);

  const handleInitializeDefaults = async () => {
    setError(null);
    setSuccessMessage(null);
    setInitializingDefaults(true);
    try {
      const result = await initializeDefaultTables();
      if (result.createdCount > 0) {
        setSuccessMessage(
          `Added ${result.createdCount} table${result.createdCount === 1 ? '' : 's'} with unique QR codes (${result.totalCount} total).`,
        );
      } else if (result.status === 'EXCEEDS_DEFAULT') {
        setSuccessMessage(
          `Outlet already has ${result.existingCount} tables. No additional tables created.`,
        );
      } else {
        setSuccessMessage(`Outlet already has all ${result.existingCount} default tables.`);
      }
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to initialize default tables');
    } finally {
      setInitializingDefaults(false);
    }
  };

  const handleCreateTable = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const validationError = validateTableFields(tableNumber, capacity, tables);
    if (validationError) {
      setError(validationError);
      return;
    }

    const trimmedNumber = tableNumber.trim();
    const trimmedLabel = label.trim();
    const trimmedSection = floorSection.trim();
    const seats = Number(capacity.trim());

    setCreating(true);
    try {
      const created = await apiRequest<TableDto>('/tables', {
        method: 'POST',
        body: JSON.stringify({
          tableNumber: trimmedNumber,
          label: trimmedLabel || undefined,
          floorSection: trimmedSection || undefined,
          capacity: seats,
        }),
      });
      setTableNumber('');
      setLabel('');
      setFloorSection('');
      setCapacity('4');
      setSuccessMessage(
        `${formatTableDisplayName(created.tableNumber)} added with its unique QR code.`,
      );
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create table');
    } finally {
      setCreating(false);
    }
  };

  const handleBatchCreateTables = async (e: FormEvent) => {
    e.preventDefault();
    setBatchError(null);
    setError(null);
    setSuccessMessage(null);

    const prefix = batchPrefix.trimEnd();
    const startNum = Number(batchStart.trim());
    const countNum = Number(batchCount.trim());
    const seatsNum = Number(batchCapacity.trim());

    if (!prefix.trim() || prefix.length > 12) {
      setBatchError('Prefix is required and must be 12 characters or fewer.');
      return;
    }
    if (!Number.isInteger(startNum) || startNum < 1 || startNum > 999) {
      setBatchError('Starting number must be between 1 and 999.');
      return;
    }
    if (!Number.isInteger(countNum) || countNum < 1 || countNum > 20) {
      setBatchError('Batch count must be between 1 and 20 tables at a time.');
      return;
    }
    if (!Number.isInteger(seatsNum) || seatsNum < 1 || seatsNum > 50) {
      setBatchError('Seats per table must be a whole number between 1 and 50.');
      return;
    }

    const existingNums = new Set(tables.map((t) => t.tableNumber.trim().toLowerCase()));
    const candidateNumbers: string[] = [];
    for (let i = 0; i < countNum; i += 1) {
      const separator = prefix === 'Table' ? ' ' : batchPrefix.endsWith(' ') ? ' ' : '';
      const nextNum = `${prefix}${separator}${startNum + i}`.trim();
      if (nextNum.length > 20) {
        setBatchError(`Generated table name "${nextNum}" exceeds 20 characters.`);
        return;
      }
      if (existingNums.has(nextNum.toLowerCase())) {
        setBatchError(
          `${formatTableDisplayName(nextNum)} already exists in this outlet. Adjust starting number.`,
        );
        return;
      }
      candidateNumbers.push(nextNum);
    }

    setBatchCreating(true);
    let createdCount = 0;
    try {
      for (const nextNum of candidateNumbers) {
        await apiRequest<TableDto>('/tables', {
          method: 'POST',
          body: JSON.stringify({
            tableNumber: nextNum,
            floorSection: batchSection.trim() || undefined,
            capacity: seatsNum,
          }),
        });
        createdCount += 1;
      }
      setBatchModalOpen(false);
      setSuccessMessage(
        `Created ${createdCount} table${createdCount === 1 ? '' : 's'} with unique QR codes.`,
      );
      await loadTables();
    } catch (err) {
      await loadTables();
      setBatchError(
        err instanceof ApiError
          ? `${err.message}${createdCount > 0 ? ` (${createdCount} created before stopping)` : ''}`
          : 'Failed during batch creation',
      );
    } finally {
      setBatchCreating(false);
    }
  };

  const openEditModal = (table: TableDto) => {
    setEditError(null);
    setEditingTable(table);
    setEditNumber(table.tableNumber);
    setEditLabel(table.label ?? '');
    setEditFloorSection(table.floorSection ?? '');
    setEditCapacity(String(table.capacity));
    setEditActive(table.isActive);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTable) return;
    setEditError(null);
    setError(null);
    setSuccessMessage(null);

    const validationError = validateTableFields(editNumber, editCapacity, tables, editingTable.id);
    if (validationError) {
      setEditError(validationError);
      return;
    }

    const trimmedNumber = editNumber.trim();
    setSavingEdit(true);
    try {
      await apiRequest(`/tables/${editingTable.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          tableNumber: trimmedNumber,
          label: editLabel.trim() || null,
          floorSection: editFloorSection.trim() || null,
          capacity: Number(editCapacity.trim()),
          isActive: editActive,
        }),
      });
      setEditingTable(null);
      setSuccessMessage(`${formatTableDisplayName(trimmedNumber)} updated.`);
      await loadTables();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Failed to update table');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (table: TableDto) => {
    setError(null);
    setSuccessMessage(null);
    try {
      await apiRequest(`/tables/${table.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !table.isActive }),
      });
      setSuccessMessage(
        `${formatTableDisplayName(table.tableNumber)} marked ${!table.isActive ? 'Active' : 'Inactive'}.`,
      );
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update table status');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTable) return;
    setDeletingTable(true);
    setError(null);
    setSuccessMessage(null);
    try {
      await apiRequest(`/tables/${confirmDeleteTable.id}`, { method: 'DELETE' });
      const deletedNum = confirmDeleteTable.tableNumber;
      const deletedId = confirmDeleteTable.id;
      setConfirmDeleteTable(null);
      if (viewQrTable?.id === deletedId) setViewQrTable(null);
      setSuccessMessage(`${formatTableDisplayName(deletedNum)} deleted.`);
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete table');
      setConfirmDeleteTable(null);
    } finally {
      setDeletingTable(false);
    }
  };

  const handleConfirmRotateQr = async () => {
    if (!confirmRotateTable) return;
    setRotatingQr(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const updated = await apiRequest<TableDto>(`/tables/${confirmRotateTable.id}/rotate-qr`, {
        method: 'POST',
      });
      setConfirmRotateTable(null);
      setSuccessMessage(
        `Rotated QR token for ${formatTableDisplayName(updated.tableNumber)} to v${updated.activeQr?.qrVersion ?? 1}. Previous stickers are now invalid.`,
      );
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to rotate QR code');
      setConfirmRotateTable(null);
    } finally {
      setRotatingQr(false);
    }
  };

  const handleConfirmRevokeQr = async () => {
    if (!confirmRevokeTable) return;
    setRevokingQr(true);
    setError(null);
    setSuccessMessage(null);
    try {
      await apiRequest(`/tables/${confirmRevokeTable.id}/revoke-qr`, {
        method: 'POST',
      });
      const targetNum = confirmRevokeTable.tableNumber;
      const targetId = confirmRevokeTable.id;
      setConfirmRevokeTable(null);
      if (viewQrTable?.id === targetId) setViewQrTable(null);
      setSuccessMessage(`Revoked active QR token for ${formatTableDisplayName(targetNum)}.`);
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to revoke QR token');
      setConfirmRevokeTable(null);
    } finally {
      setRevokingQr(false);
    }
  };

  const handleRegenerateQr = async (table: TableDto) => {
    setRegeneratingTableId(table.id);
    setError(null);
    setSuccessMessage(null);
    try {
      const updated = await apiRequest<TableDto>(`/tables/${table.id}/rotate-qr`, {
        method: 'POST',
      });
      setSuccessMessage(
        `Issued QR token v${updated.activeQr?.qrVersion ?? 1} for ${formatTableDisplayName(updated.tableNumber)}.`,
      );
      await loadTables();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to regenerate QR code');
    } finally {
      setRegeneratingTableId(null);
    }
  };

  const handleCopyUrl = async (table: TableDto) => {
    if (!table.activeQr) return;
    try {
      await navigator.clipboard.writeText(table.activeQr.qrUrl);
      setCopiedId(table.id);
      setTimeout(() => setCopiedId((prev) => (prev === table.id ? null : prev)), 1800);
    } catch {
      setError('Unable to copy QR link to clipboard.');
    }
  };

  const handleDownloadQrPng = async (table: TableDto) => {
    if (!table.activeQr) return;
    setDownloadingTableId(table.id);
    setError(null);
    try {
      const pngUrl = await generateStickerPngDataUrl(table, activeOutletName);
      const anchor = document.createElement('a');
      const safeNum = table.tableNumber.replace(/[^a-zA-Z0-9_-]+/g, '-');
      anchor.href = pngUrl;
      anchor.download = `ordino-table-${safeNum}-qr.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setSuccessMessage(`Downloaded QR PNG for ${formatTableDisplayName(table.tableNumber)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download QR PNG');
    } finally {
      setDownloadingTableId(null);
    }
  };

  const handlePrintQr = async (table: TableDto) => {
    if (!table.activeQr) return;
    setError(null);
    try {
      const qrDataUrl = await QRCode.toDataURL(table.activeQr.qrUrl, {
        width: 480,
        margin: 2,
        errorCorrectionLevel: 'M',
      });

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        iframe.remove();
        setError('Unable to initialize print preview.');
        return;
      }

      const safeOutlet = escapeHtml(activeOutletName || 'ORDINO Restaurant');
      const safeTitle = escapeHtml(formatTableDisplayName(table.tableNumber));
      const safeLabel = table.label ? escapeHtml(table.label) : '';
      const safeVersion = escapeHtml(String(table.activeQr.qrVersion));

      let printed = false;
      const triggerPrint = () => {
        if (printed) return;
        printed = true;
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 1500);
      };

      iframe.onload = triggerPrint;

      doc.open();
      doc.write(`<!DOCTYPE html>
<html>
  <head>
    <title>${safeTitle} QR Sticker</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #fff; }
      .sticker { width: 340px; border: 2px solid #0f172a; border-radius: 18px; padding: 28px 24px; text-align: center; }
      .outlet { font-size: 18px; font-weight: 700; color: #0f172a; margin: 0 0 6px; }
      .table { font-size: 28px; font-weight: 800; color: #ea580c; margin: 0 0 4px; }
      .meta { font-size: 13px; color: #475569; margin: 0 0 18px; }
      .qr { width: 220px; height: 220px; display: block; margin: 0 auto 16px; }
      .cta { font-size: 14px; font-weight: 700; color: #0f172a; margin: 0 0 6px; }
      .ver { font-size: 11px; color: #64748b; margin: 0; }
    </style>
  </head>
  <body>
    <div class="sticker">
      <p class="outlet">${safeOutlet}</p>
      <h1 class="table">${safeTitle}</h1>
      <p class="meta">${safeLabel ? `${safeLabel} &bull; ` : ''}${table.capacity} seats</p>
      <img class="qr" src="${qrDataUrl}" alt="${safeTitle} QR" />
      <p class="cta">Scan QR to View Menu &amp; Order</p>
      <p class="ver">ORDINO &bull; Powered by AutoNex Technologies &bull; QR v${safeVersion}</p>
    </div>
  </body>
</html>`);
      doc.close();

      setTimeout(triggerPrint, 250);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to print QR sticker');
    }
  };

  const handleBulkPdfDownload = async () => {
    setDownloadingBulkPdf(true);
    setError(null);
    setSuccessMessage(null);
    try {
      await downloadProtectedPdf('/tables/qr-pdf/bulk', 'ordino-all-table-qr-codes.pdf');
      setSuccessMessage('Downloaded printable All Table QR Codes PDF.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk PDF generation failed');
    } finally {
      setDownloadingBulkPdf(false);
    }
  };

  const batchPreviewLabel = useMemo(() => {
    const p = batchPrefix.trimEnd();
    const s = Math.max(1, Number(batchStart) || 1);
    const c = Math.max(1, Math.min(20, Number(batchCount) || 1));
    const sep = p === 'Table' || batchPrefix.endsWith(' ') ? ' ' : '';
    return `${p}${sep}${s}`.trim() + ' to ' + `${p}${sep}${s + c - 1}`.trim();
  }, [batchPrefix, batchStart, batchCount]);

  return (
    <DashboardShell
      title="Tables & QR"
      subtitle="Manage outlet tables and printable QR codes for guest ordering."
      onOutletChanged={() => {
        setSuccessMessage(null);
        setError(null);
        setStatusFilter('ACTIVE');
        setLoading(true);
        void loadTables();
      }}
    >
      {error && (
        <Alert variant="destructive" className="mb-4 flex items-center justify-between gap-3">
          <AlertDescription>{error}</AlertDescription>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError(null)}
            className="shrink-0 opacity-75 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </Alert>
      )}

      {successMessage && (
        <Alert className="mb-4 flex items-center justify-between gap-3 border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200">
          <AlertDescription className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{successMessage}</span>
          </AlertDescription>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setSuccessMessage(null)}
            className="shrink-0 opacity-75 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </Alert>
      )}

      {/* Summary Bar + Table Controls */}
      <Card className="mb-5 border-border bg-card shadow-xs">
        <CardHeader className="pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base font-bold text-foreground">
                {activeOutletName ? `${activeOutletName} Tables` : 'Outlet Tables'}
              </CardTitle>
              <Badge variant="secondary" className="font-medium">
                {activeTablesCount} active • {activeQrCount} QR
              </Badge>
              {tables.length > 0 && (
                <Badge
                  data-testid="tables-live-status-summary"
                  variant="success"
                  className="font-medium"
                >
                  {liveStatusCounts.available} available · {liveStatusCounts.occupied} occupied
                  {liveStatusCounts.billRequested > 0
                    ? ` · ${liveStatusCounts.billRequested} bill req`
                    : ''}
                  {liveStatusCounts.reserved > 0 ? ` · ${liveStatusCounts.reserved} reserved` : ''}
                </Badge>
              )}
              {planQuota && (
                <Badge
                  data-testid="table-quota-pill"
                  variant={isAtTableLimit ? 'destructive' : 'warning'}
                  className="font-semibold"
                >
                  {liveStatusCounts.active} / {planQuota.maxTables} active ({planQuota.planName})
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {tables.length > 0 && (
                <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs font-semibold">
                  {(
                    [
                      { key: 'ACTIVE', label: `Active (${activeTablesCount})` },
                      { key: 'ALL', label: `All (${tables.length})` },
                      ...(inactiveTablesCount > 0
                        ? [{ key: 'INACTIVE' as const, label: `Inactive (${inactiveTablesCount})` }]
                        : []),
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={cn(
                        'rounded-md px-2.5 py-1 transition',
                        statusFilter === tab.key
                          ? 'bg-card text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {canManageTables && (
                <>
                  {tables.length < 12 && !isAtTableLimit && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="init-default-tables-btn"
                      disabled={initializingDefaults}
                      onClick={() => void handleInitializeDefaults()}
                      className="h-9 gap-1.5 text-xs font-semibold"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {initializingDefaults ? 'Setting up...' : 'Setup 12 Tables'}
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="open-batch-add-btn"
                    disabled={isAtTableLimit}
                    onClick={() => {
                      setBatchError(null);
                      setBatchStart(String(tables.length + 1));
                      setBatchModalOpen(true);
                    }}
                    className="h-9 gap-1.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Multiple
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="bulk-qr-pdf-btn"
                    onClick={handleBulkPdfDownload}
                    disabled={downloadingBulkPdf || activeQrCount === 0}
                    className="h-9 gap-1.5 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingBulkPdf ? 'Generating PDF...' : 'All QR PDF'}
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-0">
          {!canManageTables && (
            <p className="text-xs text-muted-foreground">
              Floor view: inspect live table status or print/download active QR codes. Managers and
              Owners can add, edit, or rotate table QRs.
            </p>
          )}

          {canManageTables && isAtTableLimit && planQuota && (
            <div
              data-testid="table-quota-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200"
            >
              <span>
                Plan limit reached: <strong>{planQuota.planName}</strong> allows up to{' '}
                <strong>{planQuota.maxTables}</strong> active tables ({liveStatusCounts.active}/
                {planQuota.maxTables} used).
              </span>
              <Link
                href="/dashboard/plan"
                className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
              >
                Upgrade Plan
              </Link>
            </div>
          )}

          <datalist id="tables-floor-sections">
            {sectionSuggestions.map((sec) => (
              <option key={sec} value={sec} />
            ))}
          </datalist>

          {canManageTables && (
            <form
              onSubmit={handleCreateTable}
              noValidate
              className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-[minmax(120px,150px)_minmax(140px,1fr)_minmax(140px,1fr)_96px_auto] lg:items-end"
            >
              <div className="space-y-1">
                <Label
                  htmlFor="new-table-number"
                  className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  Table Name / No.
                </Label>
                <Input
                  id="new-table-number"
                  ref={tableNumberInputRef}
                  value={tableNumber}
                  onChange={(e) => setTableNumber(e.target.value)}
                  placeholder="Table 1"
                  maxLength={20}
                />
              </div>

              <div className="space-y-1">
                <Label
                  htmlFor="new-table-label"
                  className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  Label (optional)
                </Label>
                <Input
                  id="new-table-label"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Optional note"
                  maxLength={60}
                />
              </div>

              <div className="space-y-1">
                <Label
                  htmlFor="new-table-section"
                  className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  Section (optional)
                </Label>
                <Input
                  id="new-table-section"
                  list="tables-floor-sections"
                  value={floorSection}
                  onChange={(e) => setFloorSection(e.target.value)}
                  placeholder="Section"
                  maxLength={60}
                />
              </div>

              <div className="space-y-1">
                <Label
                  htmlFor="new-table-seats"
                  className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  Seats
                </Label>
                <Input
                  id="new-table-seats"
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                />
              </div>

              <Button
                type="submit"
                disabled={creating || isAtTableLimit}
                data-testid="add-table-btn"
                className="h-10 gap-1.5 sm:col-span-2 lg:col-span-1"
              >
                <Plus className="h-4 w-4" />
                {creating ? 'Adding...' : 'Add Table'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Tables Grid */}
      {loading ? (
        <div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          data-testid="tables-loading-skeleton"
        >
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div
              key={n}
              className="h-64 animate-pulse rounded-2xl border border-border bg-card/70"
            />
          ))}
        </div>
      ) : tables.length === 0 ? (
        <Card
          data-testid="tables-empty-state"
          className="border-dashed border-border bg-card text-center"
        >
          <CardContent className="px-6 py-12">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <QrCode className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-bold text-foreground">
              No tables configured for {activeOutletName || 'this outlet'}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">
              Initialize 12 default tables (Table 1 to Table 12) or add tables manually to generate
              scannable QR codes.
            </p>
            {canManageTables && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <Button
                  type="button"
                  disabled={initializingDefaults || isAtTableLimit}
                  onClick={() => void handleInitializeDefaults()}
                  className="gap-1.5"
                >
                  <Plus className="h-4 w-4" />
                  {initializingDefaults ? 'Setting up...' : 'Setup 12 Tables'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => tableNumberInputRef.current?.focus()}
                >
                  Add Custom Table
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : filteredTables.length === 0 ? (
        <Card className="border-border bg-card">
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No {statusFilter.toLowerCase()} tables in this view.
            {statusFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className="ml-2 font-semibold text-primary hover:underline"
              >
                Show all ({tables.length})
              </button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTables.map((table) => {
            const liveStatus = getTableStatusMeta(table.status);
            const displayTitle = formatTableDisplayName(table.tableNumber);

            return (
              <Card
                key={table.id}
                data-testid={`table-card-${table.tableNumber}`}
                className={cn(
                  'flex flex-col border-border bg-card shadow-xs transition hover:border-border/80',
                  !table.isActive && 'bg-muted/30 opacity-75',
                )}
              >
                <CardContent className="flex flex-1 flex-col p-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-base font-bold text-foreground">{displayTitle}</h3>
                        {table.isActive && (
                          <Badge
                            data-testid={`table-status-badge-${table.tableNumber}`}
                            variant={liveStatus.variant}
                            className="text-[11px]"
                          >
                            {liveStatus.label}
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        {table.floorSection && (
                          <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                            {table.floorSection}
                          </Badge>
                        )}
                        {table.label && (
                          <span className="truncate font-medium text-foreground/80">
                            {table.label}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          {table.capacity}
                        </span>
                      </div>
                    </div>

                    {canManageTables ? (
                      <button
                        type="button"
                        onClick={() => handleToggleActive(table)}
                        title="Toggle active status"
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold transition',
                          table.isActive
                            ? 'bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-muted text-muted-foreground hover:bg-muted/80',
                        )}
                      >
                        {table.isActive ? 'Active' : 'Inactive'}
                      </button>
                    ) : (
                      <Badge variant="secondary" className="text-[11px]">
                        {table.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    )}
                  </div>

                  {/* QR Code Preview */}
                  <div className="my-3.5 flex flex-col items-center justify-center rounded-xl border border-border/70 bg-muted/20 py-3">
                    {table.activeQr ? (
                      <TableQrPreview
                        qrUrl={table.activeQr.qrUrl}
                        tableNumber={table.tableNumber}
                        size={140}
                        onClick={() => setViewQrTable(table)}
                      />
                    ) : (
                      <div className="flex h-[140px] w-40 flex-col items-center justify-center rounded-xl border border-dashed border-amber-500/40 bg-card px-3 text-center">
                        <Ban className="mb-1 h-4 w-4 text-amber-600" />
                        <span className="text-xs font-semibold text-foreground">QR Revoked</span>
                        {canManageTables && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={regeneratingTableId === table.id}
                            data-testid={`regenerate-qr-btn-${table.tableNumber}`}
                            onClick={() => void handleRegenerateQr(table)}
                            className="mt-2 h-7 px-2.5 text-[11px]"
                          >
                            <RefreshCw
                              className={cn(
                                'mr-1 h-3 w-3',
                                regeneratingTableId === table.id && 'animate-spin',
                              )}
                            />
                            {regeneratingTableId === table.id ? 'Generating...' : 'Regenerate'}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card QR Actions */}
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!table.activeQr}
                      onClick={() => setViewQrTable(table)}
                      aria-label={`View QR for ${displayTitle}`}
                      className="h-8 gap-1 px-2 text-xs"
                    >
                      <QrCode className="h-3.5 w-3.5 text-primary" />
                      Preview
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!table.activeQr || downloadingTableId === table.id}
                      onClick={() => void handleDownloadQrPng(table)}
                      aria-label={`Download QR for ${displayTitle}`}
                      className="h-8 gap-1 px-2 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingTableId === table.id ? '...' : 'Download'}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!table.activeQr}
                      onClick={() => void handlePrintQr(table)}
                      aria-label={`Print QR for ${displayTitle}`}
                      className="h-8 gap-1 px-2 text-xs"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print
                    </Button>
                  </div>

                  {/* Management Footer */}
                  {canManageTables && (
                    <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-border/70 pt-2.5 text-xs">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditModal(table)}
                        aria-label={`Edit ${displayTitle}`}
                        className="h-7 gap-1 px-2 text-xs"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmDeleteTable(table)}
                        aria-label={`Delete ${displayTitle}`}
                        className="h-7 gap-1 px-2 text-xs text-rose-600 hover:bg-rose-500/10 hover:text-rose-700"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* QR Preview & Security Modal */}
      <Dialog
        open={Boolean(viewQrTable && viewQrTable.activeQr)}
        onOpenChange={(open) => {
          if (!open) setViewQrTable(null);
        }}
      >
        <DialogContent onClose={() => setViewQrTable(null)} className="max-w-md">
          {viewQrTable && viewQrTable.activeQr && (
            <>
              <DialogHeader>
                <DialogTitle>{formatTableDisplayName(viewQrTable.tableNumber)} QR Code</DialogTitle>
                <DialogDescription>
                  {activeOutletName ? `${activeOutletName} • ` : ''}
                  {viewQrTable.label ? `${viewQrTable.label} • ` : ''}
                  {viewQrTable.capacity} seats • v{viewQrTable.activeQr.qrVersion}
                </DialogDescription>
              </DialogHeader>

              <div className="mt-2 flex flex-col items-center">
                <TableQrPreview
                  qrUrl={viewQrTable.activeQr.qrUrl}
                  tableNumber={viewQrTable.tableNumber}
                  size={220}
                />

                <div className="mt-4 w-full rounded-lg border border-border bg-muted/40 px-3 py-2 text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Guest Ordering Link
                  </p>
                  <p
                    data-testid="modal-qr-url"
                    className="mt-0.5 break-all font-mono text-xs text-foreground"
                  >
                    {viewQrTable.activeQr.qrUrl}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                <Button
                  type="button"
                  onClick={() => void handleDownloadQrPng(viewQrTable)}
                  className="gap-1.5"
                >
                  <Download className="h-4 w-4" />
                  Download PNG
                </Button>
                {canManageTables && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      downloadProtectedPdf(
                        `/tables/${viewQrTable.id}/qr-pdf`,
                        `ordino-table-${viewQrTable.tableNumber.replace(/[^a-zA-Z0-9_-]+/g, '-')}-qr.pdf`,
                      ).catch((err) => setError(err instanceof Error ? err.message : 'PDF failed'))
                    }
                    className="gap-1.5"
                  >
                    <FileDown className="h-4 w-4" />
                    Download PDF
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handlePrintQr(viewQrTable)}
                  className="gap-1.5"
                >
                  <Printer className="h-4 w-4" />
                  Print Sticker
                </Button>
                <a
                  href={extractTokenPath(viewQrTable.activeQr.qrUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 font-semibold text-foreground transition hover:bg-muted/50"
                >
                  <ExternalLink className="h-4 w-4 text-primary" />
                  Open Guest Menu
                </a>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => void handleCopyUrl(viewQrTable)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  {copiedId === viewQrTable.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedId === viewQrTable.id ? 'Copied Link' : 'Copy QR Link'}
                </button>

                {canManageTables && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      data-testid="open-revoke-qr-btn"
                      onClick={() => setConfirmRevokeTable(viewQrTable)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Revoke
                    </button>
                    <button
                      type="button"
                      data-testid="open-rotate-qr-btn"
                      onClick={() => setConfirmRotateTable(viewQrTable)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:underline"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Rotate Token
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Table Modal */}
      <Dialog
        open={Boolean(editingTable)}
        onOpenChange={(open) => {
          if (!open && !savingEdit) setEditingTable(null);
        }}
      >
        <DialogContent
          onClose={() => {
            if (!savingEdit) setEditingTable(null);
          }}
          className="max-w-md"
        >
          {editingTable && (
            <>
              <DialogHeader>
                <DialogTitle>Edit {formatTableDisplayName(editingTable.tableNumber)}</DialogTitle>
                <DialogDescription>
                  Update table details while keeping its active QR code working.
                </DialogDescription>
              </DialogHeader>

              {editError && (
                <Alert variant="destructive" className="mt-2">
                  <AlertDescription>{editError}</AlertDescription>
                </Alert>
              )}

              <form onSubmit={handleSaveEdit} noValidate className="mt-3 space-y-3.5">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold uppercase text-muted-foreground">
                    Table Name / No.
                  </Label>
                  <Input
                    value={editNumber}
                    onChange={(e) => setEditNumber(e.target.value)}
                    maxLength={20}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold uppercase text-muted-foreground">
                    Label (optional)
                  </Label>
                  <Input
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    placeholder="Optional note"
                    maxLength={60}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold uppercase text-muted-foreground">
                    Section (optional)
                  </Label>
                  <Input
                    list="tables-floor-sections"
                    value={editFloorSection}
                    onChange={(e) => setEditFloorSection(e.target.value)}
                    placeholder="Section"
                    maxLength={60}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold uppercase text-muted-foreground">
                    Seating Capacity
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    step={1}
                    value={editCapacity}
                    onChange={(e) => setEditCapacity(e.target.value)}
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                  />
                  Table Active (accepting QR orders)
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={savingEdit}
                    onClick={() => setEditingTable(null)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={savingEdit} data-testid="save-table-edit-btn">
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <Dialog
        open={Boolean(confirmDeleteTable)}
        onOpenChange={(open) => {
          if (!open && !deletingTable) setConfirmDeleteTable(null);
        }}
      >
        <DialogContent
          onClose={() => {
            if (!deletingTable) setConfirmDeleteTable(null);
          }}
          className="max-w-md"
        >
          {confirmDeleteTable && (
            <>
              <DialogHeader>
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-500/10 text-rose-600">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div>
                    <DialogTitle>
                      Delete {formatTableDisplayName(confirmDeleteTable.tableNumber)}?
                    </DialogTitle>
                    <DialogDescription className="mt-1">
                      This removes the table and invalidates its QR code immediately. Tables with
                      past dining history cannot be deleted and should be marked Inactive instead.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <div className="flex justify-end gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={deletingTable}
                  onClick={() => setConfirmDeleteTable(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deletingTable}
                  data-testid="confirm-delete-table-btn"
                  onClick={() => void handleConfirmDelete()}
                >
                  {deletingTable ? 'Deleting...' : 'Confirm Delete'}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Rotate QR Confirmation Modal */}
      <Dialog
        open={Boolean(confirmRotateTable)}
        onOpenChange={(open) => {
          if (!open && !rotatingQr) setConfirmRotateTable(null);
        }}
      >
        <DialogContent
          onClose={() => {
            if (!rotatingQr) setConfirmRotateTable(null);
          }}
          className="max-w-md"
        >
          {confirmRotateTable && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Rotate QR Token for {formatTableDisplayName(confirmRotateTable.tableNumber)}?
                </DialogTitle>
                <DialogDescription className="mt-1">
                  Existing printed QR stickers for this table will stop working immediately after
                  rotation.
                </DialogDescription>
              </DialogHeader>
              <div className="flex justify-end gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={rotatingQr}
                  onClick={() => setConfirmRotateTable(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={rotatingQr}
                  data-testid="confirm-rotate-qr-btn"
                  onClick={() => void handleConfirmRotateQr()}
                >
                  {rotatingQr ? 'Rotating...' : 'Rotate QR Token'}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Revoke QR Confirmation Modal */}
      <Dialog
        open={Boolean(confirmRevokeTable)}
        onOpenChange={(open) => {
          if (!open && !revokingQr) setConfirmRevokeTable(null);
        }}
      >
        <DialogContent
          onClose={() => {
            if (!revokingQr) setConfirmRevokeTable(null);
          }}
          className="max-w-md"
        >
          {confirmRevokeTable && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Revoke QR Token for {formatTableDisplayName(confirmRevokeTable.tableNumber)}?
                </DialogTitle>
                <DialogDescription className="mt-1">
                  Printed QR stickers for this table will stop accepting guest scans immediately
                  until regenerated.
                </DialogDescription>
              </DialogHeader>
              <div className="flex justify-end gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={revokingQr}
                  onClick={() => setConfirmRevokeTable(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={revokingQr}
                  data-testid="confirm-revoke-qr-btn"
                  onClick={() => void handleConfirmRevokeQr()}
                >
                  {revokingQr ? 'Revoking...' : 'Confirm Revoke QR'}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Batch Add Multiple Tables Modal */}
      <Dialog
        open={batchModalOpen}
        onOpenChange={(open) => {
          if (!open && !batchCreating) setBatchModalOpen(false);
        }}
      >
        <DialogContent
          onClose={() => {
            if (!batchCreating) setBatchModalOpen(false);
          }}
          className="max-w-md"
        >
          <DialogHeader>
            <DialogTitle>Add Multiple Tables</DialogTitle>
            <DialogDescription>
              Create sequential tables with unique scannable QR codes.
            </DialogDescription>
          </DialogHeader>

          {batchError && (
            <Alert variant="destructive" className="mt-2">
              <AlertDescription>{batchError}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleBatchCreateTables} noValidate className="mt-3 space-y-3.5">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">
                  Prefix
                </Label>
                <Input
                  value={batchPrefix}
                  onChange={(e) => setBatchPrefix(e.target.value)}
                  placeholder="Table "
                  maxLength={12}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">
                  Start #
                </Label>
                <Input
                  type="number"
                  min={1}
                  max={999}
                  value={batchStart}
                  onChange={(e) => setBatchStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">
                  Count
                </Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={batchCount}
                  onChange={(e) => setBatchCount(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">
                  Section (optional)
                </Label>
                <Input
                  list="tables-floor-sections"
                  value={batchSection}
                  onChange={(e) => setBatchSection(e.target.value)}
                  placeholder="Optional"
                  maxLength={60}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">
                  Seats Each
                </Label>
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={batchCapacity}
                  onChange={(e) => setBatchCapacity(e.target.value)}
                />
              </div>
            </div>

            <div className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              Preview: <span className="font-semibold text-foreground">{batchPreviewLabel}</span>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={batchCreating}
                onClick={() => setBatchModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={batchCreating}
                data-testid="confirm-batch-add-btn"
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" />
                {batchCreating ? 'Creating...' : 'Create Tables'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
