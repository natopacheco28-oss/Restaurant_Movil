// LAN server for the web preview (CAJA). Mirrors the Android LanServerService API.
// Usage: npm run lan-server
import http from 'node:http';
import os from 'node:os';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.LAN_PORT || 8099);
const orders = new Map();
const sales = new Map();
let catalog = {};
const clients = new Map();

function connectedClients() {
  return Array.from(clients.values()).filter((c) => c.role !== 'CAJA');
}

function lanIp() {
  const ifaces = os.networkInterfaces();
  let fallback = '';
  const excluded = /^(vEthernet|Hyper-V|VirtualBox|VMware|Loopback|PdaNet|Bluetooth|Tailscale|docker|vboxnet|tun|tap)/i;
  for (const [name, list] of Object.entries(ifaces)) {
    if (excluded.test(name)) continue;
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (a.address.startsWith('169.254.')) continue;
      if (/^(en|eth|wlan|wi-?fi)/i.test(name)) return a.address;
      if (!fallback) fallback = a.address;
    }
  }
  return fallback;
}

function snapshot() {
  return { orders: Array.from(orders.values()), sales: Array.from(sales.values()), tables: [], catalog, clients: connectedClients() };
}

function addCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Event-Id');
}

function sendJson(res, status, data) {
  addCors(res);
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

function broadcast(type, payload) {
  const msg = JSON.stringify({ eventId: crypto.randomUUID(), type, payload });
  for (const ws of clients.keys()) {
    if (ws.readyState === 1) {
      try { ws.send(msg); } catch { /* ignore */ }
    }
  }
}

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  const path = (req.url || '/').split('?')[0];
  if (method === 'OPTIONS') {
    addCors(res);
    res.writeHead(204);
    res.end();
    return;
  }

  if (path === '/health' && method === 'GET') {
    // Advertised IP for the QR (127.0.0.1 works with adb reverse; override with LAN_ADVERTISE_IP if exposed on the LAN).
    return sendJson(res, 200, { ok: true, ip: process.env.LAN_ADVERTISE_IP || '127.0.0.1', port: PORT });
  }
  if (path === '/clients' && method === 'GET') {
    return sendJson(res, 200, { clients: connectedClients() });
  }
  if (path === '/pair' && method === 'POST') {
    await readBody(req);
    return sendJson(res, 200, { ok: true });
  }
  if (path === '/snapshot' && method === 'GET') {
    return sendJson(res, 200, snapshot());
  }
  if (path === '/orders' && method === 'POST') {
    const obj = await readBody(req);
    const id = obj && typeof obj.orderId === 'string' ? obj.orderId : '';
    if (!id) return sendJson(res, 400, { ok: false });
    let isNew = false;
    if (!orders.has(id)) { orders.set(id, obj); isNew = true; }
    if (isNew) broadcast('ORDER_CREATED', obj);
    return sendJson(res, 200, { ok: true, orderId: id });
  }
  if (path.startsWith('/kds/') && path.endsWith('/status') && method === 'PATCH') {
    const orderId = decodeURIComponent(path.slice('/kds/'.length, -'/status'.length)).replace(/^\/+|\/+$/g, '');
    const body = await readBody(req);
    const status = typeof body.status === 'string' ? body.status : '';
    const updatedAt = typeof body.updatedAt === 'number' ? body.updatedAt : Date.now();
    const existing = orders.get(orderId);
    if (existing) { existing.status = status; existing.updatedAt = updatedAt; }
    const evt = { orderId, status, updatedAt };
    broadcast('KDS_STATUS_CHANGED', evt);
    return sendJson(res, 200, { ok: true });
  }
  if (path === '/catalog' && method === 'POST') {
    const obj = await readBody(req);
    catalog = obj && typeof obj === 'object' ? obj : {};
    broadcast('CATALOG_UPDATED', catalog);
    return sendJson(res, 200, { ok: true });
  }
  if (path === '/reset' && method === 'POST') {
    orders.clear();
    sales.clear();
    catalog = {};
    broadcast('SNAPSHOT', snapshot());
    return sendJson(res, 200, { ok: true });
  }
  if (path.startsWith('/tables/') && path.endsWith('/close-account') && method === 'POST') {
    const tableId = decodeURIComponent(path.slice('/tables/'.length, -'/close-account'.length)).replace(/^\/+|\/+$/g, '');
    const body = await readBody(req);
    const closedAt = typeof body.closedAt === 'number' ? body.closedAt : Date.now();
    const tableOrders = [...orders.values()].filter(o => o && o.tableId === tableId).sort((a,b) => (a.createdAt||0)-(b.createdAt||0));
    const orderIds = [];
    const removedOrderIds = [];
    let mergedOrder = null;
    if (tableOrders.length <= 1) {
      for (const o of tableOrders) {
        o.accountClosed = true;
        o.accountClosedAt = closedAt;
        orderIds.push(o.orderId);
      }
      mergedOrder = tableOrders[0] || null;
    } else {
      const rep = tableOrders[0];
      rep.items = tableOrders.flatMap(o => o.items || []);
      rep.accountClosed = true;
      rep.accountClosedAt = closedAt;
      rep.status = tableOrders[tableOrders.length-1].status;
      rep.updatedAt = closedAt;
      for (const o of tableOrders.slice(1)) {
        orders.delete(o.orderId);
        removedOrderIds.push(o.orderId);
      }
      orderIds.push(rep.orderId);
      mergedOrder = rep;
    }
    broadcast('TABLE_ACCOUNT_CLOSED', { tableId, orderIds, closedAt, removedOrderIds, mergedOrder });
    return sendJson(res, 200, { ok: true, orderIds });
  }
  if (path === '/pay' && method === 'POST') {
    const body = await readBody(req);
    const sale = body && typeof body.sale === 'object' ? body.sale : null;
    if (!sale || typeof sale.saleId !== 'string') return sendJson(res, 400, { ok: false });
    const orderIds = Array.isArray(body.orderIds) ? body.orderIds : (Array.isArray(sale.orderIds) ? sale.orderIds : []);
    const chargedAt = typeof sale.createdAt === 'number' ? sale.createdAt : Date.now();
    for (const id of orderIds) {
      const existing = orders.get(id);
      if (existing) { existing.charged = true; existing.chargedAt = chargedAt; }
    }
    sales.set(sale.saleId, sale);
    broadcast('SALE_CREATED', { sale, orderIds });
    return sendJson(res, 200, { ok: true, saleId: sale.saleId });
  }
  if (path.startsWith('/tables/') && path.endsWith('/checkout') && method === 'POST') {
    const tableId = decodeURIComponent(path.slice('/tables/'.length, -'/checkout'.length)).replace(/^\/+|\/+$/g, '');
    for (const [id, o] of orders) {
      if (o && o.tableId === tableId) orders.delete(id);
    }
    broadcast('TABLE_CLOSED', { tableId, closedAt: Date.now() });
    return sendJson(res, 200, { ok: true });
  }
  return sendJson(res, 404, { ok: false });
});

const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  const path = (req.url || '/').split('?')[0];
  if (path !== '/ws') { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});
wss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/ws', 'http://127.0.0.1');
  const deviceId = url.searchParams.get('deviceId') || 'desconocido';
  const role = url.searchParams.get('role') || 'desconocido';
  const deviceName = url.searchParams.get('deviceName') || '';
  clients.set(ws, { deviceId, role, deviceName, connectedAt: Date.now() });
  try {
    ws.send(JSON.stringify({ eventId: crypto.randomUUID(), type: 'SNAPSHOT', payload: snapshot() }));
  } catch { /* ignore */ }
  broadcast('CLIENTS_CHANGED', { clients: connectedClients() });
  ws.on('close', () => { clients.delete(ws); broadcast('CLIENTS_CHANGED', { clients: connectedClients() }); });
  ws.on('error', () => { clients.delete(ws); broadcast('CLIENTS_CHANGED', { clients: connectedClients() }); });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[lan-server] listening on http://127.0.0.1:${PORT} (advertised: ${process.env.LAN_ADVERTISE_IP || '127.0.0.1'}, LAN IP: ${lanIp()})`);
});
