require('dotenv').config();
const path = require('node:path');
const express = require('express');
const store = require('./local-db');
const { createSession, getSession, destroySession, findAccount } = require('./local-auth');

const app = express();
const port = Number(process.env.PORT || 3000);
const publicRoot = path.join(__dirname, '..', 'v2');
const cookieName = 'aquariz_local_session';

app.use(express.json({ limit: '200kb' }));
app.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

function readCookie(req) {
    const value = (req.headers.cookie || '').split(';').map(item => item.trim()).find(item => item.startsWith(`${cookieName}=`));
    return value ? decodeURIComponent(value.slice(cookieName.length + 1)) : null;
}
function userFor(req) { const session = getSession(readCookie(req)); return session ? store.getUser(session.username) : null; }
function fail(res, status, code, message, fields) { return res.status(status).json({ error: { code, message, ...(fields ? { fields } : {}) } }); }
function auth(req, res, next) { req.user = userFor(req); if (!req.user) return fail(res, 401, 'UNAUTHENTICATED', 'Please sign in to continue.'); next(); }
function admin(req, res, next) { return req.user.role === 'admin' ? next() : fail(res, 403, 'FORBIDDEN', 'Admin access is required.'); }
function userId(user) { return user.id; }
function numberOrNull(value) { return value === '' || value === undefined || value === null ? null : Number(value); }
function validateStore(body) {
    const fields = {};
    if (!String(body.shop_name || '').trim()) fields.shop_name = 'Shop name is required.';
    if (body.order_quantity !== '' && body.order_quantity !== undefined && (!Number.isInteger(Number(body.order_quantity)) || Number(body.order_quantity) < 0)) fields.order_quantity = 'Quantity must be a non-negative whole number.';
    if (body.latitude !== '' && body.latitude !== undefined && (!Number.isFinite(Number(body.latitude)) || Number(body.latitude) < -90 || Number(body.latitude) > 90)) fields.latitude = 'Latitude must be between -90 and 90.';
    if (body.longitude !== '' && body.longitude !== undefined && (!Number.isFinite(Number(body.longitude)) || Number(body.longitude) < -180 || Number(body.longitude) > 180)) fields.longitude = 'Longitude must be between -180 and 180.';
    return fields;
}
function storeFields(body) {
    return { shop_name: String(body.shop_name || '').trim(), contact_person: String(body.contact_person || '').trim(), phone: String(body.phone || '').trim(), address: String(body.address || '').trim(), latitude: numberOrNull(body.latitude), longitude: numberOrNull(body.longitude), location_accuracy_m: numberOrNull(body.location_accuracy_m), order_size_tier: ['small', 'medium', 'large'].includes(body.order_size_tier) ? body.order_size_tier : null, order_quantity: numberOrNull(body.order_quantity) };
}
function storeResponse(row) { return store.storeView(row); }

app.post('/api/admin/login', (req, res) => {
    const account = findAccount(String(req.body?.username || '').trim(), String(req.body?.password || ''));
    if (!account) return fail(res, 401, 'INVALID_CREDENTIALS', 'Username or password is incorrect.');
    const token = createSession(account);
    res.setHeader('Set-Cookie', `${cookieName}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800`);
    res.json({ user: { username: account.username, role: account.role, displayName: account.displayName } });
});
app.get('/api/admin/me', auth, (req, res) => res.json({ user: { username: req.user.username, role: req.user.role, displayName: req.user.display_name } }));
app.post('/api/admin/logout', (req, res) => { destroySession(readCookie(req)); res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`); res.json({ ok: true }); });

app.get('/api/admin/stores', auth, (req, res) => res.json({ stores: store.listStores(req.user, String(req.query.q || '').trim()) }));
app.post('/api/admin/stores', auth, (req, res) => {
    const fields = validateStore(req.body || {});
    if (Object.keys(fields).length) return fail(res, 422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', fields);
    const values = storeFields(req.body);
    const row = { id: store.id(), ...values, status: 'active', owner_id: req.user.role === 'salesman' ? userId(req.user) : (req.body.owner_id || userId(req.user)), created_by: userId(req.user), created_at: store.now(), updated_at: store.now(), deleted_at: null };
    store.data.stores.push(row);
    if (String(req.body.remark || '').trim()) store.data.remarks.push({ id: store.id(), store_id: row.id, visit_id: null, delivery_id: null, author_id: userId(req.user), body: String(req.body.remark).trim(), created_at: store.now() });
    store.save(); res.status(201).json({ store: storeResponse(row) });
});
app.get('/api/admin/stores/:id', auth, (req, res) => {
    const row = store.getStore(req.params.id, req.user);
    if (!row) return fail(res, 404, 'NOT_FOUND', 'Store not found.');
    res.json({ store: storeResponse(row), visits: store.visitsFor(row.id), remarks: store.remarksFor(row.id), deliveries: store.deliveriesFor(row.id).map(delivery => ({ ...delivery, events: store.deliveryEventsFor(delivery.id) })) });
});
app.patch('/api/admin/stores/:id', auth, (req, res) => {
    const row = store.getStore(req.params.id, req.user);
    if (!row) return fail(res, 404, 'NOT_FOUND', 'Store not found.');
    const fields = validateStore({ ...row, ...req.body });
    if (Object.keys(fields).length) return fail(res, 422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', fields);
    Object.assign(row, storeFields({ ...row, ...req.body }), { updated_at: store.now() }); store.save(); res.json({ store: storeResponse(row) });
});
app.delete('/api/admin/stores/:id', auth, admin, (req, res) => {
    const row = store.find('stores', req.params.id);
    if (!row || row.status === 'deleted') return fail(res, 404, 'NOT_FOUND', 'Store not found.');
    Object.assign(row, { status: 'deleted', deleted_at: store.now(), updated_at: store.now() }); store.save(); res.json({ ok: true });
});
app.post('/api/admin/stores/:id/visits', auth, (req, res) => {
    const row = store.getStore(req.params.id, req.user);
    if (!row) return fail(res, 404, 'NOT_FOUND', 'Store not found.');
    const visit = { id: store.id(), store_id: row.id, salesman_id: userId(req.user), visited_at: req.body.visited_at || store.now(), latitude: numberOrNull(req.body.latitude), longitude: numberOrNull(req.body.longitude), accuracy_m: numberOrNull(req.body.accuracy_m), outcome: req.body.outcome || 'other', next_follow_up_at: req.body.next_follow_up_at || null, created_at: store.now() };
    store.data.visits.push(visit);
    if (String(req.body.remark || '').trim()) store.data.remarks.push({ id: store.id(), store_id: row.id, visit_id: visit.id, delivery_id: null, author_id: userId(req.user), body: String(req.body.remark).trim(), created_at: store.now() });
    store.save(); res.status(201).json({ visit });
});

app.get('/api/admin/deliveries', auth, (req, res) => {
    let rows = store.data.deliveries.filter(row => row.status !== 'cancelled');
    if (req.user.role === 'salesman') rows = rows.filter(row => row.assigned_to === userId(req.user));
    if (req.query.status) rows = rows.filter(row => row.status === req.query.status);
    rows = rows.map(row => { const shop = store.find('stores', row.store_id); const assignee = store.find('users', row.assigned_to); return { ...row, shop_name: shop?.shop_name, contact_person: shop?.contact_person, phone: shop?.phone, latitude: shop?.latitude, longitude: shop?.longitude, assigned_name: assignee?.display_name }; });
    res.json({ deliveries: rows.sort((a, b) => String(a.scheduled_for || '').localeCompare(String(b.scheduled_for || ''))) });
});
app.get('/api/admin/deliveries/:id', auth, (req, res) => {
    const row = store.find('deliveries', req.params.id);
    if (!row || (req.user.role === 'salesman' && row.assigned_to !== userId(req.user))) return fail(res, 404, 'NOT_FOUND', 'Delivery not found.');
    const target = store.find('stores', row.store_id);
    res.json({ delivery: { ...row, shop_name: target?.shop_name, contact_person: target?.contact_person, latitude: target?.latitude, longitude: target?.longitude }, events: store.deliveryEventsFor(row.id) });
});
app.post('/api/admin/deliveries', auth, (req, res) => {
    const target = store.getStore(req.body.store_id, req.user);
    if (!target) return fail(res, 404, 'NOT_FOUND', 'Store not found.');
    const row = { id: store.id(), order_id: req.body.order_id || null, store_id: target.id, assigned_to: req.user.role === 'salesman' ? userId(req.user) : (req.body.assigned_to || userId(req.user)), status: 'pending', scheduled_for: req.body.scheduled_for || new Date().toISOString().slice(0, 10), out_for_delivery_at: null, delivered_at: null, failure_reason: null, proof_latitude: null, proof_longitude: null, proof_accuracy_m: null, created_by: userId(req.user), created_at: store.now(), updated_at: store.now() };
    store.data.deliveries.push(row); store.data.delivery_events.push({ id: store.id(), delivery_id: row.id, from_status: null, to_status: 'pending', reason: null, changed_by: userId(req.user), changed_at: store.now() }); store.save(); res.status(201).json({ delivery: row });
});
const transitions = { pending: ['out_for_delivery', 'rescheduled', 'failed'], out_for_delivery: ['delivered', 'rescheduled', 'failed'], rescheduled: ['pending', 'out_for_delivery'], failed: ['pending'], delivered: [] };
app.patch('/api/admin/deliveries/:id/status', auth, (req, res) => {
    const row = store.find('deliveries', req.params.id);
    if (!row) return fail(res, 404, 'NOT_FOUND', 'Delivery not found.');
    if (req.user.role === 'salesman' && row.assigned_to !== userId(req.user)) return fail(res, 403, 'FORBIDDEN', 'This delivery is not assigned to you.');
    const next = req.body.status;
    if (!transitions[row.status]?.includes(next)) return fail(res, 422, 'INVALID_TRANSITION', `Cannot move a ${row.status.replaceAll('_', ' ')} delivery to ${next}.`);
    if (['failed', 'rescheduled'].includes(next) && !String(req.body.reason || '').trim()) return fail(res, 422, 'VALIDATION_ERROR', 'A reason is required for this status.', { reason: 'Required' });
    const before = row.status; const timestamp = store.now(); Object.assign(row, { status: next, updated_at: timestamp });
    if (next === 'out_for_delivery') row.out_for_delivery_at = timestamp;
    if (next === 'delivered') Object.assign(row, { delivered_at: timestamp, proof_latitude: numberOrNull(req.body.latitude), proof_longitude: numberOrNull(req.body.longitude), proof_accuracy_m: numberOrNull(req.body.accuracy_m) });
    if (['failed', 'rescheduled'].includes(next)) row.failure_reason = String(req.body.reason).trim();
    store.data.delivery_events.push({ id: store.id(), delivery_id: row.id, from_status: before, to_status: next, reason: req.body.reason || null, changed_by: userId(req.user), changed_at: timestamp }); store.save(); res.json({ delivery: row });
});

app.get('/api/admin/dashboard/summary', auth, (req, res) => {
    const visibleStores = store.data.stores.filter(row => store.storeVisible(row, req.user));
    const deliveries = store.data.deliveries.filter(row => req.user.role === 'admin' || row.assigned_to === userId(req.user));
    const today = new Date().toISOString().slice(0, 10);
    res.json({ summary: { totalStores: visibleStores.length, visitsToday: store.data.visits.filter(row => row.visited_at.slice(0, 10) === today && (req.user.role === 'admin' || row.salesman_id === userId(req.user))).length, needsDelivery: deliveries.filter(row => ['pending', 'out_for_delivery'].includes(row.status)).length, completedDeliveries: deliveries.filter(row => row.status === 'delivered' && row.delivered_at?.slice(0, 10) === today).length }, updatedAt: store.now() });
});
app.get('/api/admin/dashboard/visits', auth, (req, res) => {
    const counts = new Map(); const cutoff = Date.now() - 14 * 86400000;
    store.data.visits.filter(row => new Date(row.visited_at).getTime() >= cutoff && (req.user.role === 'admin' || row.salesman_id === userId(req.user))).forEach(row => { const day = row.visited_at.slice(0, 10); counts.set(day, (counts.get(day) || 0) + 1); });
    res.json({ visits: [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([day, count]) => ({ day, count })) });
});
app.get('/api/admin/dashboard/deliveries', auth, (req, res) => {
    const rows = store.data.deliveries.filter(row => req.user.role === 'admin' || row.assigned_to === userId(req.user));
    const deliveries = ['pending', 'out_for_delivery', 'delivered', 'failed', 'rescheduled'].map(status => ({ status, count: rows.filter(row => row.status === status).length }));
    res.json({ deliveries });
});
app.get('/api/admin/activity', auth, (req, res) => {
    const events = [...store.data.visits.map(row => ({ type: 'visit', happened_at: row.visited_at, shop_name: store.find('stores', row.store_id)?.shop_name, detail: row.outcome, actor: row.salesman_id })), ...store.data.deliveries.map(row => ({ type: 'delivery', happened_at: row.updated_at, shop_name: store.find('stores', row.store_id)?.shop_name, detail: row.status, actor: row.assigned_to }))].filter(row => req.user.role === 'admin' || row.actor === userId(req.user)).sort((a, b) => b.happened_at.localeCompare(a.happened_at)).slice(0, 12);
    res.json({ activity: events });
});

app.use('/admin', express.static(__dirname));
app.use(express.static(publicRoot));
app.use((req, res) => req.path.startsWith('/api/') ? fail(res, 404, 'NOT_FOUND', 'API route not found.') : res.status(404).send('Not found'));
app.listen(port, () => console.log(`Aquariz local MVP running at http://localhost:${port}`));
