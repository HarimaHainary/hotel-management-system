const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;

const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_FILE = path.join(__dirname, 'data', 'store.json');

const users = [
  { role: 'admin', username: 'admin', password: 'admin123' },
  { role: 'manager', username: 'manager', password: 'manager123' }
];

const sessions = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function readStore() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ customers: [], rooms: [], bookings: [] }, null, 2));
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
}

function writeStore(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': MIME['.json'] });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function nightsBetween(start, end) {
  const s = new Date(start);
  const e = new Date(end);
  const ms = e - s;
  return Math.max(1, Math.ceil(ms / (1000 * 60 * 60 * 24)));
}

function nextId(items, key) {
  return items.length ? Math.max(...items.map(i => i[key])) + 1 : 1;
}

function serveStatic(req, res) {
  let requestPath = req.url === '/' ? '/index.html' : req.url;
  requestPath = requestPath.split('?')[0];
  const safePath = path.normalize(requestPath).replace(/^\.+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not Found');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'text/plain; charset=utf-8' });
    res.end(content);
  });
}

function getTokenFromRequest(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

function requireAuth(req, res) {
  const token = getTokenFromRequest(req);
  const user = sessions.get(token);
  if (!user) {
    sendJson(res, 401, { error: 'Unauthorized. Please login.' });
    return null;
  }
  return user;
}

function requireRole(user, roles, res) {
  if (!roles.includes(user.role)) {
    sendJson(res, 403, { error: 'Forbidden: insufficient permissions' });
    return false;
  }
  return true;
}

async function handleApi(req, res) {
  const url = req.url.split('?')[0];
  const method = req.method;

  if (method === 'POST' && url === '/api/login') {
    const body = await parseBody(req);
    const found = users.find(
      u => u.role === body.role && u.username === body.username && u.password === body.password
    );

    if (!found) {
      return sendJson(res, 401, { error: 'Invalid credentials' });
    }

    const token = crypto.randomBytes(24).toString('hex');
    const user = { role: found.role, username: found.username };
    sessions.set(token, user);

    return sendJson(res, 200, { token, user });
  }

  if (method === 'POST' && url === '/api/logout') {
    const token = getTokenFromRequest(req);
    if (token) sessions.delete(token);
    return sendJson(res, 200, { message: 'Logged out' });
  }

  const user = requireAuth(req, res);
  if (!user) return;

  const store = readStore();

  if (method === 'GET' && url === '/api/dashboard') {
    return sendJson(res, 200, store);
  }

  if (method === 'POST' && url === '/api/customers') {
    if (!requireRole(user, ['admin', 'manager'], res)) return;

    const body = await parseBody(req);
    const customer = {
      customer_id: nextId(store.customers, 'customer_id'),
      name: (body.name || '').trim(),
      phone: (body.phone || '').trim(),
      email: (body.email || '').trim(),
      address: (body.address || '').trim(),
      id_proof: (body.id_proof || '').trim()
    };

    if (!customer.name || !customer.phone || !customer.email) {
      return sendJson(res, 400, { error: 'name, phone and email are required' });
    }

    store.customers.push(customer);
    writeStore(store);
    return sendJson(res, 201, customer);
  }

  if (method === 'POST' && url === '/api/rooms') {
    if (!requireRole(user, ['admin'], res)) return;

    const body = await parseBody(req);
    const room = {
      room_id: nextId(store.rooms, 'room_id'),
      room_number: (body.room_number || '').trim(),
      room_type: (body.room_type || '').trim(),
      price: Number(body.price || 0),
      status: 'Available'
    };

    if (!room.room_number || !room.room_type || room.price <= 0) {
      return sendJson(res, 400, { error: 'room_number, room_type and valid price are required' });
    }

    if (store.rooms.some(r => r.room_number === room.room_number)) {
      return sendJson(res, 409, { error: 'room number already exists' });
    }

    store.rooms.push(room);
    writeStore(store);
    return sendJson(res, 201, room);
  }

  if (method === 'POST' && url === '/api/bookings') {
    if (!requireRole(user, ['admin', 'manager'], res)) return;

    const body = await parseBody(req);
    const customerId = Number(body.customer_id);
    const roomId = Number(body.room_id);
    const checkIn = body.check_in;
    const checkOut = body.check_out;

    const customer = store.customers.find(c => c.customer_id === customerId);
    const room = store.rooms.find(r => r.room_id === roomId);

    if (!customer || !room) {
      return sendJson(res, 404, { error: 'customer or room not found' });
    }
    if (room.status !== 'Available') {
      return sendJson(res, 400, { error: 'room is not available' });
    }

    const nights = nightsBetween(checkIn, checkOut);
    const total = nights * room.price;

    const booking = {
      booking_id: nextId(store.bookings, 'booking_id'),
      customer_id: customerId,
      room_id: roomId,
      check_in: checkIn,
      check_out: checkOut,
      status: 'Booked',
      total_amount: total,
      payment: {
        payment_id: Date.now(),
        amount: total,
        payment_status: 'Pending',
        payment_date: null
      }
    };

    room.status = 'Occupied';
    store.bookings.push(booking);
    writeStore(store);
    return sendJson(res, 201, booking);
  }

  const checkInMatch = url.match(/^\/api\/bookings\/(\d+)\/checkin$/);
  if (method === 'PATCH' && checkInMatch) {
    if (!requireRole(user, ['admin', 'manager'], res)) return;

    const bookingId = Number(checkInMatch[1]);
    const booking = store.bookings.find(b => b.booking_id === bookingId);
    if (!booking) return sendJson(res, 404, { error: 'booking not found' });

    if (booking.status !== 'Booked') {
      return sendJson(res, 400, { error: 'only Booked can be checked in' });
    }

    booking.status = 'Checked-In';
    writeStore(store);
    return sendJson(res, 200, booking);
  }

  const checkOutMatch = url.match(/^\/api\/bookings\/(\d+)\/checkout$/);
  if (method === 'PATCH' && checkOutMatch) {
    if (!requireRole(user, ['admin', 'manager'], res)) return;

    const bookingId = Number(checkOutMatch[1]);
    const booking = store.bookings.find(b => b.booking_id === bookingId);
    if (!booking) return sendJson(res, 404, { error: 'booking not found' });

    if (booking.status !== 'Checked-In') {
      return sendJson(res, 400, { error: 'only Checked-In can be checked out' });
    }

    booking.status = 'Checked-Out';
    booking.payment.payment_status = 'Paid';
    booking.payment.payment_date = new Date().toISOString().slice(0, 10);

    const room = store.rooms.find(r => r.room_id === booking.room_id);
    if (room) room.status = 'Available';

    writeStore(store);
    return sendJson(res, 200, booking);
  }

  return sendJson(res, 404, { error: 'API route not found' });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/api/')) {
      await handleApi(req, res);
      return;
    }
    serveStatic(req, res);
  } catch (err) {
    sendJson(res, 500, { error: 'Server error', details: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`Lodging HMS running at http://localhost:${PORT}`);
});
