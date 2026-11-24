/**
 * Network ESC/POS Thermal Printer Driver for ORDINO POS / AutoNex Restaurant OS
 *
 * Communicates with Network TCP/IP thermal printers (Epson, TVS, Bixolon on port 9100)
 * via direct fetch / local relay proxy bridge.
 */

export class NetworkPrinterDriver {
  /**
   * Send ESC/POS raw byte payload to network printer
   * @param ipAddress IP address of the thermal printer (e.g. "192.168.1.200")
   * @param port Raw printer port (standard 9100)
   * @param data Binary ESC/POS bytes
   * @param relayHost Local on-premise print relay host (defaults to window.location.hostname:4001)
   */
  async printToNetworkPrinter(
    ipAddress: string,
    port = 9100,
    data: Uint8Array,
    relayHost?: string,
  ): Promise<{ success: boolean; message: string }> {
    const base64Data = Buffer.from(data).toString('base64');
    const host =
      relayHost ||
      (typeof window !== 'undefined' ? `${window.location.hostname}:4001` : 'localhost:4001');

    try {
      // Send to local lightweight LAN printer proxy bridge
      const response = await fetch(`http://${host}/print`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip: ipAddress,
          port,
          data: base64Data,
        }),
      });

      if (!response.ok) {
        throw new Error(`Relay returned status ${response.status}`);
      }

      return { success: true, message: `Dispatched to ${ipAddress}:${port}` };
    } catch (err: any) {
      console.warn(`[NetworkPrinter] Direct relay connection to ${host} failed:`, err?.message);
      return {
        success: false,
        message: `Network relay offline on ${host}. Ensure local LAN relay agent is running.`,
      };
    }
  }
}

export const networkPrinter = new NetworkPrinterDriver();
