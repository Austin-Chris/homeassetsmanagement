const DB_NAME = 'HomeAssetV1';
const DB_VERSION = 1;
const STORES = ['properties', 'rooms', 'items', 'projects', 'files', 'alerts'];
const CATEGORIES = ['Appliance', 'Furniture', 'Fixture', 'Electronics', 'Tools', 'Other'];
const app = document.querySelector('#app');
const state = { view: 'overview', data: {}, propertyId: null, search: '', zoom: 1, unlocked: false, modal: null, paletteSelection: null };
const hostedAuth = document.querySelector('meta[name="homeasset-hosted-auth"]')?.content === 'true' && !['localhost', '127.0.0.1'].includes(window.location.hostname);
const cloudEnabled = document.querySelector('meta[name="homeasset-cloud-api"]')?.content === 'true';
const cloudApi = '/api/v1';
let database;
let toastTimer;
let idleTimer;
let cloudSyncPromise;
let cloudSyncTimer;
const changes = 'BroadcastChannel' in window ? new BroadcastChannel('homeasset-local-changes') : { postMessage() {}, onmessage: null };

const icons = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M8 7h2m4 0h2M8 11h2m4 0h2M8 15h2m4 0h2M10 21v-3h4v3"/>',
  plan: '<path d="M3 4h8v7H3zM13 4h8v4h-8zM13 10h8v10h-8zM3 13h8v7H3z"/>',
  box: '<path d="m12 3 9 5-9 5-9-5zM3 8v9l9 5 9-5V8M12 13v9"/>',
  briefcase: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18m-11 0v2h4v-2"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  house: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  zoomIn: '<circle cx="10" cy="10" r="7"/><path d="M10 7v6m-3-3h6m2 5 5 5"/>',
  zoomOut: '<circle cx="10" cy="10" r="7"/><path d="M7 10h6m-1 5 5 5"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8m-8 4h8"/>',
  wrench: '<path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4L14 12l-2-2z"/>',
  sofa: '<path d="M4 13V9a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4M3 13a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5H3zM5 18v3m14-3v3"/>',
  bolt: '<path d="m13 2-3 8h7l-6 12 2-9H6z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  rupee: '<path d="M6 4h12M6 8h12M7 4c7 0 7 8 0 8h-1l9 8"/>'
};

function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.box}</svg>`;
}

function openDatabase() {
  if (database) return database;
  database = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of STORES) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

async function all(store) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function put(store, value) {
  const record = { ...value, updatedAt: new Date().toISOString() };
  const db = await openDatabase();
  const saved = await new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(record);
    tx.oncomplete = () => { changes.postMessage({ store }); resolve(record); };
    tx.onerror = () => reject(tx.error);
  });
  scheduleCloudSync();
  return saved;
}

async function remove(store, id) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => { changes.postMessage({ store }); resolve(); };
    tx.onerror = () => reject(tx.error);
  });
  scheduleCloudSync();
}

async function writeLocal(store, value) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => { changes.postMessage({ store }); resolve(value); };
    tx.onerror = () => reject(tx.error);
  });
}

async function cloudRequest(path, options = {}) {
  const response = await fetch(`${cloudApi}${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
  });
  if (!response.ok) {
    const error = new Error(`Cloud request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return response;
}

function recordTime(record) {
  const time = Date.parse(record?.updatedAt || record?.createdAt || '');
  return Number.isFinite(time) ? time : 0;
}

function setCloudStatus(status) {
  state.cloudStatus = status;
  const label = app.querySelector('[data-cloud-status]');
  if (label) label.textContent = status === 'synced' ? 'Cloud synced' : status === 'restricted' ? 'Owner role required' : status === 'offline' ? 'Cloud offline' : 'Cloud sync';
}

async function uploadCloudFile(file) {
  if (!(file.blob instanceof Blob) || file.blob.size > 8 * 1024 * 1024) throw new Error('This attachment exceeds the 8 MB cloud limit.');
  const bytes = new Uint8Array(await file.blob.arrayBuffer());
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  const response = await cloudRequest(`/files/${encodeURIComponent(file.id)}`, {
    method: 'PUT',
    body: JSON.stringify({ name: file.name, mimeType: file.mime, itemId: file.itemId, contentBase64: btoa(binary) })
  });
  return response.json();
}

async function syncCloud() {
  if (!cloudEnabled) return;
  if (cloudSyncPromise) return cloudSyncPromise;
  cloudSyncPromise = (async () => {
    setCloudStatus('syncing');
    const response = await cloudRequest('/snapshot');
    const snapshot = await response.json();
    const remoteRecords = new Map((snapshot.records || []).map(entry => [`${entry.store}:${entry.id}`, entry]));
    const recordStores = ['properties', 'rooms', 'items', 'projects'];
    const localRecordKeys = new Set();
    for (const store of recordStores) {
      for (const local of await all(store)) {
        const key = `${store}:${local.id}`;
        localRecordKeys.add(key);
        const remote = remoteRecords.get(key);
        if (!remote || recordTime(local) > Date.parse(remote.updatedAt || remote.record?.updatedAt || '') || !Number.isFinite(Date.parse(remote.updatedAt || ''))) {
          await cloudRequest(`/records/${encodeURIComponent(store)}/${encodeURIComponent(local.id)}`, { method: 'PUT', body: JSON.stringify(local) });
        } else if (Date.parse(remote.updatedAt) > recordTime(local)) {
          await writeLocal(store, { ...remote.record, updatedAt: remote.updatedAt });
        }
      }
    }
    for (const remote of remoteRecords.values()) {
      const key = `${remote.store}:${remote.id}`;
      if (!recordStores.includes(remote.store) || localRecordKeys.has(key)) continue;
      await writeLocal(remote.store, { ...remote.record, updatedAt: remote.updatedAt });
    }
    const localFiles = await all('files');
    const remoteFiles = new Map((snapshot.files || []).map(file => [file.id, file]));
    for (const local of localFiles) {
      const remote = remoteFiles.get(local.id);
      if (!remote || recordTime(local) > Date.parse(remote.updatedAt || remote.createdAt || '')) {
        const uploaded = await uploadCloudFile(local);
        await writeLocal('files', { ...local, ...uploaded, blob: local.blob, updatedAt: uploaded.updatedAt || new Date().toISOString() });
      } else if (Date.parse(remote.updatedAt || remote.createdAt || '') > recordTime(local)) {
        const download = await cloudRequest(`/files/${encodeURIComponent(remote.id)}`);
        await writeLocal('files', { ...remote, blob: await download.blob(), updatedAt: remote.updatedAt || remote.createdAt });
      }
      remoteFiles.delete(local.id);
    }
    for (const remote of remoteFiles.values()) {
      const download = await cloudRequest(`/files/${encodeURIComponent(remote.id)}`);
      await writeLocal('files', { ...remote, blob: await download.blob(), updatedAt: remote.updatedAt || remote.createdAt });
    }
    setCloudStatus('synced');
  })().catch(error => {
    setCloudStatus(error.status === 403 ? 'restricted' : 'offline');
    console.warn('HomeAsset cloud sync is pending.', error.message);
  }).finally(() => { cloudSyncPromise = null; });
  return cloudSyncPromise;
}

function scheduleCloudSync() {
  if (!cloudEnabled) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => syncCloud(), 250);
}

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function money(value = 0) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value) || 0);
}

function dateLabel(value) {
  if (!value) return 'Not set';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.valueOf()) ? 'Not set' : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

function daysUntil(value) {
  if (!value) return Infinity;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((new Date(`${value}T00:00:00`) - today) / 86400000);
}

function toast(message) {
  document.querySelector('.toast')?.remove();
  const element = document.createElement('div');
  element.className = 'toast';
  element.textContent = message;
  document.body.append(element);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.remove(), 2800);
}

function propertyName(id) {
  return state.data.properties?.find(property => property.id === id)?.name || 'Unassigned property';
}

function roomName(id) {
  return state.data.rooms?.find(room => room.id === id)?.name || 'No room';
}

function activeAlerts() {
  return (state.data.alerts || []).filter(alert => !alert.dismissed);
}

async function refreshAlerts() {
  const [items, projects, oldAlerts] = await Promise.all([all('items'), all('projects'), all('alerts')]);
  const desired = [];
  for (const item of items) {
    const warrantyDays = daysUntil(item.warrantyUntil);
    if (warrantyDays <= 45) desired.push({ id: `warranty:${item.id}`, kind: 'warranty', title: warrantyDays < 0 ? 'Warranty expired' : 'Warranty expiring soon', detail: `${item.name} · ${propertyName(item.propertyId)}`, dueDate: item.warrantyUntil, targetId: item.id });
    const serviceDays = daysUntil(item.serviceDue);
    if (serviceDays <= 30) desired.push({ id: `service:${item.id}`, kind: 'service', title: serviceDays < 0 ? 'Service overdue' : 'Service due soon', detail: `${item.name} · ${propertyName(item.propertyId)}`, dueDate: item.serviceDue, targetId: item.id });
  }
  for (const project of projects) {
    if (Number(project.spent) > Number(project.budget) && Number(project.budget) > 0) desired.push({ id: `budget:${project.id}`, kind: 'budget', title: 'Project over budget', detail: `${project.name} · over by ${money(project.spent - project.budget)}`, targetId: project.id });
  }
  const oldById = new Map(oldAlerts.map(alert => [alert.id, alert]));
  const nextIds = new Set(desired.map(alert => alert.id));
  for (const alert of desired) {
    const previous = oldById.get(alert.id);
    const updated = { ...previous, ...alert, dismissed: previous?.dismissed || false };
    if (!previous || previous.title !== updated.title || previous.detail !== updated.detail || previous.dueDate !== updated.dueDate) await put('alerts', updated);
  }
  for (const alert of oldAlerts) if (/^(warranty|service|budget):/.test(alert.id) && !nextIds.has(alert.id)) await remove('alerts', alert.id);
}

async function refresh() {
  if (cloudEnabled) await syncCloud();
  const entries = await Promise.all(STORES.map(async store => [store, await all(store)]));
  state.data = Object.fromEntries(entries);
  if (!state.propertyId && state.data.properties.length) state.propertyId = state.data.properties[0].id;
  if (state.propertyId && !state.data.properties.some(property => property.id === state.propertyId)) state.propertyId = state.data.properties[0]?.id || null;
  await refreshAlerts();
  state.data.alerts = await all('alerts');
  render();
}

const navItems = [
  ['overview', 'Overview', 'home'], ['properties', 'Properties', 'building'],
  ['floorplan', 'Floor plan', 'plan'], ['items', 'Assets', 'box'],
  ['projects', 'Projects', 'briefcase'], ['alerts', 'Alerts', 'bell']
];

function navButton([key, label, glyph], mobile = false) {
  const count = key === 'alerts' ? activeAlerts().length : 0;
  return `<button class="nav-button ${state.view === key ? 'active' : ''}" data-view="${key}" aria-label="${label}">${icon(glyph)}<span>${label}</span>${count ? `<b class="nav-count">${count}</b>` : ''}</button>`;
}

function renderShell(content) {
  const active = navItems.find(item => item[0] === state.view);
  const cloudLabel = cloudEnabled ? state.cloudStatus === 'synced' ? 'Cloud synced' : state.cloudStatus === 'restricted' ? 'Owner role required' : state.cloudStatus === 'offline' ? 'Cloud offline' : 'Cloud sync' : 'Offline & private';
  return `<div class="app-shell">
    <aside class="sidebar">
      <div class="brand"><div class="brand-mark">${icon('house', 20)}</div><div><div class="brand-name">HomeAsset</div><div class="brand-tag">Your home, accounted for.</div></div></div>
      <div class="nav-label">Workspace</div><nav class="nav">${navItems.map(item => navButton(item)).join('')}</nav>
      <div class="sidebar-bottom"><div class="storage-note"><span class="storage-dot"></span>Stored on this device</div><div class="profile"><div class="avatar">HA</div><div><div class="profile-name">Private space</div><div class="profile-sub">Local data only</div></div><button class="lock-button" data-action="lock" aria-label="Lock app" title="Lock app">${icon('lock', 16)}</button></div></div>
    </aside>
    <section class="workspace">
      <header class="topbar"><div class="crumb">HomeAsset <span aria-hidden="true"> / </span> <strong>${active?.[1] || 'Overview'}</strong></div><div class="top-actions"><div class="local-label">${icon('lock', 14)} <span data-cloud-status>${cloudLabel}</span></div>${hostedAuth ? '<a class="text-button" href="/.auth/logout">Sign out</a>' : ''}<button class="icon-button" data-action="lock" title="Lock app" aria-label="Lock app">${icon('lock')}</button></div></header>
      <div class="content">${content}</div>
    </section>
    <nav class="mobile-nav">${navItems.filter(item => ['overview', 'properties', 'floorplan', 'items', 'alerts'].includes(item[0])).map(item => navButton(item, true)).join('')}</nav>
  </div>${state.modal || ''}`;
}

function pageHead(eyebrow, title, description, button = '') {
  return `<div class="page-head"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p class="subtitle">${description}</p></div>${button}</div>`;
}

function metric(label, value, note, glyph) {
  return `<div class="metric"><div class="metric-top"><span>${label}</span><span class="metric-icon">${icon(glyph, 15)}</span></div><div class="metric-value">${value}</div><div class="metric-foot">${note}</div></div>`;
}

function empty(title, detail, action = '') {
  return `<div class="empty"><strong>${title}</strong>${detail}${action ? `<div style="margin-top:13px">${action}</div>` : ''}</div>`;
}

function overviewView() {
  const { properties, rooms, items, projects } = state.data;
  const assetsValue = items.reduce((sum, item) => sum + (Number(item.purchasePrice) || 0), 0);
  const alerts = activeAlerts().slice(0, 4);
  const propertyRows = properties.slice(0, 5).map(property => {
    const propertyRooms = rooms.filter(room => room.propertyId === property.id).length;
    const count = items.filter(item => item.propertyId === property.id).length;
    return `<div class="property-row"><div class="property-symbol">${icon('house')}</div><div><div class="property-title">${escapeHtml(property.name)}</div><div class="property-meta">${escapeHtml(property.type || 'Property')} · ${count} assets</div></div><div class="property-rooms">${propertyRooms} rooms</div></div>`;
  }).join('');
  return `${pageHead('Your portfolio', 'Good to have it all in one place.', 'A clear view of your properties, possessions and upcoming care.', `<button class="button" data-action="new-property">${icon('plus', 15)} Add property</button>`)}
    <section class="metrics">${metric('Properties', properties.length, 'Places you manage', 'building')}${metric('Assets tracked', items.length, 'Across your properties', 'box')}${metric('Recorded value', money(assetsValue), 'Purchase value, approximate', 'rupee')}${metric('Needs attention', activeAlerts().length, `${projects.filter(project => project.status !== 'Complete').length} active projects`, 'bell')}</section>
    <div class="dashboard-grid"><section class="section"><div class="section-head"><h2>Your properties</h2><button class="text-button" data-view="properties">View all →</button></div><div class="property-list">${propertyRows || empty('Start with a property', 'Add a home, rental or shop to begin your inventory.', `<button class="button secondary" data-action="new-property">${icon('plus', 14)} Add property</button>`)}</div></section>
    <section class="section"><div class="section-head"><h2>Needs attention</h2><button class="text-button" data-view="alerts">All alerts →</button></div><div class="alert-list">${alerts.length ? alerts.map(alert => `<div class="alert-row"><span class="alert-mark ${alert.kind === 'budget' || daysUntil(alert.dueDate) < 0 ? 'red' : ''}"></span><div><div class="alert-title">${escapeHtml(alert.title)}</div><div class="alert-detail">${escapeHtml(alert.detail)}${alert.dueDate ? ` · ${dateLabel(alert.dueDate)}` : ''}</div></div></div>`).join('') : empty('Nothing urgent right now', 'Your warranties, servicing and project budgets are looking good.')}</div></section></div>`;
}

function propertiesView() {
  const { properties, rooms, items } = state.data;
  const rows = properties.map(property => {
    const propertyRooms = rooms.filter(room => room.propertyId === property.id);
    const propertyItems = items.filter(item => item.propertyId === property.id);
    return `<article class="project-card"><div class="project-top"><div><h3>${escapeHtml(property.name)}</h3><div class="project-desc">${escapeHtml(property.type || 'Property')}${property.address ? ` · ${escapeHtml(property.address)}` : ''}</div></div><button class="icon-button" data-action="edit-property" data-id="${escapeHtml(property.id)}" title="Edit property" aria-label="Edit property">${icon('wrench', 15)}</button></div><div class="project-foot"><span>${propertyRooms.length} rooms · ${propertyItems.length} assets</span><button class="text-button" data-action="open-plan" data-id="${escapeHtml(property.id)}">Open floor plan →</button></div></article>`;
  }).join('');
  return `${pageHead('Places', 'Properties', 'Keep each home, rental and workspace organized.', `<button class="button" data-action="new-property">${icon('plus', 15)} Add property</button>`)}<div class="project-grid">${rows || empty('No properties yet', 'Add a property to start mapping rooms and cataloging assets.', `<button class="button" data-action="new-property">${icon('plus', 14)} Add property</button>`)}</div>`;
}

function itemRow(item) {
  const warranty = daysUntil(item.warrantyUntil);
  const status = warranty < 0 ? '<span class="status bad">Expired</span>' : warranty <= 45 ? '<span class="status warn">Expiring</span>' : '<span class="status">Covered</span>';
  return `<tr><td><button class="text-button asset-name" data-action="item-detail" data-id="${escapeHtml(item.id)}">${escapeHtml(item.name)}</button><div class="asset-sub">${escapeHtml(item.brand || item.category || 'Asset')}${item.model ? ` · ${escapeHtml(item.model)}` : ''}</div></td><td>${escapeHtml(propertyName(item.propertyId))}</td><td>${escapeHtml(roomName(item.roomId))}</td><td>${money(item.purchasePrice)}</td><td>${item.warrantyUntil ? `${dateLabel(item.warrantyUntil)} ${status}` : '<span class="status">Not set</span>'}</td><td><button class="icon-button" data-action="item-detail" data-id="${escapeHtml(item.id)}" aria-label="Open asset">${icon('file', 15)}</button></td></tr>`;
}

function itemsView() {
  const filtered = state.data.items.filter(item => {
    const value = `${item.name} ${item.brand || ''} ${item.model || ''} ${propertyName(item.propertyId)} ${roomName(item.roomId)}`.toLowerCase();
    return value.includes(state.search.toLowerCase());
  });
  return `${pageHead('Inventory', 'Assets', `${state.data.items.length} items recorded across your spaces.`, `<button class="button" data-action="new-item">${icon('plus', 15)} Add asset</button>`)}
    <section class="section"><div class="section-head"><div class="toolbar"><input class="search" id="asset-search" placeholder="Search assets, brands, properties…" value="${escapeHtml(state.search)}" aria-label="Search assets"></div><span class="property-rooms">${filtered.length} results</span></div><div class="table-wrap"><table><thead><tr><th>Asset</th><th>Property</th><th>Room</th><th>Purchase value</th><th>Warranty</th><th></th></tr></thead><tbody>${filtered.map(itemRow).join('')}</tbody></table>${filtered.length ? '' : empty(state.data.items.length ? 'No matching assets' : 'Your inventory starts here', state.data.items.length ? 'Try another search.' : 'Add appliances, furniture and fixtures to keep their details in one place.', state.data.items.length ? '' : `<button class="button secondary" data-action="new-item">${icon('plus', 14)} Add an asset</button>`)}</div></section>`;
}

function roomCard(room, roomItems) {
  return `<article class="room" data-room="${escapeHtml(room.id)}" style="left:${Number(room.x) || 40}px;top:${Number(room.y) || 40}px;width:${Number(room.width) || 240}px;min-height:${Number(room.height) || 165}px"><div class="room-head" data-move-room="${escapeHtml(room.id)}"><strong>${escapeHtml(room.name)}</strong><span>${roomItems.length} items</span></div><div class="room-items">${roomItems.map(item => `<button class="room-item" data-action="item-detail" data-id="${escapeHtml(item.id)}" title="${escapeHtml(item.name)}">${icon(item.category === 'Furniture' ? 'sofa' : item.category === 'Appliance' ? 'bolt' : 'box', 15)}<span>${escapeHtml(item.name)}</span></button>`).join('')}</div></article>`;
}

function floorplanView() {
  const property = state.data.properties.find(entry => entry.id === state.propertyId);
  const options = state.data.properties.map(entry => `<option value="${escapeHtml(entry.id)}" ${entry.id === state.propertyId ? 'selected' : ''}>${escapeHtml(entry.name)}</option>`).join('');
  const rooms = state.data.rooms.filter(room => room.propertyId === state.propertyId);
  const types = [['Appliance', 'bolt'], ['Furniture', 'sofa'], ['Fixture', 'wrench']];
  const roomCards = rooms.map(room => roomCard(room, state.data.items.filter(item => item.roomId === room.id))).join('');
  const worldWidth = Math.max(3600, ...rooms.map(room => (Number(room.x) || 0) + (Number(room.width) || 240) + 1000));
  const worldHeight = Math.max(2200, ...rooms.map(room => (Number(room.y) || 0) + (Number(room.height) || 165) + 800));
  return `${pageHead('Spatial inventory', 'Floor plan', property ? `Arrange rooms and place assets at ${escapeHtml(property.name)}.` : 'Add a property to begin laying out rooms.', `<div class="toolbar"><select class="select" id="plan-property" aria-label="Choose property">${options || '<option value="">No properties</option>'}</select><button class="button" data-action="new-room" ${property ? '' : 'disabled'}>${icon('plus', 15)} Add room</button></div>`)}
    <div class="canvas-layout"><aside class="palette"><h3>Asset palette</h3><div class="palette-label">Drag or tap, then choose a room</div>${types.map(([type, glyph]) => `<div class="palette-label">${type}</div>${(type === 'Appliance' ? ['Refrigerator', 'Washing machine', 'Air conditioner'] : type === 'Furniture' ? ['Sofa', 'Dining table', 'Bed'] : ['Ceiling light', 'Water heater', 'Kitchen sink']).map(name => `<button class="palette-item ${state.paletteSelection?.name === name ? 'selected' : ''}" draggable="true" data-palette-name="${name}" data-category="${type}">${icon(glyph, 14)} ${name}</button>`).join('')}`).join('')}<button class="button secondary" style="width:100%;margin-top:12px" data-action="new-item">${icon('plus', 14)} Asset details</button></aside>
    <div class="canvas-viewport" id="canvas-viewport"><div class="canvas-tools"><button class="icon-button" data-action="zoom-out" title="Zoom out" aria-label="Zoom out">${icon('zoomOut', 15)}</button><button class="icon-button" data-action="zoom-in" title="Zoom in" aria-label="Zoom in">${icon('zoomIn', 15)}</button><button class="icon-button" data-action="reset-zoom" title="Reset zoom" aria-label="Reset zoom">1:1</button></div><div class="canvas-world" id="canvas-world" style="width:${worldWidth}px;height:${worldHeight}px;transform:scale(${state.zoom})">${roomCards}</div><div class="canvas-hint">Drag room headers to arrange · Tap a palette asset, then a room</div></div></div>`;
}

function projectsView() {
  const cards = state.data.projects.map(project => {
    const percentage = project.budget ? Math.round((Number(project.spent) / Number(project.budget)) * 100) : 0;
    const linked = (project.linkedItemIds || []).length;
    return `<article class="project-card"><div class="project-top"><h3>${escapeHtml(project.name)}</h3><span class="status ${percentage > 100 ? 'bad' : project.status === 'Complete' ? '' : 'warn'}">${escapeHtml(project.status || 'Planning')}</span></div><p class="project-desc">${escapeHtml(project.description || 'No project notes yet.')}</p><div class="budget-label"><span>Spent ${money(project.spent)}</span><strong>Budget ${money(project.budget)}</strong></div><div class="budget-track"><div class="budget-fill ${percentage > 100 ? 'over' : ''}" style="width:${Math.min(percentage, 100)}%"></div></div><div class="project-foot"><span>${(project.workers || []).length} workers · ${(project.materials || []).length} materials · ${linked} linked assets</span><button class="text-button" data-action="edit-project" data-id="${escapeHtml(project.id)}">Manage →</button></div></article>`;
  }).join('');
  return `${pageHead('Work in progress', 'Projects', 'Renovations, budgets, materials and the assets they affect.', `<button class="button" data-action="new-project">${icon('plus', 15)} New project</button>`)}<div class="project-grid">${cards || empty('No projects underway', 'Create a project to track workers, materials and spending across properties.', `<button class="button" data-action="new-project">${icon('plus', 14)} Create project</button>`)}</div>`;
}

function alertsView() {
  const alerts = activeAlerts();
  const rows = alerts.map(alert => `<div class="alert-row"><span class="alert-mark ${alert.kind === 'budget' || daysUntil(alert.dueDate) < 0 ? 'red' : ''}"></span><div style="flex:1"><div class="alert-title">${escapeHtml(alert.title)}</div><div class="alert-detail">${escapeHtml(alert.detail)}${alert.dueDate ? ` · ${dateLabel(alert.dueDate)}` : ''}</div></div><button class="text-button" data-action="dismiss-alert" data-id="${escapeHtml(alert.id)}">Dismiss</button></div>`).join('');
  return `${pageHead('Care & budgets', 'Alert center', 'Warranty windows, upcoming service and project spend are checked on this device.', `<button class="button secondary" data-action="refresh-alerts">${icon('calendar', 15)} Check now</button>`)}<section class="section"><div class="section-head"><h2>${alerts.length} open ${alerts.length === 1 ? 'alert' : 'alerts'}</h2><span class="property-rooms">Generated from your local records</span></div><div class="alert-list">${rows || empty('All caught up', 'New alerts appear here when warranties or service dates approach, or a project exceeds its budget.')}</div></section>`;
}

function render() {
  if (!state.unlocked) return renderPin();
  const views = { overview: overviewView, properties: propertiesView, floorplan: floorplanView, items: itemsView, projects: projectsView, alerts: alertsView };
  app.innerHTML = renderShell((views[state.view] || overviewView)());
  bind();
}

function renderPin(error = '') {
  const configured = localStorage.getItem('homeasset-pin-hash');
  app.innerHTML = `<section class="pin-screen"><form class="pin-panel" id="pin-form"><div class="pin-brand"><div class="brand-mark">${icon('house', 20)}</div><div class="brand-name">HomeAsset</div></div><div class="eyebrow">Private by design</div><h1>${configured ? 'Welcome back.' : 'Set your 4-digit PIN.'}</h1><p>${configured ? 'Enter your local PIN to open your home inventory.' : 'Your PIN gates this device. Your records stay in local browser storage.'}</p><input id="pin-input" type="password" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{4}" maxlength="4" aria-label="Four digit PIN" placeholder="••••" required><p class="pin-error">${escapeHtml(error)}</p><button class="button" type="submit">${configured ? 'Unlock HomeAsset' : 'Create private space'}</button>${configured ? '<button class="text-button" type="button" data-action="reset-local">Reset PIN and erase local data</button>' : ''}</form></section>`;
  document.querySelector('#pin-form').addEventListener('submit', onPinSubmit);
  document.querySelector('[data-action="reset-local"]')?.addEventListener('click', resetLocalData);
}

async function pinDigest(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 120000, hash: 'SHA-256' }, key, 256);
  return [...new Uint8Array(bits)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

async function onPinSubmit(event) {
  event.preventDefault();
  const pin = document.querySelector('#pin-input').value;
  if (!/^\d{4}$/.test(pin)) return renderPin('Enter exactly four digits.');
  const existing = localStorage.getItem('homeasset-pin-hash');
  if (!existing) {
    const salt = uid();
    localStorage.setItem('homeasset-pin-salt', salt);
    localStorage.setItem('homeasset-pin-hash', await pinDigest(pin, salt));
  } else {
    const digest = await pinDigest(pin, localStorage.getItem('homeasset-pin-salt') || '');
    if (digest !== existing) return renderPin('That PIN did not match. Try again.');
  }
  state.unlocked = true;
  await refresh();
}

async function resetLocalData() {
  const prompt = cloudEnabled
    ? 'Remove all HomeAsset records from this device and Azure? Azure Blob soft-delete may retain recoverable file copies for up to 7 days.'
    : 'Erase all HomeAsset records and set up a new PIN? This cannot be undone.';
  if (!confirm(prompt)) return;
  if (cloudEnabled) {
    try {
      await cloudRequest('/snapshot', { method: 'DELETE' });
    } catch {
      toast('Cloud data was not erased. Check owner access and connectivity, then try again.');
      return;
    }
  }
  const db = await openDatabase();
  await Promise.all(STORES.map(store => new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  })));
  localStorage.removeItem('homeasset-pin-hash');
  localStorage.removeItem('homeasset-pin-salt');
  state.unlocked = false;
  render();
}

function modal(title, body, submitLabel = 'Save', wide = false) {
  state.modal = `<div class="modal-backdrop" data-action="close-modal"><section class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}"><div class="modal-head"><h2>${escapeHtml(title)}</h2><button class="icon-button" data-action="close-modal" aria-label="Close">${icon('close')}</button></div><form id="modal-form"><div class="modal-body">${body}</div><div class="modal-foot"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">${submitLabel}</button></div></form></section></div>`;
  render();
  document.querySelector('#modal-form')?.addEventListener('submit', event => event.preventDefault());
}

function field(label, name, value = '', type = 'text', options = {}) {
  const required = options.required ? 'required' : '';
  const hint = options.hint ? `<small>${options.hint}</small>` : '';
  const control = options.options ? `<select name="${name}" ${required}>${options.options.map(([key, text]) => `<option value="${escapeHtml(key)}" ${String(value) === String(key) ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}</select>` : options.textarea ? `<textarea name="${name}" ${required}>${escapeHtml(value)}</textarea>` : `<input name="${name}" type="${type}" value="${escapeHtml(value)}" ${required} ${options.step ? `step="${options.step}"` : ''} ${options.min !== undefined ? `min="${options.min}"` : ''}>`;
  return `<div class="field ${options.full ? 'full' : ''}"><label>${label}${options.required ? ' *' : ''}</label>${control}${hint}</div>`;
}

function openPropertyForm(property) {
  const editing = Boolean(property);
  modal(editing ? 'Edit property' : 'Add a property', `<div class="form-grid">${field('Property name', 'name', property?.name || '', 'text', { required: true })}${field('Type', 'type', property?.type || 'Home', 'text', { options: [['Home', 'Home'], ['Rental', 'Rental'], ['Shop', 'Shop'], ['Office', 'Office'], ['Other', 'Other']] })}${field('Address', 'address', property?.address || '', 'text', { full: true })}</div>`, editing ? 'Save changes' : 'Add property');
  document.querySelector('#modal-form').onsubmit = async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const record = { ...property, id: property?.id || uid(), name: form.get('name').trim(), type: form.get('type'), address: form.get('address').trim(), createdAt: property?.createdAt || new Date().toISOString() };
    await put('properties', record);
    state.propertyId = record.id;
    state.modal = null;
    await refresh();
    toast(editing ? 'Property updated.' : 'Property added.');
  };
}

function openRoomForm() {
  if (!state.propertyId) return openPropertyForm();
  modal('Add a room', `<div class="form-grid">${field('Room name', 'name', '', 'text', { required: true })}${field('Approx. size', 'size', '', 'text', { hint: 'Optional, e.g. 4 × 5 m' })}</div>`);
  document.querySelector('#modal-form').onsubmit = async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const propertyRooms = state.data.rooms.filter(room => room.propertyId === state.propertyId);
    const index = propertyRooms.length;
    await put('rooms', { id: uid(), propertyId: state.propertyId, name: form.get('name').trim(), size: form.get('size').trim(), x: 45 + (index % 4) * 275, y: 55 + Math.floor(index / 4) * 205, width: 240, height: 165 });
    state.modal = null;
    await refresh();
    toast('Room added to floor plan.');
  };
}

function openItemForm(item, defaults = {}) {
  const editing = Boolean(item);
  const current = item || {};
  const properties = state.data.properties;
  if (!properties.length) return openPropertyForm();
  const propertyId = current.propertyId || defaults.propertyId || state.propertyId || properties[0]?.id || '';
  const rooms = state.data.rooms.filter(room => room.propertyId === propertyId);
  const custom = Object.entries(current.customFields || {}).map(([key, value]) => `${key}=${value}`).join('\n');
  const body = `<div class="form-grid">${field('Asset name', 'name', current.name || defaults.name || '', 'text', { required: true })}${field('Category', 'category', current.category || defaults.category || 'Appliance', 'text', { options: CATEGORIES.map(category => [category, category]) })}${field('Property', 'propertyId', propertyId, 'text', { options: properties.map(entry => [entry.id, entry.name]), required: true })}${field('Room', 'roomId', current.roomId || defaults.roomId || '', 'text', { options: [['', 'Not assigned'], ...rooms.map(room => [room.id, room.name])] })}${field('Brand', 'brand', current.brand || '')}${field('Model', 'model', current.model || '')}${field('Serial number', 'serial', current.serial || '')}${field('Purchase date', 'purchaseDate', current.purchaseDate || '', 'date')}${field('Purchase price (₹)', 'purchasePrice', current.purchasePrice || '', 'number', { min: 0, step: '1' })}${field('Warranty ends', 'warrantyUntil', current.warrantyUntil || '', 'date')}${field('Next service due', 'serviceDue', current.serviceDue || '', 'date')}${field('Custom fields', 'customFields', custom, 'text', { full: true, textarea: true, hint: 'One per line, in key=value format.' })}</div>`;
  modal(editing ? `Edit ${current.name}` : 'Add an asset', body, editing ? 'Save asset' : 'Add asset', true);
  const formElement = document.querySelector('#modal-form');
  formElement.querySelector('[name="propertyId"]').addEventListener('change', event => {
    const roomSelect = formElement.querySelector('[name="roomId"]');
    roomSelect.innerHTML = `<option value="">Not assigned</option>${state.data.rooms.filter(room => room.propertyId === event.target.value).map(room => `<option value="${escapeHtml(room.id)}">${escapeHtml(room.name)}</option>`).join('')}`;
  });
  formElement.onsubmit = async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const customFields = Object.fromEntries(String(form.get('customFields') || '').split('\n').map(line => line.split('=').map(part => part.trim())).filter(parts => parts.length > 1 && parts[0]));
    await put('items', { ...current, id: current.id || uid(), name: String(form.get('name')).trim(), category: form.get('category'), propertyId: form.get('propertyId'), roomId: form.get('roomId') || '', brand: String(form.get('brand') || '').trim(), model: String(form.get('model') || '').trim(), serial: String(form.get('serial') || '').trim(), purchaseDate: form.get('purchaseDate'), purchasePrice: Number(form.get('purchasePrice')) || 0, warrantyUntil: form.get('warrantyUntil'), serviceDue: form.get('serviceDue'), customFields, serviceHistory: current.serviceHistory || [], createdAt: current.createdAt || new Date().toISOString() });
    state.modal = null;
    await refresh();
    toast(editing ? 'Asset details saved.' : 'Asset added to your inventory.');
  };
}

function openProjectForm(project) {
  const editing = Boolean(project);
  const current = project || {};
  if (!state.data.properties.length) return openPropertyForm();
  const chosenProperties = current.propertyIds || (current.propertyId ? [current.propertyId] : state.propertyId ? [state.propertyId] : []);
  const chosenItems = current.linkedItemIds || [];
  const properties = state.data.properties;
  const body = `<div class="form-grid">${field('Project name', 'name', current.name || '', 'text', { required: true })}${field('Status', 'status', current.status || 'Planning', 'text', { options: [['Planning', 'Planning'], ['In progress', 'In progress'], ['On hold', 'On hold'], ['Complete', 'Complete']] })}${field('Properties', 'propertyIds', '', 'text', { options: properties.map(property => [property.id, property.name]), full: true, hint: 'Use Ctrl or Command to choose multiple properties.' })}${field('Description', 'description', current.description || '', 'text', { textarea: true, full: true })}${field('Budget (₹)', 'budget', current.budget || '', 'number', { min: 0, step: '1' })}${field('Spent (₹)', 'spent', current.spent || '', 'number', { min: 0, step: '1' })}${field('Workers', 'workers', (current.workers || []).join(', '), 'text', { full: true, hint: 'Separate names with commas.' })}${field('Materials', 'materials', (current.materials || []).join(', '), 'text', { full: true, hint: 'Separate materials with commas.' })}${field('Linked assets', 'linkedItemIds', '', 'text', { options: state.data.items.map(item => [item.id, `${item.name} · ${propertyName(item.propertyId)}`]), full: true, hint: 'Select one or more related assets.' })}${field('Start date', 'startDate', current.startDate || '', 'date')}${field('Target date', 'endDate', current.endDate || '', 'date')}</div>`;
  modal(editing ? 'Manage project' : 'Create a project', body, editing ? 'Save project' : 'Create project', true);
  const formElement = document.querySelector('#modal-form');
  for (const [name, values] of [['propertyIds', chosenProperties], ['linkedItemIds', chosenItems]]) {
    const select = formElement.querySelector(`[name="${name}"]`);
    select.multiple = true;
    select.size = Math.min(5, Math.max(2, select.options.length));
    [...select.options].forEach(option => { option.selected = values.includes(option.value); });
  }
  formElement.onsubmit = async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parseList = value => String(value || '').split(',').map(part => part.trim()).filter(Boolean);
    await put('projects', { ...current, id: current.id || uid(), name: String(form.get('name')).trim(), status: form.get('status'), description: String(form.get('description') || '').trim(), propertyIds: form.getAll('propertyIds'), linkedItemIds: form.getAll('linkedItemIds'), budget: Number(form.get('budget')) || 0, spent: Number(form.get('spent')) || 0, workers: parseList(form.get('workers')), materials: parseList(form.get('materials')), startDate: form.get('startDate'), endDate: form.get('endDate'), createdAt: current.createdAt || new Date().toISOString() });
    state.modal = null;
    await refresh();
    toast(editing ? 'Project updated.' : 'Project created.');
  };
}

function openItemDetail(item) {
  const history = item.serviceHistory || [];
  const files = state.data.files.filter(file => file.itemId === item.id);
  const fileRows = files.map(file => `<div class="file-row"><a href="${URL.createObjectURL(file.blob)}" download="${escapeHtml(file.name)}">${icon('file', 13)} ${escapeHtml(file.name)}</a><small>${(file.size / 1024).toFixed(0)} KB · ${dateLabel(file.createdAt?.slice(0, 10))}</small></div>`).join('');
  const custom = Object.entries(item.customFields || {}).map(([key, value]) => `<div class="history-row"><span>${escapeHtml(key)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');
  const linked = state.data.projects.filter(project => (project.linkedItemIds || []).includes(item.id));
  const body = `<div class="detail-strip"><div class="detail-stat"><span>Property</span><strong>${escapeHtml(propertyName(item.propertyId))}</strong></div><div class="detail-stat"><span>Room</span><strong>${escapeHtml(roomName(item.roomId))}</strong></div><div class="detail-stat"><span>Purchase value</span><strong>${money(item.purchasePrice)}</strong></div></div><div class="form-grid">${field('Brand', 'brand', item.brand || '')}${field('Model', 'model', item.model || '')}${field('Serial number', 'serial', item.serial || '')}${field('Purchase date', 'purchaseDate', item.purchaseDate || '', 'date')}${field('Warranty ends', 'warrantyUntil', item.warrantyUntil || '', 'date')}${field('Next service due', 'serviceDue', item.serviceDue || '', 'date')}</div><div class="detail-section"><h3>Service history</h3>${history.map(entry => `<div class="history-row"><span>${escapeHtml(entry.note)}</span><small>${dateLabel(entry.date)}</small></div>`).join('') || '<div class="asset-sub">No service history recorded.</div>'}<div class="toolbar" style="margin-top:9px"><input class="search" id="service-note" placeholder="Service completed or note…" aria-label="Service history note"><button class="button secondary" data-action="log-service" data-id="${escapeHtml(item.id)}">${icon('wrench', 14)} Log service</button></div></div><div class="detail-section"><h3>Bills & attachments</h3>${fileRows || '<div class="asset-sub">No bills or files attached.</div>'}<label class="button secondary" style="margin-top:9px;cursor:pointer">${icon('file', 14)} Attach bill or file<input id="file-input" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" multiple hidden></label></div>${custom ? `<div class="detail-section"><h3>Custom fields</h3>${custom}</div>` : ''}${linked.length ? `<div class="detail-section"><h3>Linked projects</h3>${linked.map(project => `<div class="history-row"><span>${escapeHtml(project.name)}</span><small>${escapeHtml(project.status)}</small></div>`).join('')}</div>` : ''}`;
  modal(item.name, body, 'Edit asset');
  const form = document.querySelector('#modal-form');
  form.onsubmit = event => { event.preventDefault(); state.modal = null; openItemForm(item); };
  form.querySelector('#file-input').addEventListener('change', async event => {
    const filesToAdd = [...event.target.files];
    const supportedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png']);
    if (filesToAdd.some(file => file.size > 8 * 1024 * 1024 || (cloudEnabled && !supportedTypes.has(file.type)))) {
      toast('Cloud attachments must be PDF, JPEG or PNG files under 8 MB.');
      event.target.value = '';
      return;
    }
    for (const file of filesToAdd) await put('files', { id: uid(), itemId: item.id, name: file.name, mime: file.type, size: file.size, blob: file, createdAt: new Date().toISOString() });
    await refresh();
    openItemDetail(item);
    toast('File attached to asset.');
  });
  form.querySelector('[data-action="log-service"]').addEventListener('click', async () => {
    const note = form.querySelector('#service-note').value.trim();
    if (!note) return toast('Add a short service note first.');
    const entry = { date: new Date().toISOString().slice(0, 10), note };
    await put('items', { ...item, serviceHistory: [...history, entry] });
    await refresh();
    openItemDetail({ ...item, serviceHistory: [...history, entry] });
    toast('Service entry recorded.');
  });
}

async function createFromPalette(roomId, name, category) {
  const room = state.data.rooms.find(entry => entry.id === roomId);
  if (!room) return;
  const item = { id: uid(), propertyId: room.propertyId, roomId, name, category, purchasePrice: 0, serviceHistory: [], customFields: {}, createdAt: new Date().toISOString() };
  await put('items', item);
  await refresh();
  openItemDetail(item);
}

function closeModal() {
  state.modal = null;
  render();
}

function handleAction(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;
  if (action === 'close-modal') return closeModal();
  if (action === 'new-property') return openPropertyForm();
  if (action === 'edit-property') return openPropertyForm(state.data.properties.find(property => property.id === id));
  if (action === 'new-room') return openRoomForm();
  if (action === 'new-item') return openItemForm();
  if (action === 'item-detail') return openItemDetail(state.data.items.find(item => item.id === id));
  if (action === 'new-project') return openProjectForm();
  if (action === 'edit-project') return openProjectForm(state.data.projects.find(project => project.id === id));
  if (action === 'open-plan') { state.propertyId = id; state.view = 'floorplan'; return render(); }
  if (action === 'zoom-in') { state.zoom = Math.min(1.7, state.zoom + 0.1); return render(); }
  if (action === 'zoom-out') { state.zoom = Math.max(0.5, state.zoom - 0.1); return render(); }
  if (action === 'reset-zoom') { state.zoom = 1; return render(); }
  if (action === 'dismiss-alert') {
    const alert = state.data.alerts.find(entry => entry.id === id);
    return alert && put('alerts', { ...alert, dismissed: true }).then(refresh);
  }
  if (action === 'refresh-alerts') return refresh().then(() => toast('Alerts checked against your local records.'));
  if (action === 'lock') { state.unlocked = false; state.modal = null; clearTimeout(idleTimer); return render(); }
}

function bind() {
  app.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
    state.view = button.dataset.view;
    state.search = '';
    render();
  }));
  app.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', event => {
    if (button.classList.contains('modal-backdrop') && event.target !== button) return;
    handleAction(button);
  }));
  app.querySelector('#plan-property')?.addEventListener('change', event => {
    state.propertyId = event.target.value;
    render();
  });
  app.querySelector('#asset-search')?.addEventListener('input', event => {
    const cursor = event.target.selectionStart;
    state.search = event.target.value;
    render();
    const next = app.querySelector('#asset-search');
    next.focus();
    next.setSelectionRange(cursor, cursor);
  });
  app.querySelectorAll('.palette-item').forEach(element => element.addEventListener('dragstart', event => {
    event.dataTransfer.setData('application/x-homeasset', JSON.stringify({ name: element.dataset.paletteName, category: element.dataset.category }));
    event.dataTransfer.effectAllowed = 'copy';
  }));
  app.querySelectorAll('.palette-item').forEach(element => element.addEventListener('click', () => {
    state.paletteSelection = { name: element.dataset.paletteName, category: element.dataset.category };
    app.querySelectorAll('.palette-item').forEach(entry => entry.classList.toggle('selected', entry === element));
    toast(`Tap a room to place ${element.dataset.paletteName}.`);
  }));
  app.querySelectorAll('.room').forEach(roomElement => {
    roomElement.addEventListener('click', event => {
      if (!state.paletteSelection || event.target.closest('.room-item')) return;
      const selected = state.paletteSelection;
      state.paletteSelection = null;
      createFromPalette(roomElement.dataset.room, selected.name, selected.category);
    });
    roomElement.addEventListener('dragover', event => { event.preventDefault(); roomElement.classList.add('drop-target'); });
    roomElement.addEventListener('dragleave', () => roomElement.classList.remove('drop-target'));
    roomElement.addEventListener('drop', event => {
      event.preventDefault();
      roomElement.classList.remove('drop-target');
      try {
        const payload = JSON.parse(event.dataTransfer.getData('application/x-homeasset'));
        createFromPalette(roomElement.dataset.room, payload.name, payload.category);
      } catch { toast('That asset could not be placed.'); }
    });
  });
  bindRoomMovement();
  document.onkeydown = event => { if (event.key === 'Escape' && state.modal) closeModal(); };
}

function bindRoomMovement() {
  const viewport = app.querySelector('#canvas-viewport');
  if (!viewport) return;
  app.querySelectorAll('[data-move-room]').forEach(header => header.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) return;
    event.preventDefault();
    const roomElement = header.closest('.room');
    const room = state.data.rooms.find(entry => entry.id === header.dataset.moveRoom);
    const bounds = viewport.getBoundingClientRect();
    const initialPointerX = (event.clientX - bounds.left + viewport.scrollLeft) / state.zoom;
    const initialPointerY = (event.clientY - bounds.top + viewport.scrollTop) / state.zoom;
    const initialX = Number(room.x) || 0;
    const initialY = Number(room.y) || 0;
    const move = moveEvent => {
      const pointerX = (moveEvent.clientX - bounds.left + viewport.scrollLeft) / state.zoom;
      const pointerY = (moveEvent.clientY - bounds.top + viewport.scrollTop) / state.zoom;
      roomElement.style.left = `${Math.max(0, initialX + pointerX - initialPointerX)}px`;
      roomElement.style.top = `${Math.max(0, initialY + pointerY - initialPointerY)}px`;
    };
    const finish = async () => {
      window.removeEventListener('pointermove', move);
      const x = Math.round(parseFloat(roomElement.style.left));
      const y = Math.round(parseFloat(roomElement.style.top));
      if (Math.abs(x - initialX) + Math.abs(y - initialY) > 2) await put('rooms', { ...room, x, y });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish, { once: true });
  }));
}

changes.onmessage = event => {
  if (state.unlocked && event.data?.store) refresh();
};

function noteActivity() {
  if (!state.unlocked) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { state.unlocked = false; state.modal = null; render(); }, 10 * 60 * 1000);
}

document.addEventListener('pointerdown', noteActivity, { passive: true });
document.addEventListener('keydown', noteActivity);
window.addEventListener('online', scheduleCloudSync);
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js').catch(() => {});
render();
