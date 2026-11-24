/**
 * Customer-Facing Display (CFD) Controller for ORDINO POS / AutoNex Restaurant OS
 *
 * Drives secondary monitor or customer tablet display in dual-screen checkout terminals.
 * Uses window.open with BroadcastChannel / localStorage sync.
 */

export interface CfdCartItem {
  name: string;
  quantity: number;
  pricePaise: number;
  totalPaise: number;
}

export interface CfdState {
  restaurantName: string;
  items: CfdCartItem[];
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
  upiQrString?: string;
  status: 'ACTIVE_ORDER' | 'PAYMENT_PENDING' | 'SETTLED' | 'IDLE';
}

export class CustomerDisplayController {
  private cfdWindow: Window | null = null;
  private channel: BroadcastChannel | null = null;

  constructor() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      this.channel = new BroadcastChannel('ordino_cfd_channel');
    }
  }

  openCfdWindow(): boolean {
    if (typeof window === 'undefined') return false;

    // Check if window is already open and not closed
    if (this.cfdWindow && !this.cfdWindow.closed) {
      this.cfdWindow.focus();
      return true;
    }

    // Open CFD popup on secondary screen
    const screenWidth = window.screen.availWidth || 1024;
    const leftPos = window.screenX + screenWidth; // Target right monitor

    this.cfdWindow = window.open(
      '/cfd',
      'OrdinoCustomerDisplay',
      `width=1024,height=768,left=${leftPos},top=0,menubar=no,toolbar=no,location=no,status=no`,
    );

    return !!this.cfdWindow;
  }

  updateDisplay(state: CfdState): void {
    if (this.channel) {
      this.channel.postMessage({ type: 'UPDATE_CFD_STATE', payload: state });
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem('ordino_cfd_live_state', JSON.stringify(state));
    }
  }

  closeCfdWindow(): void {
    if (this.cfdWindow && !this.cfdWindow.closed) {
      this.cfdWindow.close();
      this.cfdWindow = null;
    }
  }
}

export const customerDisplay = new CustomerDisplayController();
