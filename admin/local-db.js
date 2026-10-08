const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const dataDir = path.join(__dirname, 'local-data');
const dataFile = path.join(dataDir, 'operations.json');
fs.mkdirSync(dataDir, { recursive: true });
const emptyData = () => ({ users: [], stores: [], visits: [], orders: [], deliveries: [], remarks: [], delivery_events: [] });
let data = fs.existsSync(dataFile) ? JSON.parse(fs.readFileSync(dataFile, 'utf8')) : emptyData();
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
function save() { fs.writeFileSync(dataFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8'); }
function find(table, value) { return data[table].find(row => row.id === value); }
function userByUsername(username) { return data.users.find(row => row.username === username); }
function storeVisible(row, user) { return row.status !== 'deleted' && (user.role === 'admin' || row.owner_id === user.id); }
function storeView(row) {
    const visits = data.visits.filter(item => item.store_id === row.id).sort((a, b) => b.visited_at.localeCompare(a.visited_at));
    const deliveries = data.deliveries.filter(item => item.store_id === row.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { ...row, owner_name: find('users', row.owner_id)?.display_name || null, last_visit: visits[0]?.visited_at || null, delivery_status: deliveries[0]?.status || null };
}
function seed() {
    if (data.users.length) return;
    const adminId = id(); const salesmanId = id(); const greenMart = id(); const dailyNeeds = id(); const cityStores = id(); const visitOne = id(); const visitTwo = id(); const orderOne = id(); const pendingDelivery = id(); const deliveredDelivery = id();
    const yesterday = new Date(Date.now() - 86400000).toISOString();
    data.users.push({ id: adminId, display_name: 'Operations admin', username: process.env.ADMIN_USERNAME || 'admin', role: 'admin', is_active: 1, created_at: now() }, { id: salesmanId, display_name: 'Field salesman', username: process.env.SALESMAN_USERNAME || 'salesman', role: 'salesman', is_active: 1, created_at: now() });
    const makeStore = (storeId, name, contact, phone, address, latitude, longitude, tier, quantity, ownerId) => ({ id: storeId, shop_name: name, contact_person: contact, phone, address, latitude, longitude, location_accuracy_m: latitude ? 18 : null, order_size_tier: tier, order_quantity: quantity, status: 'active', owner_id: ownerId, created_by: adminId, created_at: now(), updated_at: now(), deleted_at: null });
    data.stores.push(makeStore(greenMart, 'Green Mart', 'Anil Kumar', '+91 98765 43210', 'Thrissur round, Kerala', 10.5276, 76.2144, 'medium', 12, salesmanId), makeStore(dailyNeeds, 'Daily Needs', 'Meera', '+91 98888 11122', 'Punkunnam, Thrissur', null, null, 'small', 6, salesmanId), makeStore(cityStores, 'City Stores', 'Rajan', '+91 98989 22233', 'Ayyanthole, Thrissur', 10.5362, 76.1979, 'large', 30, adminId));
    data.visits.push({ id: visitOne, store_id: greenMart, salesman_id: salesmanId, visited_at: now(), latitude: 10.5277, longitude: 76.2145, accuracy_m: 18, outcome: 'productive', next_follow_up_at: null, created_at: now() }, { id: visitTwo, store_id: dailyNeeds, salesman_id: salesmanId, visited_at: yesterday, latitude: null, longitude: null, accuracy_m: null, outcome: 'follow_up', next_follow_up_at: null, created_at: yesterday });
    data.remarks.push({ id: id(), store_id: greenMart, visit_id: visitOne, delivery_id: null, author_id: salesmanId, body: 'Requested a medium restock next week.', created_at: now() }, { id: id(), store_id: dailyNeeds, visit_id: visitTwo, delivery_id: null, author_id: salesmanId, body: 'Owner asked for a follow-up visit.', created_at: yesterday });
    data.orders.push({ id: orderOne, store_id: greenMart, created_by: salesmanId, order_number: 'ORD-DEMO-001', status: 'confirmed', quantity_jars: 12, quantity_crates: null, size_tier: 'medium', notes: null, ordered_at: now(), updated_at: now() });
    data.deliveries.push({ id: pendingDelivery, order_id: orderOne, store_id: greenMart, assigned_to: salesmanId, status: 'pending', scheduled_for: now().slice(0, 10), out_for_delivery_at: null, delivered_at: null, failure_reason: null, proof_latitude: null, proof_longitude: null, proof_accuracy_m: null, created_by: adminId, created_at: now(), updated_at: now() }, { id: deliveredDelivery, order_id: null, store_id: cityStores, assigned_to: salesmanId, status: 'delivered', scheduled_for: yesterday.slice(0, 10), out_for_delivery_at: yesterday, delivered_at: yesterday, failure_reason: null, proof_latitude: 10.5362, proof_longitude: 76.1979, proof_accuracy_m: 22, created_by: adminId, created_at: yesterday, updated_at: yesterday });
    data.delivery_events.push({ id: id(), delivery_id: deliveredDelivery, from_status: null, to_status: 'delivered', reason: null, changed_by: salesmanId, changed_at: yesterday });
    save();
}
seed();
module.exports = { data, id, now, save, find, userByUsername, storeVisible, storeView, getUser: userByUsername, listStores(user, query = '') { return data.stores.filter(row => storeVisible(row, user) && (!query || `${row.shop_name} ${row.contact_person || ''} ${row.phone || ''}`.toLowerCase().includes(query.toLowerCase()))).map(storeView).sort((a, b) => b.updated_at.localeCompare(a.updated_at)); }, getStore(value, user) { const row = find('stores', value); return row && storeVisible(row, user) ? row : null; }, visitsFor(value) { return data.visits.filter(row => row.store_id === value).sort((a, b) => b.visited_at.localeCompare(a.visited_at)); }, remarksFor(value) { return data.remarks.filter(row => row.store_id === value).sort((a, b) => b.created_at.localeCompare(a.created_at)); }, deliveriesFor(value) { return data.deliveries.filter(row => row.store_id === value).sort((a, b) => b.created_at.localeCompare(a.created_at)); }, deliveryEventsFor(value) { return data.delivery_events.filter(row => row.delivery_id === value).sort((a, b) => a.changed_at.localeCompare(b.changed_at)); } };
