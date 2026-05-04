let token = localStorage.getItem('token') || '';
let currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');

async function api(url, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { ...options, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

const state = {
  customers: [],
  rooms: [],
  bookings: []
};

function isAdmin() {
  return currentUser && currentUser.role === 'admin';
}

function nightsBetween(start, end) {
  const s = new Date(start);
  const e = new Date(end);
  const ms = e - s;
  return Math.max(1, Math.ceil(ms / (1000 * 60 * 60 * 24)));
}

function renderSelectors() {
  const customerSelect = document.getElementById('bookingCustomer');
  const roomSelect = document.getElementById('bookingRoom');

  customerSelect.innerHTML = state.customers.length
    ? state.customers.map(c => `<option value="${c.customer_id}">${c.name} (ID ${c.customer_id})</option>`).join('')
    : '<option value="">No customers yet</option>';

  const availableRooms = state.rooms.filter(r => r.status === 'Available');
  roomSelect.innerHTML = availableRooms.length
    ? availableRooms.map(r => `<option value="${r.room_id}">Room ${r.room_number} - ${r.room_type}</option>`).join('')
    : '<option value="">No available rooms</option>';
}

function renderTables() {
  document.getElementById('customersTable').innerHTML = state.customers.map(c => `
    <tr>
      <td>${c.customer_id}</td>
      <td>${c.name}</td>
      <td>${c.phone}</td>
      <td>${c.email}</td>
    </tr>
  `).join('');

  document.getElementById('roomsTable').innerHTML = state.rooms.map(r => {
    const cls = r.status.toLowerCase();
    return `
      <tr>
        <td>${r.room_number}</td>
        <td>${r.room_type}</td>
        <td>${r.price}</td>
        <td><span class="badge ${cls}">${r.status}</span></td>
      </tr>
    `;
  }).join('');

  document.getElementById('bookingsTable').innerHTML = state.bookings.map(b => {
    const customer = state.customers.find(c => c.customer_id === b.customer_id);
    const room = state.rooms.find(r => r.room_id === b.room_id);
    const statusClass = b.status.toLowerCase().replace(' ', '-');
    const action = b.status === 'Booked'
      ? `<button onclick="checkIn(${b.booking_id})">Check-In</button>`
      : b.status === 'Checked-In'
      ? `<button onclick="checkOut(${b.booking_id})">Check-Out</button>`
      : '-';

    return `
      <tr>
        <td>${b.booking_id}</td>
        <td>${customer ? customer.name : 'Unknown'}</td>
        <td>${room ? room.room_number : 'Unknown'}</td>
        <td>${b.check_in}</td>
        <td>${b.check_out}</td>
        <td><span class="badge ${statusClass}">${b.status}</span></td>
        <td>${b.total_amount}</td>
        <td>${action}</td>
      </tr>
    `;
  }).join('');
}

async function refresh() {
  const data = await api('/api/dashboard');
  state.customers = data.customers;
  state.rooms = data.rooms;
  state.bookings = data.bookings;
  renderSelectors();
  renderTables();
}

function showApp() {
  document.getElementById('loginCard').style.display = 'none';
  document.getElementById('appSection').style.display = 'grid';
  document.getElementById('welcomeText').textContent = `${currentUser.role}: ${currentUser.username}`;

  const roomCard = document.getElementById('roomCard');
  roomCard.style.display = isAdmin() ? 'block' : 'none';
}

function showLogin() {
  document.getElementById('loginCard').style.display = 'block';
  document.getElementById('appSection').style.display = 'none';
}

document.getElementById('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    const role = document.getElementById('role').value;
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value.trim();

    const result = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ role, username, password })
    });

    token = result.token;
    currentUser = result.user;
    localStorage.setItem('token', token);
    localStorage.setItem('currentUser', JSON.stringify(currentUser));

    showApp();
    await refresh();
  } catch (err) {
    alert(err.message);
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  try {
    if (token) {
      await api('/api/logout', { method: 'POST' });
    }
  } catch (_) {
  } finally {
    token = '';
    currentUser = null;
    localStorage.removeItem('token');
    localStorage.removeItem('currentUser');
    showLogin();
  }
});

document.getElementById('customerForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await api('/api/customers', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('customerName').value.trim(),
        phone: document.getElementById('customerPhone').value.trim(),
        email: document.getElementById('customerEmail').value.trim(),
        address: document.getElementById('customerAddress').value.trim(),
        id_proof: document.getElementById('customerIdProof').value.trim()
      })
    });
    e.target.reset();
    await refresh();
  } catch (err) {
    alert(err.message);
  }
});

document.getElementById('roomForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await api('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({
        room_number: document.getElementById('roomNumber').value.trim(),
        room_type: document.getElementById('roomType').value,
        price: Number(document.getElementById('roomPrice').value)
      })
    });
    e.target.reset();
    await refresh();
  } catch (err) {
    alert(err.message);
  }
});

document.getElementById('bookingForm').addEventListener('submit', async e => {
  e.preventDefault();
  const checkIn = document.getElementById('checkInDate').value;
  const checkOut = document.getElementById('checkOutDate').value;

  if (!checkIn || !checkOut || nightsBetween(checkIn, checkOut) < 1) {
    alert('Please select valid check-in and check-out dates.');
    return;
  }

  try {
    await api('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: Number(document.getElementById('bookingCustomer').value),
        room_id: Number(document.getElementById('bookingRoom').value),
        check_in: checkIn,
        check_out: checkOut
      })
    });
    e.target.reset();
    await refresh();
  } catch (err) {
    alert(err.message);
  }
});

window.checkIn = async function (bookingId) {
  try {
    await api(`/api/bookings/${bookingId}/checkin`, { method: 'PATCH' });
    await refresh();
  } catch (err) {
    alert(err.message);
  }
};

window.checkOut = async function (bookingId) {
  try {
    await api(`/api/bookings/${bookingId}/checkout`, { method: 'PATCH' });
    await refresh();
  } catch (err) {
    alert(err.message);
  }
};

(async function init() {
  if (token && currentUser) {
    try {
      showApp();
      await refresh();
      return;
    } catch (e) {
      token = '';
      currentUser = null;
      localStorage.removeItem('token');
      localStorage.removeItem('currentUser');
    }
  }
  showLogin();
})();
