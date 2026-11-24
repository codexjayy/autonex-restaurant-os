/**
 * WebBluetooth Thermal Printer Driver for ORDINO POS / AutoNex Restaurant OS
 *
 * Communicates with mobile Bluetooth thermal printers (belt printers, handheld waiter printers)
 * using standard Bluetooth Serial Port Profile (SPP) / printer GATT services.
 */

// Common Bluetooth Printer Service UUIDs
const BT_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
];

export class WebBluetoothPrinterDriver {
  private device: any = null;
  private characteristic: any = null;

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  async requestPrinter(): Promise<any> {
    if (!this.isSupported()) {
      throw new Error(
        'WebBluetooth is not supported in this browser. Use Chrome on Android, Windows or macOS.',
      );
    }

    try {
      const device = await (navigator as any).bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: BT_PRINTER_SERVICES,
      });
      this.device = device;
      return device;
    } catch (err: any) {
      if (err?.name === 'NotFoundError') {
        return null;
      }
      throw err;
    }
  }

  async connect(): Promise<boolean> {
    if (!this.device) {
      await this.requestPrinter();
    }
    if (!this.device) {
      throw new Error('No Bluetooth device selected');
    }

    const server = await this.device.gatt.connect();

    // Iterate through known printer GATT services
    for (const serviceUuid of BT_PRINTER_SERVICES) {
      try {
        const service = await server.getPrimaryService(serviceUuid);
        const characteristics = await service.getCharacteristics();
        const writeChar = characteristics.find(
          (c: any) => c.properties.write || c.properties.writeWithoutResponse,
        );
        if (writeChar) {
          this.characteristic = writeChar;
          return true;
        }
      } catch {
        // Try next UUID
      }
    }

    throw new Error('Compatible Bluetooth printer write characteristic not found');
  }

  async sendRawData(bytes: Uint8Array): Promise<boolean> {
    if (!this.characteristic) {
      await this.connect();
    }
    if (!this.characteristic) {
      throw new Error('Bluetooth connection not established');
    }

    // Bluetooth MTU limit typically 20-100 bytes
    const MTU_CHUNK = 40;
    for (let offset = 0; offset < bytes.length; offset += MTU_CHUNK) {
      const chunk = bytes.slice(offset, offset + MTU_CHUNK);
      if (this.characteristic.writeValueWithoutResponse) {
        await this.characteristic.writeValueWithoutResponse(chunk);
      } else {
        await this.characteristic.writeValue(chunk);
      }
    }

    return true;
  }

  async disconnect(): Promise<void> {
    if (this.device && this.device.gatt?.connected) {
      this.device.gatt.disconnect();
      this.device = null;
      this.characteristic = null;
    }
  }
}

export const webBluetoothPrinter = new WebBluetoothPrinterDriver();
