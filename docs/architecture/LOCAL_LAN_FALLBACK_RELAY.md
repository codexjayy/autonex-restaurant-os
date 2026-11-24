# ORDINO — Local LAN Fallback Relay Architecture

**Product:** ORDINO — Powered by AutoNex Technologies  
**Module:** Phase 3: Offline-First & Hardware Layer  
**Component:** Zero-Dependency On-Premise LAN Relay (`scripts/lan-relay.cjs`)

---

## 1. Problem Statement & Context

In high-volume Indian dining and quick-service operations, optical fibre or 4G WAN internet connectivity frequently suffers intermittent disruptions due to ISP drops, roadwork cuts, or weather.

Traditional cloud POS architectures completely freeze when the internet drops. For a running restaurant, this causes:

- Kitchen staff stop receiving orders.
- Waiters cannot punch KOT tickets.
- Cashiers cannot print thermal receipts or trigger the cash drawer.
- Billing is halted, generating chaos during peak rush.

---

## 2. Solution: The ORDINO Local LAN Fallback Architecture

ORDINO employs a **Hybrid Edge-Mesh** model:

1. **Normal Connected Mode:**
   - Waiter tablets, POS terminals, and KDS screens communicate with the cloud NestJS API and WebSockets.
   - Outbox events sync to cloud PostgreSQL.
2. **Disconnected WAN Fallback Mode (Wi-Fi Router UP, Internet DOWN):**
   - Waiter tablets and POS terminals detect WAN disconnection within 3 seconds.
   - The primary counter POS terminal runs a lightweight local relay daemon on port `4001` (`scripts/lan-relay.cjs`).
   - Tablets connect directly over the local Wi-Fi router subnet (`192.168.1.x`).
   - KOT tickets are broadcast directly to KDS tablets over local Server-Sent Events (`GET /kds/stream`).
   - Thermal print jobs are forwarded via raw TCP socket directly to thermal printer IP addresses on port `9100`.
   - Cash transactions, tokens, and billing records are stored in browser **IndexedDB** (`outbox` store).
3. **Reconnection & Catch-Up Mode (WAN Internet Restored):**
   - The client `SyncManager` detects network restoration via browser `online` events and polling heartbeats.
   - Idempotent mutations are replayed sequentially in FIFO order to `POST /api/v1/sync/batch`.
   - The cloud database validates idempotency keys, prevents double charges, updates inventory, and confirms state with zero data loss or duplicate invoices.

---

## 3. Architecture Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Waiter as Waiter Tablet (Offline)
    participant Relay as Local LAN Relay (Port 4001)
    participant KDS as Kitchen KDS (Local Wi-Fi)
    participant Printer as Network Thermal Printer (Port 9100)
    participant Cloud as ORDINO Cloud API

    Note over Waiter,Cloud: WAN Internet Drops (Wi-Fi Router Still Live)
    Waiter->>Waiter: Enqueue Order in IndexedDB Outbox
    Waiter->>Relay: POST /sync/ticket (Local IP:4001)
    Relay->>KDS: SSE Push: NEW_KOT_TICKET
    KDS->>KDS: Web Audio Synthesized Chime (Plays Alert)
    Waiter->>Relay: POST /print (Base64 ESC/POS)
    Relay->>Printer: Raw TCP Socket connect (Port 9100)
    Printer-->>Relay: Paper Cut & Ticket Printed

    Note over Waiter,Cloud: WAN Internet Restored
    Waiter->>Cloud: POST /api/v1/sync/batch (Idempotent Outbox)
    Cloud->>Cloud: Deduplicate idempotencyKey in PostgreSQL
    Cloud-->>Waiter: 200 OK (Batch Synchronized)
    Waiter->>Waiter: Purge Synced Outbox from IndexedDB
```

---

## 4. Relay Server Specification (`scripts/lan-relay.cjs`)

- **Runtime:** Built-in Node.js `http` and `net` modules (zero external npm dependencies).
- **Default Port:** `4001`
- **Endpoints:**
  - `GET /health`: Returns relay uptime, connected KDS clients, and cached ticket count.
  - `POST /print`: Accepts `{ ip, port: 9100, data: base64 }` and forwards binary ESC/POS byte buffers directly to network printers.
  - `POST /sync/ticket`: Ingests offline KOT ticket and broadcasts to all listening KDS screens.
  - `GET /kds/stream`: Server-Sent Events (SSE) feed delivering live tickets to kitchen screens.

---

## 5. Deployment & Execution Runbook

To start the local relay on the counter Windows POS machine:

```bash
# In PowerShell / Command Prompt
node scripts/lan-relay.cjs
```

Output:

```text
[ORDINO] Local LAN Fallback Relay Server listening on http://0.0.0.0:4001
- Health Check: http://localhost:4001/health
- TCP ESC/POS Forwarding: POST http://localhost:4001/print
- Offline KOT Stream: GET http://localhost:4001/kds/stream
```
