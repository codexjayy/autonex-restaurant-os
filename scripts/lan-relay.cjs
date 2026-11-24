/**
 * ORDINO Local LAN Fallback Relay Server
 *
 * Runs on the primary POS counter terminal (port 4001).
 * When external internet (WAN) drops but local Wi-Fi router remains operational:
 * 1. Forwards raw ESC/POS print jobs directly to local network thermal printers on port 9100.
 * 2. Caches and broadcasts local KOT tickets between Waiter tablets and KDS tablets via HTTP/SSE.
 * 3. Zero external dependencies (uses Node.js built-in 'http' and 'net' modules).
 */

const http = require('http');
const net = require('net');

const PORT = process.env.LAN_RELAY_PORT || 4001;
const localKotTickets = [];
const sseClients = [];

const server = http.createServer((req, res) => {
  // CORS Headers for local Wi-Fi tablets
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  // Health endpoint
  if (req.method === 'GET' && url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'UP',
        mode: 'LAN_FALLBACK_RELAY',
        uptime: process.uptime(),
        connectedKdsClients: sseClients.length,
        cachedTicketsCount: localKotTickets.length,
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }

  // Raw ESC/POS print forwarding to TCP port 9100
  if (req.method === 'POST' && url.pathname === '/print') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        const { ip, port = 9100, data } = payload;

        if (!ip || !data) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Missing target printer ip or data' }));
          return;
        }

        const buffer = Buffer.from(data, 'base64');
        const socket = new net.Socket();
        socket.setTimeout(4000);

        socket.connect(port, ip, () => {
          socket.write(buffer, () => {
            socket.end();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                success: true,
                message: `Dispatched ${buffer.length} bytes to ${ip}:${port}`,
              }),
            );
          });
        });

        socket.on('error', (err) => {
          socket.destroy();
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              error: `TCP printer connection error to ${ip}:${port}`,
              details: err.message,
            }),
          );
        });

        socket.on('timeout', () => {
          socket.destroy();
          res.writeHead(504, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `Connection to printer ${ip}:${port} timed out` }));
        });
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON request payload' }));
      }
    });
    return;
  }

  // Local KOT Ticket Broadcast (Waiter -> Relay -> KDS)
  if (req.method === 'POST' && url.pathname === '/sync/ticket') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      try {
        const ticket = JSON.parse(body);
        ticket.relayedAt = new Date().toISOString();
        localKotTickets.push(ticket);

        // Keep last 100 tickets in memory
        if (localKotTickets.length > 100) localKotTickets.shift();

        // Broadcast to connected KDS screens via SSE
        const sseMessage = `data: ${JSON.stringify({ type: 'NEW_KOT_TICKET', payload: ticket })}\n\n`;
        sseClients.forEach((client) => client.write(sseMessage));

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({ success: true, ticketId: ticket.id, relayedCount: sseClients.length }),
        );
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Failed to process ticket' }));
      }
    });
    return;
  }

  // SSE Stream for KDS Tablets
  if (req.method === 'GET' && url.pathname === '/kds/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    // Send initial snapshot of local tickets
    res.write(
      `data: ${JSON.stringify({ type: 'KDS_INITIAL_SYNC', payload: localKotTickets })}\n\n`,
    );
    sseClients.push(res);

    req.on('close', () => {
      const idx = sseClients.indexOf(res);
      if (idx !== -1) sseClients.splice(idx, 1);
    });
    return;
  }

  // Fallthrough 404
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Route not found on LAN relay' }));
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[ORDINO] Local LAN Fallback Relay Server listening on http://0.0.0.0:${PORT}`);
    console.log(`- Health Check: http://localhost:${PORT}/health`);
    console.log(`- TCP ESC/POS Forwarding: POST http://localhost:${PORT}/print`);
    console.log(`- Offline KOT Stream: GET http://localhost:${PORT}/kds/stream`);
  });
}

module.exports = server;
