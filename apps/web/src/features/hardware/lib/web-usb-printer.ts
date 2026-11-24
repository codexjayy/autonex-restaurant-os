/**
 * WebUSB Thermal Printer Driver for ORDINO POS / AutoNex Restaurant OS
 *
 * Communicates with USB thermal receipt printers (Epson, TVS, Posiflex, NGX)
 * directly via browser WebUSB API without local OS print spools.
 */

export class WebUsbPrinterDriver {
  private device: any = null;
  private endpointOut: number = 1;

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'usb' in navigator;
  }

  async requestPrinter(): Promise<any> {
    if (!this.isSupported()) {
      throw new Error('WebUSB is not supported in this browser environment. Use Chrome or Edge.');
    }

    try {
      // Filter for USB Printer Class (classCode: 7)
      const device = await (navigator as any).usb.requestDevice({
        filters: [{ classCode: 7 }],
      });
      this.device = device;
      return device;
    } catch (err: any) {
      if (err?.name === 'NotFoundError') {
        return null; // User cancelled
      }
      throw err;
    }
  }

  async connect(device?: any): Promise<boolean> {
    const target = device || this.device;
    if (!target) {
      throw new Error('No USB device selected');
    }

    await target.open();
    if (target.configuration === null) {
      await target.selectConfiguration(1);
    }

    // Find the printer interface
    const printerInterface = target.configuration?.interfaces.find((iface: any) =>
      iface.alternates?.some((alt: any) => alt.interfaceClass === 7),
    );

    const interfaceNumber = printerInterface?.interfaceNumber ?? 0;
    await target.claimInterface(interfaceNumber);

    // Locate OUT bulk endpoint
    const endpoint = printerInterface?.alternates?.[0]?.endpoints?.find(
      (ep: any) => ep.direction === 'out' && ep.type === 'bulk',
    );
    this.endpointOut = endpoint?.endpointNumber ?? 1;
    this.device = target;
    return true;
  }

  async sendRawData(bytes: Uint8Array): Promise<boolean> {
    if (!this.device || !this.device.opened) {
      await this.connect();
    }

    if (!this.device) {
      throw new Error('USB Printer connection not established');
    }

    // Chunk data in 64-byte blocks for USB endpoint stability
    const CHUNK_SIZE = 64;
    for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
      const chunk = bytes.slice(offset, offset + CHUNK_SIZE);
      await this.device.transferOut(this.endpointOut, chunk);
    }

    return true;
  }

  async close(): Promise<void> {
    if (this.device && this.device.opened) {
      await this.device.close();
      this.device = null;
    }
  }
}

export const webUsbPrinter = new WebUsbPrinterDriver();
