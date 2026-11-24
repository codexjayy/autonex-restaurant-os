'use client';

import * as React from 'react';
import { DashboardShell } from '@/components/dashboard-shell';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  useToast,
} from '@autonex/ui';
import {
  Printer,
  Plus,
  RefreshCw,
  Trash2,
  Sliders,
  DollarSign,
  ScanBarcode,
  Monitor,
  CheckCircle,
} from 'lucide-react';
import { barcodeScanner } from '@/features/hardware/lib/barcode-scanner';
import { customerDisplay } from '@/features/hardware/lib/customer-display';
import { getStoredSession } from '@/lib/api-client';

interface PrinterDeviceItem {
  id: string;
  name: string;
  connectionType: 'BROWSER' | 'NETWORK' | 'USB' | 'BLUETOOTH';
  ipAddress?: string | null;
  port: number;
  paperWidth: 'WIDTH_58MM' | 'WIDTH_80MM';
  station: 'ALL' | 'MAIN_KITCHEN' | 'BAR' | 'BAKERY' | 'DESSERTS' | 'BILLING';
  isDefaultReceipt: boolean;
  isDefaultKot: boolean;
  isActive: boolean;
}

export default function PrintersSettingsPage() {
  const { toast } = useToast();
  const [printers, setPrinters] = React.useState<PrinterDeviceItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [activeOutletId, setActiveOutletId] = React.useState<string>('');
  const [modalOpen, setModalOpen] = React.useState(false);
  const [testResult, setTestResult] = React.useState<any | null>(null);
  const [lastScannedBarcode, setLastScannedBarcode] = React.useState<string | null>(null);

  // Form state
  const [formData, setFormData] = React.useState({
    name: '',
    connectionType: 'BROWSER' as PrinterDeviceItem['connectionType'],
    ipAddress: '',
    port: 9100,
    paperWidth: 'WIDTH_80MM' as PrinterDeviceItem['paperWidth'],
    station: 'BILLING' as PrinterDeviceItem['station'],
    isDefaultReceipt: false,
    isDefaultKot: false,
  });

  const loadPrinters = React.useCallback(
    async (outletId: string) => {
      if (!outletId) return;
      try {
        setIsLoading(true);
        const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
        const res = await fetch(`/api/v1/printers?outletId=${outletId}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const data = await res.json();
          setPrinters(data);
        }
      } catch {
        toast.error('Failed to load printers');
      } finally {
        setIsLoading(false);
      }
    },
    [toast],
  );

  React.useEffect(() => {
    const session = getStoredSession();
    if (session?.user.outletId) {
      setActiveOutletId(session.user.outletId);
      loadPrinters(session.user.outletId);
    }

    // Attach barcode scanner listener
    const unsubscribeScanner = barcodeScanner.onScan((code) => {
      setLastScannedBarcode(code);
      toast.info(`Barcode Scanned: ${code}`);
    });

    return () => unsubscribeScanner();
  }, [loadPrinters, toast]);

  const handleCreatePrinter = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/v1/printers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          outletId: activeOutletId,
          ...formData,
          port: Number(formData.port),
        }),
      });

      if (!res.ok) throw new Error('Failed to create printer');

      toast.success('Printer added successfully');
      setModalOpen(false);
      loadPrinters(activeOutletId);
    } catch (err: any) {
      toast.error(err?.message || 'Error creating printer');
    }
  };

  const handleDeletePrinter = async (id: string) => {
    if (!confirm('Are you sure you want to remove this printer?')) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/v1/printers/${id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        toast.success('Printer removed');
        loadPrinters(activeOutletId);
      }
    } catch {
      toast.error('Failed to delete printer');
    }
  };

  const handleTestPrint = async (id: string) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/v1/printers/${id}/test-print`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const result = await res.json();
        setTestResult(result);
        toast.success('Test print sent');
      }
    } catch {
      toast.error('Test print failed');
    }
  };

  const handleKickDrawer = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/v1/printers/kick-drawer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          outletId: activeOutletId,
          reason: 'Hardware test diagnostic from Settings',
        }),
      });
      if (res.ok) {
        toast.success('Cash drawer solenoid kick triggered');
      }
    } catch {
      toast.error('Cash drawer kick failed');
    }
  };

  return (
    <DashboardShell
      title="Printers & Hardware"
      subtitle="ESC/POS thermal printers, kitchen station routing, cash drawer solenoids, and barcode scanners"
      onOutletChanged={(outletId) => {
        setActiveOutletId(outletId);
        loadPrinters(outletId);
      }}
    >
      <div className="space-y-6">
        {/* Top Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              variant="default"
              size="sm"
              onClick={() => {
                setFormData({
                  name: '',
                  connectionType: 'BROWSER',
                  ipAddress: '',
                  port: 9100,
                  paperWidth: 'WIDTH_80MM',
                  station: 'BILLING',
                  isDefaultReceipt: false,
                  isDefaultKot: false,
                });
                setModalOpen(true);
              }}
              className="gap-2"
            >
              <Plus className="h-4 w-4" />
              Add Printer
            </Button>
            <Button variant="outline" size="sm" onClick={handleKickDrawer} className="gap-2">
              <DollarSign className="h-4 w-4 text-emerald-600" />
              Test Cash Drawer Kick
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => customerDisplay.openCfdWindow()}
              className="gap-2"
            >
              <Monitor className="h-4 w-4 text-sky-600" />
              Launch CFD Window
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => loadPrinters(activeOutletId)}
            className="gap-1.5 text-xs text-muted-foreground"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        {/* Live Barcode Scanner Test Pad */}
        <div className="p-4 rounded-xl border border-dashed border-border bg-card/60 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ScanBarcode className="h-5 w-5 text-orange-500" />
            <div>
              <div className="text-sm font-semibold">Handheld Scanner Diagnostic</div>
              <div className="text-xs text-muted-foreground">
                Point any USB or Bluetooth barcode scanner and pull the trigger.
              </div>
            </div>
          </div>
          <div className="font-mono text-xs bg-muted px-3 py-1.5 rounded-lg border border-border">
            {lastScannedBarcode ? (
              <span className="text-emerald-500 font-bold">Scanned: {lastScannedBarcode}</span>
            ) : (
              <span className="text-muted-foreground">Waiting for scan event...</span>
            )}
          </div>
        </div>

        {/* Printers Table */}
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 font-semibold text-muted-foreground">
              <tr>
                <th className="p-3.5">Printer Name</th>
                <th className="p-3.5">Connection</th>
                <th className="p-3.5">Station</th>
                <th className="p-3.5">Paper Width</th>
                <th className="p-3.5">Role Defaults</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted-foreground">
                    Loading registered devices...
                  </td>
                </tr>
              ) : printers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted-foreground">
                    No printers registered yet for this outlet. Add your first thermal printer.
                  </td>
                </tr>
              ) : (
                printers.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/20 transition-colors">
                    <td className="p-3.5 font-bold flex items-center gap-2">
                      <Printer className="h-4 w-4 text-orange-500" />
                      <span>{p.name}</span>
                    </td>
                    <td className="p-3.5">
                      <Badge variant="outline" className="text-[10px]">
                        {p.connectionType} {p.ipAddress ? `(${p.ipAddress}:${p.port})` : ''}
                      </Badge>
                    </td>
                    <td className="p-3.5">
                      <Badge variant="info" className="text-[10px]">
                        {p.station}
                      </Badge>
                    </td>
                    <td className="p-3.5">
                      <span>{p.paperWidth === 'WIDTH_58MM' ? '58mm' : '80mm'}</span>
                    </td>
                    <td className="p-3.5 space-x-1.5">
                      {p.isDefaultReceipt && (
                        <Badge variant="default" className="text-[10px] bg-emerald-600">
                          Default Receipt
                        </Badge>
                      )}
                      {p.isDefaultKot && (
                        <Badge variant="default" className="text-[10px] bg-sky-600">
                          Default KOT
                        </Badge>
                      )}
                    </td>
                    <td className="p-3.5 text-right space-x-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleTestPrint(p.id)}
                        className="text-xs h-7 px-2"
                      >
                        Test Print
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeletePrinter(p.id)}
                        className="text-xs h-7 px-2 text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Printer Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent onClose={() => setModalOpen(false)} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sliders className="h-5 w-5 text-orange-500" />
              Register Thermal Printer
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreatePrinter} className="space-y-4 text-xs py-2">
            <div>
              <label className="font-semibold block mb-1">Printer Name</label>
              <Input
                required
                placeholder="e.g. Main Kitchen 80mm Thermal"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Connection Type</label>
                <Select
                  value={formData.connectionType}
                  onChange={(e) =>
                    setFormData({ ...formData, connectionType: e.target.value as any })
                  }
                >
                  <option value="BROWSER">Browser (System Print)</option>
                  <option value="NETWORK">Network (Raw TCP 9100)</option>
                  <option value="USB">WebUSB (Direct)</option>
                  <option value="BLUETOOTH">WebBluetooth</option>
                </Select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Station Routing</label>
                <Select
                  value={formData.station}
                  onChange={(e) => setFormData({ ...formData, station: e.target.value as any })}
                >
                  <option value="BILLING">Billing / Cashier</option>
                  <option value="MAIN_KITCHEN">Main Kitchen</option>
                  <option value="BAR">Bar</option>
                  <option value="BAKERY">Bakery</option>
                  <option value="DESSERTS">Desserts</option>
                  <option value="ALL">All Stations</option>
                </Select>
              </div>
            </div>
            {formData.connectionType === 'NETWORK' && (
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="font-semibold block mb-1">IP Address</label>
                  <Input
                    required
                    placeholder="192.168.1.200"
                    value={formData.ipAddress}
                    onChange={(e) => setFormData({ ...formData, ipAddress: e.target.value })}
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Port</label>
                  <Input
                    type="number"
                    value={formData.port}
                    onChange={(e) => setFormData({ ...formData, port: Number(e.target.value) })}
                  />
                </div>
              </div>
            )}
            <div>
              <label className="font-semibold block mb-1">Paper Roll Width</label>
              <Select
                value={formData.paperWidth}
                onChange={(e) => setFormData({ ...formData, paperWidth: e.target.value as any })}
              >
                <option value="WIDTH_80MM">80mm (Standard POS, 48 cols)</option>
                <option value="WIDTH_58MM">58mm (Compact Mobile, 32 cols)</option>
              </Select>
            </div>
            <div className="space-y-2 pt-2 border-t border-border">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.isDefaultReceipt}
                  onChange={(e) => setFormData({ ...formData, isDefaultReceipt: e.target.checked })}
                  className="rounded border-border text-orange-500"
                />
                <span>Set as default customer receipt printer</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.isDefaultKot}
                  onChange={(e) => setFormData({ ...formData, isDefaultKot: e.target.checked })}
                  className="rounded border-border text-orange-500"
                />
                <span>Set as default kitchen order ticket (KOT) printer</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="default">
                Save Printer
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Test Print Result Diagnostic Dialog */}
      <Dialog open={!!testResult} onOpenChange={() => setTestResult(null)}>
        <DialogContent onClose={() => setTestResult(null)} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-600">
              <CheckCircle className="h-5 w-5" />
              ESC/POS Test Slip Generated
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <p className="text-muted-foreground">
              Binary ESC/POS sequence generated with paper cut and diagnostic barcode:
            </p>
            <div className="p-3 rounded-lg bg-muted border border-border font-mono text-[11px] space-y-1">
              <div>Printer: {testResult?.printerName}</div>
              <div>Connection: {testResult?.connectionType}</div>
              <div>Paper Width: {testResult?.paperWidth}</div>
              <div>Byte Payload: {testResult?.byteLength} bytes</div>
              <div>Timestamp: {testResult?.timestamp}</div>
            </div>
            <div className="flex justify-end pt-2">
              <Button variant="default" size="sm" onClick={() => setTestResult(null)}>
                Done
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
