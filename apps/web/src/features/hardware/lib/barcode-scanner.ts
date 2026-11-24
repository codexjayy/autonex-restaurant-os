/**
 * Barcode & QR Scanner HID Listener for ORDINO POS / AutoNex Restaurant OS
 *
 * Captures rapid keyboard wedge scan streams from handheld USB and Bluetooth
 * 1D/2D barcode scanners (e.g. Honeywell, Zebra, TVS, Syble).
 *
 * Scanners emit keystrokes at superhuman speed (< 50ms per key) followed by Enter.
 */

export type BarcodeScanHandler = (scannedCode: string) => void;

export class BarcodeScannerListener {
  private buffer: string = '';
  private lastKeyTime: number = 0;
  private maxIntervalMs: number = 50; // Max time between scanner keystrokes
  private handlers: Set<BarcodeScanHandler> = new Set();
  private isListening = false;

  constructor() {
    this.handleKeyDown = this.handleKeyDown.bind(this);
  }

  startListening(): void {
    if (this.isListening || typeof window === 'undefined') return;
    window.addEventListener('keydown', this.handleKeyDown, true);
    this.isListening = true;
  }

  stopListening(): void {
    if (!this.isListening || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.handleKeyDown, true);
    this.isListening = false;
    this.buffer = '';
  }

  onScan(handler: BarcodeScanHandler): () => void {
    this.handlers.add(handler);
    if (!this.isListening) {
      this.startListening();
    }
    return () => {
      this.handlers.delete(handler);
      if (this.handlers.size === 0) {
        this.stopListening();
      }
    };
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const now = Date.now();
    const interval = now - this.lastKeyTime;

    // If typing into an input/textarea and interval is human-speed (> 60ms), let it pass
    const target = event.target as HTMLElement | null;
    const isTextInput =
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

    if (interval > this.maxIntervalMs && this.buffer.length > 0) {
      // Too slow to be a scanner -> clear buffer
      this.buffer = '';
    }

    this.lastKeyTime = now;

    if (event.key === 'Enter') {
      if (this.buffer.length >= 3) {
        // Valid barcode detected!
        const scanned = this.buffer.trim();
        this.buffer = '';
        if (isTextInput) {
          event.preventDefault();
          event.stopPropagation();
        }
        this.emitScan(scanned);
      }
      this.buffer = '';
      return;
    }

    // Only collect printable characters
    if (event.key.length === 1) {
      this.buffer += event.key;
    }
  }

  private emitScan(code: string): void {
    this.handlers.forEach((handler) => {
      try {
        handler(code);
      } catch (err) {
        console.error('[BarcodeScanner] Error in scan handler:', err);
      }
    });
  }
}

export const barcodeScanner = new BarcodeScannerListener();
