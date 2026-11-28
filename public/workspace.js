/* DALIStock workspace. Reads and writes are persisted through the authenticated API. */
const icons = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  inventory: 'm12 3 9 5-9 5-9-5 9-5M3 8v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5',
  replenishment: 'M5 4h14v17H5zM9 2h6v4H9zM8 11h8M8 15h5',
  purchasing: 'M3 3h2l3 12h10l3-9H6M9 20h.01M18 20h.01',
  receiving:
    'M3 6h11v12H3zM14 10h4l3 4v4h-7M6 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  branches: 'M3 10h18M4 10v11h16V10M3 10l2-7h14l2 7M9 21v-7h6v7',
  reports: 'M4 3v18h17M8 16v-4M13 16V8M18 16V5',
  audit: 'M4 5h16v16H4zM8 3v4M16 3v4M8 12h8M8 16h5',
  search: 'm21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  alert: 'm12 3 10 18H2L12 3M12 9v5M12 17h.01',
  check: 'm5 12 4 4L19 6',
  clock: 'M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  connections:
    'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  users:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 3a4 4 0 0 1 0 8M20 21v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
};
const icon = (name) => /* HTML */ `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="${icons[name] || icons.inventory}" />
  </svg>
`;
const escapeHTML = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
function uuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
const money = (value) =>
  new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    maximumFractionDigits: 0,
  }).format(value);
let state = {
  products: [],
  requests: [],
  returns: [],
  activity: [],
  branches: [],
  suppliers: [],
  user: null,
};
const adminOnlyPages = ['reports', 'audit', 'users', 'connections'];
let current = 'overview',
  branch = 'all',
  query = '',
  stockFilter = 'all',
  busy = false;
const $ = (selector) => document.querySelector(selector);
const productById = (id) => state.products.find((p) => p.id === Number(id));
const products = () => state.products.filter((p) => branch === 'all' || p.branch === branch);
const requests = () =>
  state.requests.filter((r) => {
    const p = productById(r.productId);
    return p && (branch === 'all' || p.branch === branch);
  });
const low = (p) => p.stock <= p.reorder;
const status = (p) => (p.stock === 0 ? 'Out of stock' : low(p) ? 'Low stock' : 'In stock');
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $('#toast').classList.remove('visible'), 3500);
}
async function api(path, body) {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': state.csrfToken } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 401) {
    location.href = '/login';
    throw Error('Please sign in again.');
  }
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'Unable to complete this change.');
  return result;
}
async function loadWorkspace() {
  state = await api('/api/workspace');
  const choices = state.branches;
  if (branch !== 'all' && !choices.some((b) => b.name === branch)) branch = 'all';
  $('#branch').innerHTML =
    '<option value="all">All accessible branches</option>' +
    choices.map((b) => '<option>' + escapeHTML(b.name) + '</option>').join('');
  $('#branch').value = branch;
  $('#profile-name').textContent = state.user.name;
  $('#profile-role').textContent =
    state.user.role === 'admin'
      ? 'Administrator'
      : state.user.role === 'staff'
        ? 'Branch staff'
        : 'Read-only account';
  const initials = state.user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();
  document.querySelectorAll('.avatar').forEach((a) => (a.textContent = initials));
  $('#logout-csrf').value = state.csrfToken;
  $('#new-request').hidden = !canWrite();
  render();
}
function canWrite() {
  return (
    state.user?.role === 'admin' || (state.user?.role === 'staff' && state.branches.length > 0)
  );
}
async function persist(path, body) {
  const result = await api(path, body);
  await loadWorkspace();
  toast(result.message);
  return true;
}
function databaseError(error) {
  toast(
    error.name === 'TimeoutError'
      ? 'The connection timed out. Refresh to check whether the change was saved.'
      : error.message || 'Database connection failed.',
  );
}
async function refreshWorkspace() {
  try {
    await loadWorkspace();
  } catch (error) {
    $('#content').innerHTML =
      '<section class="panel database-error"><h2>Unable to load inventory</h2><p>' +
      escapeHTML(error.message || 'Check your connection and try again.') +
      '</p><button class="button primary" id="retry-load">Try again</button></section>';
    databaseError(error);
  }
}
const pages = {
  overview: [
    'Overview',
    'Your inventory, in focus.',
    'Keep your branches stocked and your operations moving.',
  ],
  inventory: [
    'Inventory',
    'Every product, accounted for.',
    'Track stock levels, spot shortages, and keep shelves ready.',
  ],
  replenishment: [
    'Replenishment',
    'Keep the everyday stocked.',
    'From a stock alert to an approved replenishment request.',
  ],
  purchasing: [
    'Purchase orders',
    'A clearer path to purchasing.',
    'Turn approved requests into supplier purchase orders.',
  ],
  receiving: [
    'Receiving',
    'Good things, arriving.',
    'Inspect deliveries and record quantities received at each branch.',
  ],
  branches: [
    'Branches',
    'Connected branches. One view.',
    'See how inventory is doing across your branch network.',
  ],
  reports: [
    'Reports',
    'Turn inventory into insight.',
    'A current snapshot of your stock, requests, and inventory value.',
  ],
  audit: [
    'Activity log',
    'Every movement has a story.',
    'Follow recorded changes across your accessible branches.',
  ],
  users: [
    'Users',
    'The right access for every account.',
    'Assign branch access and roles to your team.',
  ],
};
function navigation() {
  let pending = state.requests.filter((r) => r.status === 'Pending approval').length;
  $('#navigation').innerHTML = Object.entries(pages)
    .filter(([key]) => !adminOnlyPages.includes(key) || state.user?.role === 'admin')
    .map(
      ([key, [label]], i) => /* HTML */ `
        ${i === 5 ? '<div class="nav-divider"></div>' : ''}
        <a
          href="#${key}"
          class="nav-item ${current === key ? 'active' : ''}"
          ${current === key ? 'aria-current="page"' : ''}
        >
          ${icon(key)}
          <span>${label}</span>
          ${
            key === 'replenishment' && pending
              ? /* HTML */ `
                  <span class="nav-count">${pending}</span>
                `
              : ''
          }
        </a>
      `,
    )
    .join('');
}
function badge(label) {
  let style = ['In stock', 'Completed', 'Approved', 'Active'].includes(label)
    ? 'success'
    : ['Out of stock', 'Rejected', 'Returned', 'Defective / damaged'].includes(label)
      ? 'danger'
      : ['Ordered', 'Partially received'].includes(label)
        ? 'neutral'
        : '';
  return /* HTML */ `
    <span class="badge ${style}">${escapeHTML(label)}</span>
  `;
}
function statCards() {
  const ps = products(),
    rs = requests();
  return /* HTML */ `
    <div class="stats">
      ${[
        [
          'Tracked products',
          ps.length,
          'inventory',
          `${ps.reduce((s, p) => s + p.stock, 0).toLocaleString()} units on hand`,
          'Across selected branches',
        ],
        [
          'Low-stock alerts',
          ps.filter(low).length,
          'alert',
          `${ps.filter((p) => p.stock === 0).length} out of stock`,
          'Need your attention',
        ],
        [
          'Pending requests',
          rs.filter((r) => r.status === 'Pending approval').length,
          'replenishment',
          'Awaiting approval',
          'Keep replenishment moving',
        ],
        [
          'Inventory value',
          money(ps.reduce((s, p) => s + p.stock * p.price, 0)),
          'reports',
          'At recorded unit cost',
          'Current stock on hand',
        ],
      ]
        .map(
          ([title, value, ico, note, sub], i) => /* HTML */ `
            <article class="stat">
              <div class="stat-top">
                <span>${title}</span>
                <span class="stat-icon">${icon(ico)}</span>
              </div>
              <div class="stat-value">${value}</div>
              <div class="stat-note"><b class="${i === 1 ? 'warning' : ''}">${note}</b></div>
              <div class="stat-note" style="margin-top:6px">${sub}</div>
            </article>
          `,
        )
        .join('')}
    </div>
  `;
}
function productRows(list) {
  return (
    list
      .map(
        (p) => /* HTML */ `
          <tr>
            <td>
              <div class="product-cell">
                <span class="product-icon">${escapeHTML(p.emoji)}</span>
                <div>
                  <strong>${escapeHTML(p.name)}</strong>
                  <small>${escapeHTML(p.sku)} · ${escapeHTML(p.size)}</small>
                </div>
              </div>
            </td>
            <td>${escapeHTML(p.branch)}</td>
            <td>
              <span class="stock-number ${low(p) ? '' : 'normal'}">${p.stock}</span>
              <small>units</small>
            </td>
            <td>${p.reorder} units</td>
            <td>${badge(status(p))}</td>
            <td>
              ${
                canWrite()
                  ? /* HTML */ `
                      <div class="row-actions">
                        <button class="row-action" data-adjust="${p.id}">Adjust stock</button>
                        <button class="row-action" data-request="${p.id}">Replenish ↗</button>
                      </div>
                    `
                  : '—'
              }
            </td>
          </tr>
        `,
      )
      .join('') || '<tr><td colspan="6" class="empty">No products match this view.</td></tr>'
  );
}
function inventoryTable(list, title, subtitle, overview = false) {
  return /* HTML */ `
    <section class="panel table-panel">
      <div class="panel-heading">
        <div>
          <h2>${title}</h2>
          <p>${subtitle}</p>
        </div>
        ${
          overview
            ? '<a class="text-button" href="#inventory">View inventory ↗</a>'
            : /* HTML */ `
                <span class="subtle-tag">${list.length} records</span>
              `
        }
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Branch</th>
              <th>On hand</th>
              <th>Reorder level</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody id="product-rows">${productRows(list)}</tbody>
        </table>
      </div>
      <div class="table-foot">
        <span>
          ${overview ? 'Showing products that need attention' : `${list.length} branch inventory records`}
        </span>
        <span>Quantities in units</span>
      </div>
    </section>
  `;
}
function activityCards() {
  const rows = state.activity.filter((a) => branch === 'all' || a.branch === branch).slice(0, 3);
  return /* HTML */ `
    <section class="panel activity-panel">
      <div class="panel-heading">
        <div>
          <h2>Around your workspace</h2>
          <p>The latest updates, all in one place.</p>
        </div>
        <a class="text-button" href="#audit">All activity ↗</a>
      </div>
      <div class="activity-grid">
        ${
          rows
            .map(
              (a, i) => /* HTML */ `
                <div class="activity-item">
                  <span class="activity-icon">
                    ${icon(['replenishment', 'purchasing', 'check'][i])}
                  </span>
                  <div>
                    <p>${escapeHTML(a.text)}</p>
                    <small>${escapeHTML(a.branch)} · ${timeLabel(a.time)}</small>
                  </div>
                </div>
              `,
            )
            .join('') || '<p class="empty">No activity for this branch yet.</p>'
        }
      </div>
    </section>
  `;
}
function timeLabel(time) {
  return time === 'Sample activity'
    ? time
    : escapeHTML(
        new Date(time).toLocaleString('en-PH', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }),
      );
}
function overview() {
  const ps = products(),
    rs = requests(),
    healthy = ps.filter((p) => !low(p)).length,
    lowCount = ps.filter((p) => low(p) && p.stock > 0).length,
    out = ps.filter((p) => !p.stock).length,
    total = ps.length || 1;
  return /* HTML */ `
    <div class="welcome-banner">
      <span class="banner-icon">${icon('alert')}</span>
      <div>
        <strong>
          ${ps.filter(low).length ? `${ps.filter(low).length} products could use a little attention.` : 'Your shelves are in good shape.'}
        </strong>
        <p>
          ${ps.filter(low).length ? 'Review low-stock items to stay one step ahead of empty shelves.' : 'No low-stock products in this branch view.'}
        </p>
      </div>
      <button class="text-button" id="review-alerts">
        Review alerts
        <span>→</span>
      </button>
    </div>
    ${statCards()}
    <div class="dashboard-grid">
      <section class="panel">
        <div class="panel-heading">
          <div>
            <h2>A pulse on your inventory</h2>
            <p>Stock health across ${branch === 'all' ? 'all branches' : escapeHTML(branch)}</p>
          </div>
          <span class="subtle-tag">Current snapshot</span>
        </div>
        <div class="health-body">
          <div
            class="donut"
            style="--healthy:${(healthy / total) * 100}%;--available:${((healthy + lowCount) / total) * 100}%"
          >
            <div class="donut-label">
              <b>${Math.round((healthy / total) * 100)}%</b>
              <small>healthy stock</small>
            </div>
          </div>
          <div class="health-legend">
            <div class="legend-row">
              <i></i>
              In stock
              <strong>
                ${healthy}
                <small>products</small>
              </strong>
            </div>
            <div class="legend-row">
              <i></i>
              Low stock
              <strong>
                ${lowCount}
                <small>products</small>
              </strong>
            </div>
            <div class="legend-row">
              <i></i>
              Out of stock
              <strong>
                ${out}
                <small>products</small>
              </strong>
            </div>
          </div>
        </div>
        <div class="health-foot">${icon('check')} Based on saved branch inventory quantities</div>
      </section>
      <section class="panel">
        <div class="panel-heading">
          <div>
            <h2>Keep things moving</h2>
            <p>Your replenishment pipeline</p>
          </div>
          ${icon('replenishment')}
        </div>
        <div class="flow-body">
          ${[
            ['Pending approval', 'Ready for a manager’s review', 'replenishment', 'replenishment'],
            ['Approved', 'Ready to create a purchase order', 'purchasing', 'purchasing'],
            ['Ordered', 'Awaiting delivery at the branch', 'receiving', 'receiving'],
          ]
            .map(
              ([s, desc, ico, link]) => /* HTML */ `
                <a href="#${link}" class="flow-row">
                  <span class="flow-icon">${icon(ico)}</span>
                  <div>
                    <strong>${s}</strong>
                    <small>${desc}</small>
                  </div>
                  <b>
                    ${rs.filter((r) => (s === 'Ordered' ? ['Ordered', 'Partially received'].includes(r.status) : r.status === s)).length}
                  </b>
                  <span class="arrow">›</span>
                </a>
              `,
            )
            .join('')}
        </div>
      </section>
    </div>
    ${inventoryTable(ps.filter(low), 'Low stock, high priority', 'A little replenishment today. A fuller shelf tomorrow.', true)}${state.user?.role === 'admin' ? activityCards() : ''}
  `;
}
function toolbar() {
  return /* HTML */ `
    <div class="toolbar">
      <label class="search-field">
        ${icon('search')}
        <input
          id="search"
          type="search"
          placeholder="Search product or SKU…"
          value="${escapeHTML(query)}"
          aria-label="Search products"
        />
      </label>
      <select id="stock-filter" aria-label="Filter stock status">
        <option value="all" ${stockFilter === 'all' ? 'selected' : ''}>All stock statuses</option>
        <option value="low" ${stockFilter === 'low' ? 'selected' : ''}>Needs replenishment</option>
        <option value="healthy" ${stockFilter === 'healthy' ? 'selected' : ''}>In stock</option>
        <option value="out" ${stockFilter === 'out' ? 'selected' : ''}>Out of stock</option>
      </select>
      ${state.user.role === 'admin' ? '<button class="button" id="add-product">＋ Add product</button>' : ''}
    </div>
  `;
}
function filteredProducts() {
  return products().filter(
    (p) =>
      `${p.name} ${p.sku}`.toLowerCase().includes(query.toLowerCase()) &&
      (stockFilter === 'all' ||
        (stockFilter === 'low' && low(p)) ||
        (stockFilter === 'healthy' && !low(p)) ||
        (stockFilter === 'out' && p.stock === 0)),
  );
}
function returnShipmentsTable() {
  const list = (state.returns || []).filter((ret) => branch === 'all' || ret.branch === branch);
  const returnableOrders = requests().filter(
    (r) =>
      ['Ordered', 'Partially received', 'Completed'].includes(r.status) &&
      r.quantity - (r.returned || 0) > 0,
  );
  return /* HTML */ `
    <section class="panel table-panel activity-panel">
      <div class="panel-heading">
        <div>
          <h2>Return shipments</h2>
          <p>
            Defective deliveries, damaged goods, and shipments missing or not reaching the quoted
            order.
          </p>
        </div>
        <div class="row-actions">
          <span class="subtle-tag">${list.length} returns</span>
          ${
            canWrite() && returnableOrders.length
              ? '<button class="button" id="new-return">＋ Return shipment</button>'
              : ''
          }
        </div>
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Return / PO</th>
              <th>Branch</th>
              <th>Issue type</th>
              <th>Quantity</th>
              <th>Supplier</th>
              <th>Reason & recorded</th>
            </tr>
          </thead>
          <tbody>
            ${
              list
                .map(
                  (ret) => /* HTML */ `
                    <tr>
                      <td>
                        <div class="product-cell">
                          <div>
                            <strong>
                              ${escapeHTML(ret.id)} ·
                              ${escapeHTML(ret.poNumber || ret.requestId || '')}
                            </strong>
                            <small>${escapeHTML(ret.productName)}</small>
                          </div>
                        </div>
                      </td>
                      <td>${escapeHTML(ret.branch)}</td>
                      <td>${badge(ret.issueType)}</td>
                      <td>${ret.quantity} units</td>
                      <td>${escapeHTML(ret.supplier)}</td>
                      <td>
                        ${escapeHTML(ret.reason)}
                        <small style="display:block;margin-top:4px">${timeLabel(ret.time)}</small>
                      </td>
                    </tr>
                  `,
                )
                .join('') ||
              '<tr><td colspan="6" class="empty">No return shipments recorded for this branch view.</td></tr>'
            }
          </tbody>
        </table>
      </div>
    </section>
  `;
}
function requestTable() {
  let rs = requests();
  if (current === 'purchasing')
    rs = rs.filter((r) =>
      ['Approved', 'Ordered', 'Partially received', 'Completed', 'Returned'].includes(r.status),
    );
  if (current === 'receiving')
    rs = rs.filter((r) =>
      ['Ordered', 'Partially received', 'Completed', 'Returned'].includes(r.status),
    );
  const action = (r) => {
    if (!canWrite()) return '—';
    if (state.user.role !== 'admin' && ['Pending approval', 'Approved'].includes(r.status))
      return 'Administrator action';
    if (r.status === 'Pending approval')
      return /* HTML */ `
        <div class="row-actions">
          <button class="row-action" data-approve="${r.id}">Approve</button>
          <button class="row-action" data-reject="${r.id}">Reject</button>
        </div>
      `;
    if (r.status === 'Approved')
      return /* HTML */ `
        <button class="row-action" data-order="${r.id}">Create PO ↗</button>
      `;
    if (['Ordered', 'Partially received'].includes(r.status))
      return /* HTML */ `
        <div class="row-actions">
          <button class="row-action" data-receive="${r.id}">Receive goods ↗</button>
          <button class="row-action" data-return="${r.id}">Return shipment ↗</button>
        </div>
      `;
    if (r.status === 'Completed' && current === 'receiving' && r.quantity - (r.returned || 0) > 0)
      return /* HTML */ `
        <button class="row-action" data-return="${r.id}">Return shipment ↗</button>
      `;
    return '—';
  };
  return /* HTML */ `
    ${statCards()}
    <section class="panel table-panel">
      <div class="panel-heading">
        <div>
          <h2>${pages[current][0]} records</h2>
          <p>
            ${
              current === 'receiving'
                ? 'Record accepted units or file a return shipment if a delivery has defects or is missing units from the quoted order.'
                : 'Follow each request from approval to delivery.'
            }
          </p>
        </div>
        <span class="subtle-tag">${rs.length} records</span>
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Reference / product</th>
              <th>Branch</th>
              <th>Quantity</th>
              <th>Supplier</th>
              <th>Status</th>
              <th>Next step</th>
            </tr>
          </thead>
          <tbody>
            ${
              rs
                .map((r) => {
                  const p = productById(r.productId);
                  return /* HTML */ `
                    <tr>
                      <td>
                        <div class="product-cell">
                          <div>
                            <strong>
                              ${escapeHTML(current === 'replenishment' ? r.id : r.poNumber || r.id)}
                            </strong>
                            <small>${escapeHTML(p.name)}</small>
                          </div>
                        </div>
                      </td>
                      <td>${escapeHTML(p.branch)}</td>
                      <td>
                        ${r.quantity} units
                        <small style="display:block;margin-top:5px">
                          ${r.received} received${r.returned ? ` · ${r.returned} returned` : ''}
                        </small>
                      </td>
                      <td>${escapeHTML(r.supplier)}</td>
                      <td>${badge(r.status)}</td>
                      <td>${action(r)}</td>
                    </tr>
                  `;
                })
                .join('') ||
              '<tr><td colspan="6" class="empty">No records yet. Create a replenishment request to get started.</td></tr>'
            }
          </tbody>
        </table>
      </div>
    </section>
    ${current === 'receiving' ? returnShipmentsTable() : ''}
  `;
}
function branchesView() {
  return /* HTML */ `
    <div class="branch-cards">
      ${state.branches
        .map((branchRecord) => {
          const name = branchRecord.name;
          const ps = state.products.filter((p) => p.branch === name);
          return /* HTML */ `
            <article class="panel branch-card">
              <span class="stat-icon">${icon('branches')}</span>
              <h2>${escapeHTML(name)}</h2>
              <p>${escapeHTML(branchRecord.location)}</p>
              <div class="branch-metric">
                <span>Tracked products</span>
                <strong>${ps.length}</strong>
              </div>
              <div class="branch-metric">
                <span>Need replenishment</span>
                <strong>${ps.filter(low).length}</strong>
              </div>
              <div class="branch-metric">
                <span>Inventory value</span>
                <strong>${money(ps.reduce((s, p) => s + p.stock * p.price, 0))}</strong>
              </div>
              <button class="button" data-branch="${escapeHTML(name)}">
                View branch inventory ↗
              </button>
            </article>
          `;
        })
        .join('')}
    </div>
  `;
}
function reportsView() {
  const ps = products();
  return /* HTML */ `
    ${statCards()}
    <section class="panel">
      <div class="panel-heading">
        <div>
          <h2>Inventory summary</h2>
          <p>Export the current branch selection for your records.</p>
        </div>
        <button class="button" id="export">↓ Export CSV</button>
      </div>
      <div class="report-summary">
        <h3>${branch === 'all' ? 'All branches' : escapeHTML(branch)}</h3>
        <p>
          ${ps.filter(low).length} of ${ps.length} products are at or below their reorder level.
        </p>
        <p>
          ${requests().filter((r) => r.status === 'Completed').length} replenishment requests have
          been completed.
        </p>
        <p>
          Inventory value uses recorded unit costs. This is a current snapshot, not a historical
          sales report.
        </p>
      </div>
    </section>
    ${activityCards()}
  `;
}
function auditView() {
  const rows = state.activity.filter((a) => branch === 'all' || a.branch === branch);
  return /* HTML */ `
    <section class="panel table-panel">
      <div class="panel-heading">
        <div>
          <h2>Workspace activity</h2>
          <p>Database history of requests, approvals, orders, and receiving.</p>
        </div>
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Activity</th>
              <th>Branch</th>
              <th>Recorded</th>
            </tr>
          </thead>
          <tbody>
            ${
              rows
                .map(
                  (a) => /* HTML */ `
                    <tr>
                      <td>${escapeHTML(a.text)}</td>
                      <td>${escapeHTML(a.branch)}</td>
                      <td>${timeLabel(a.time)}</td>
                    </tr>
                  `,
                )
                .join('') ||
              '<tr><td colspan="3" class="empty">No activity for this branch.</td></tr>'
            }
          </tbody>
        </table>
      </div>
    </section>
  `;
}
const roleLabel = (role) =>
  ({ admin: 'Administrator', staff: 'Branch staff', visitors: 'Visitor (read-only)' })[role] ||
  role;
function usersView() {
  return /* HTML */ `
    <section class="panel table-panel">
      <div class="panel-heading">
        <div>
          <h2>Team access</h2>
          <p>Staff and visitors need a branch assignment to view inventory.</p>
        </div>
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Account</th>
              <th>Role</th>
              <th>Branch access</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${(state.users || [])
              .map((account) => {
                const assignedBranch = state.branches.find((b) => b.id === account.branchId);
                const pending = account.role !== 'admin' && !assignedBranch;
                return /* HTML */ `
                  <tr>
                    <td>
                      <div class="product-cell">
                        <div>
                          <strong>${escapeHTML(account.name)}</strong>
                          <small>${escapeHTML(account.email)}</small>
                        </div>
                      </div>
                    </td>
                    <td>${roleLabel(account.role)}</td>
                    <td>
                      ${account.role === 'admin' ? 'All branches' : escapeHTML(assignedBranch?.name || 'Not assigned')}
                    </td>
                    <td>${badge(pending ? 'Pending branch assignment' : 'Active')}</td>
                    <td>
                      ${
                        account.id === state.user.id
                          ? 'Your account'
                          : /* HTML */ `
                              <button class="row-action" data-access="${account.id}">
                                Edit access
                              </button>
                            `
                      }
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}
function accessNotice() {
  if (state.user?.role !== 'admin' && !state.branches.length) {
    return '<p class="read-only-note" role="status"><strong>Branch assignment pending.</strong> Your account is signed in, but no branch has been assigned. Ask an administrator to open Users and assign your branch, then click Refresh data.</p>';
  }
  if (state.user?.role === 'visitors') {
    return '<p class="read-only-note">Visitor access: you can view inventory and requests for your assigned branch. Editing requires a staff or administrator account.</p>';
  }
  return '';
}
function editUserAccess(id) {
  if (state.user?.role !== 'admin') return;
  const account = (state.users || []).find((account) => account.id === Number(id));
  if (!account || account.id === state.user.id) return;
  showModal(
    'Edit account access',
    '<p class="form-note">' +
      escapeHTML(account.name) +
      '<br>' +
      escapeHTML(account.email) +
      '</p>' +
      field(
        'Role',
        '<select name="role" id="access-role">' +
          ['visitors', 'staff', 'admin']
            .map(
              (role) =>
                '<option value="' +
                role +
                '" ' +
                (account.role === role ? 'selected' : '') +
                '>' +
                roleLabel(role) +
                '</option>',
            )
            .join('') +
          '</select>',
      ) +
      field(
        'Branch',
        '<select name="branchId" id="access-branch"><option value="">' +
          (account.role === 'admin' ? 'All branches' : 'No branch — pending access') +
          '</option>' +
          state.branches
            .map(
              (b) =>
                '<option value="' +
                b.id +
                '" ' +
                (account.branchId === b.id ? 'selected' : '') +
                '>' +
                escapeHTML(b.name) +
                '</option>',
            )
            .join('') +
          '</select>',
      ) +
      '<p class="form-note">Staff can update their assigned branch. Visitors can only view it. Administrators access all branches. Changes take effect on the user’s next refresh.</p>',
    'Save access',
    (data) =>
      persist('/api/users/' + account.id + '/access', {
        role: data.get('role'),
        branchId:
          data.get('role') === 'admin' || !data.get('branchId')
            ? null
            : Number(data.get('branchId')),
      }),
  );
}
pages.connections = [
  'Connections',
  'Connect the DALITrack modules.',
  'Manage branch-scoped credentials and received stock events.',
];
function connectionsView() {
  const data = state.connections || { clients: [], events: [] };
  return /* HTML */ `
    <p class="inventory-hint">
      Other laptops use this laptop’s LAN address. A credential authorizes an API caller; the other
      application must still use that API. Tokens stay on the calling server.
    </p>
    <section class="panel table-panel">
      <div class="panel-heading">
        <div>
          <h2>Module credentials</h2>
          <p>
            Resolve can read catalog/branches; Check can read inventory and submit approved
            removals.
          </p>
        </div>
        <button class="button primary" id="create-connection">＋ Add connection</button>
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Module / label</th>
              <th>Branches</th>
              <th>Permissions</th>
              <th>Last API use</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${
              data.clients
                .map(
                  (client) => /* HTML */ `
                    <tr>
                      <td>
                        <strong>${escapeHTML(client.source)}</strong>
                        <small style="display:block">${escapeHTML(client.name)}</small>
                      </td>
                      <td>
                        ${escapeHTML(client.branchIds.map((id) => state.branches.find((b) => b.id === id)?.name || id).join(', '))}
                      </td>
                      <td>${escapeHTML(client.scopes.join(', '))}</td>
                      <td>
                        ${client.active ? (client.lastUsedAt ? timeLabel(client.lastUsedAt) : 'Not used yet') : 'Revoked'}
                      </td>
                      <td>
                        ${
                          client.active
                            ? /* HTML */ `
                                <button class="row-action" data-revoke-client="${client.id}">
                                  Revoke token
                                </button>
                              `
                            : 'Inactive'
                        }
                      </td>
                    </tr>
                  `,
                )
                .join('') ||
              '<tr><td colspan="5" class="empty">No module credentials yet.</td></tr>'
            }
          </tbody>
        </table>
      </div>
    </section>
    <section class="panel table-panel activity-panel">
      <div class="panel-heading">
        <div>
          <h2>Received integration events</h2>
          <p>Saved outcomes; duplicate retries do not create extra rows.</p>
        </div>
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Source / event</th>
              <th>Outcome</th>
              <th>Stock change</th>
              <th>Reference</th>
              <th>Recorded</th>
            </tr>
          </thead>
          <tbody>
            ${
              data.events
                .map(
                  (event) => /* HTML */ `
                    <tr>
                      <td>
                        ${escapeHTML(event.source)}
                        <small style="display:block">${escapeHTML(event.eventId)}</small>
                      </td>
                      <td>${escapeHTML(event.state)}</td>
                      <td>
                        ${event.state === 'applied' ? escapeHTML(`${event.result.branchCode} · ${event.result.sku}: ${event.result.beforeStock} → ${event.result.afterStock}`) : escapeHTML(event.result?.error?.message || 'Pending')}
                      </td>
                      <td>${escapeHTML(event.result?.movementRef || '—')}</td>
                      <td>${timeLabel(event.createdAt)}</td>
                    </tr>
                  `,
                )
                .join('') ||
              '<tr><td colspan="5" class="empty">No stock events received. Refresh after testing a connection.</td></tr>'
            }
          </tbody>
        </table>
      </div>
    </section>
  `;
}
function createConnection() {
  const allBranchIds = state.branches.map((b) => b.id).join(',');
  showModal(
    'Add module connection',
    field(
      'Module',
      '<select name="source"><option>DALICheck</option><option>DALIAudit</option><option>DALIResolve</option><option>DALIInsight</option></select>',
    ) +
      field(
        'Connection label',
        '<input name="name" maxlength="80" placeholder="e.g. DALICheck EC2 (52.63.107.32)" required>',
      ) +
      field(
        'Allowed branch',
        '<select name="branchId">' +
          '<option value="' +
          escapeHTML(allBranchIds) +
          '">All branches (' +
          state.branches.map((b) => escapeHTML(b.code || b.name)).join(', ') +
          ')</option>' +
          state.branches
            .map(
              (b) =>
                '<option value="' +
                b.id +
                '">' +
                escapeHTML(b.name) +
                ' · ' +
                escapeHTML(b.code || '') +
                '</option>',
            )
            .join('') +
          '</select>',
      ) +
      field(
        'Shared API key (optional — leave blank to auto-generate)',
        '<input name="customKey" minlength="16" maxlength="256" placeholder="Paste an existing shared key or leave blank">',
      ) +
      '<p class="form-note">DALICheck can read inventory and submit stock removals; DALIAudit can read catalog, branches, inventory, and stock movements. Save the token in that module’s EC2 .env.</p>',
    'Create credential',
    async (data) => {
      const branchIds = String(data.get('branchId') || '')
        .split(',')
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n > 0);
      const customKey = String(data.get('customKey') || '').trim();
      const result = await api('/api/integration-clients', {
        source: data.get('source'),
        name: data.get('name'),
        branchIds,
        ...(customKey ? { customKey } : {}),
      });
      await loadWorkspace();
      showModal(
        'Copy the server token',
        '<p class="form-note">Shown once. Put this in the other EC2 server’s .env as <code>STOCK_API_TOKEN</code> or <code>INTEGRATION_API_KEY</code> with <code>STOCK_API_BASE_URL=' +
          escapeHTML(location.origin) +
          '</code>.</p>' +
          field(
            'API key / Bearer token',
            '<textarea rows="4" readonly>' + escapeHTML(result.token) + '</textarea>',
          ),
        '',
        null,
      );
      return false;
    },
  );
}
function revokeConnection(id) {
  showModal(
    'Revoke connection?',
    '<p class="form-note">This credential will stop working. Existing stock history is preserved.</p>',
    'Revoke token',
    () => persist('/api/integration-clients/' + encodeURIComponent(id) + '/revoke', {}),
  );
}
function render() {
  if (adminOnlyPages.includes(current) && state.user?.role !== 'admin') current = 'overview';
  $('#new-request').hidden = !canWrite() || adminOnlyPages.includes(current);
  navigation();
  const [label, title, description] = pages[current];
  $('#breadcrumb').textContent = label;
  $('#page-title').textContent = title;
  $('#page-description').textContent = description;
  $('#content').innerHTML =
    accessNotice() +
    (current === 'overview'
      ? overview()
      : current === 'inventory'
        ? /* HTML */ `
            <p class="inventory-hint">
              Update branch quantities after sales, damage, or a physical count using
              <strong>Adjust stock</strong>
              . Delivery quantities are added through Receiving.
            </p>
            ${toolbar()}${inventoryTable(filteredProducts(), 'Branch inventory', 'Everyday essentials, with stock levels you can act on.')}
          `
        : ['replenishment', 'purchasing', 'receiving'].includes(current)
          ? requestTable()
          : current === 'branches'
            ? branchesView()
            : current === 'reports'
              ? reportsView()
              : current === 'users'
                ? usersView()
                : current === 'connections'
                  ? connectionsView()
                  : auditView());
}
let modalAction = null;
function showModal(title, body, submit, action) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML =
    body + '<p id="modal-error" class="modal-error" role="alert" hidden></p>';
  $('#submit-modal').textContent = submit;
  $('#submit-modal').hidden = !action;
  $('#cancel-modal').textContent = action ? 'Cancel' : 'Close';
  modalAction = action;
  $('#modal').showModal();
}
const field = (label, control) => /* HTML */ `
  <label class="form-field">${label}${control}</label>
`;
function restockItemSummaryHTML(p) {
  if (!p) {
    return '<div class="restock-summary empty-summary">No matching items found. Try adjusting your search or branch filter.</div>';
  }
  const suggested = Math.max(p.reorder * 2 - p.stock, p.reorder, 10);
  return /* HTML */ `
    <div class="restock-summary">
      <div class="restock-summary-head">
        <span class="product-icon">${escapeHTML(p.emoji || '📦')}</span>
        <div>
          <strong>${escapeHTML(p.name)}</strong>
          <small>
            ${escapeHTML(p.sku)} · ${escapeHTML(p.size || 'Each')} ·
            ${escapeHTML(p.category || 'General')}
          </small>
        </div>
        ${badge(status(p))}
      </div>
      <div class="restock-summary-metrics">
        <div>
          <span>Branch</span>
          <strong>${escapeHTML(p.branch)}</strong>
        </div>
        <div>
          <span>Current stock</span>
          <strong>${p.stock} units</strong>
        </div>
        <div>
          <span>Reorder level</span>
          <strong>${p.reorder} units</strong>
        </div>
        <div>
          <span>Suggested restock</span>
          <strong>${suggested} units</strong>
        </div>
      </div>
    </div>
  `;
}
function restockProductLabel(p) {
  if (!p) return 'Search by product name, SKU, category, or branch…';
  return `${p.name} (${p.sku}) · ${p.branch} — ${p.stock} on hand / reorder ${p.reorder}`;
}
function restockProductOptionsHTML(list, selectedId) {
  if (!list.length) {
    return '<div class="search-drop-empty">No matching items found</div>';
  }
  return list
    .map(
      (p) => /* HTML */ `
        <button
          type="button"
          class="search-drop-item ${p.id === Number(selectedId) ? 'selected' : ''}"
          data-restock-item="${p.id}"
          role="option"
          aria-selected="${p.id === Number(selectedId)}"
        >
          <span class="product-icon">${escapeHTML(p.emoji || '📦')}</span>
          <span class="search-drop-item-main">
            <strong>${escapeHTML(p.name)} (${escapeHTML(p.sku)})</strong>
            <small>${escapeHTML(p.branch)} — ${p.stock} on hand / reorder ${p.reorder}</small>
          </span>
          ${badge(status(p))}
        </button>
      `,
    )
    .join('');
}
function filterRestockProducts(branchVal, statusVal, searchVal) {
  const q = String(searchVal || '')
    .trim()
    .toLowerCase();
  return state.products.filter(
    (p) =>
      (branchVal === 'all' || p.branch === branchVal) &&
      (statusVal === 'all' ||
        (statusVal === 'low' && low(p)) ||
        (statusVal === 'out' && p.stock === 0)) &&
      (!q ||
        `${p.name} ${p.sku} ${p.category || ''} ${p.branch} ${p.size || ''}`
          .toLowerCase()
          .includes(q)),
  );
}
function syncRestockModal(changedTargetId) {
  const branchEl = $('#restock-branch');
  const statusEl = $('#restock-status');
  const searchEl = $('#restock-search');
  const productEl = $('#restock-product');
  const listEl = $('#restock-drop-list');
  const summaryEl = $('#restock-item-summary');
  const countEl = $('#restock-match-count');
  if (!productEl || !summaryEl) return;
  const previousId = Number(productEl.value);
  const matches = filterRestockProducts(
    branchEl ? branchEl.value : 'all',
    statusEl ? statusEl.value : 'all',
    searchEl ? searchEl.value : '',
  );
  const activeProduct = matches.find((p) => p.id === previousId) || matches[0] || null;
  if (listEl) listEl.innerHTML = restockProductOptionsHTML(matches, activeProduct?.id);
  if (activeProduct) {
    productEl.value = String(activeProduct.id);
    if (searchEl) searchEl.placeholder = restockProductLabel(activeProduct);
  } else {
    productEl.value = '';
    if (searchEl) searchEl.placeholder = 'No matching items found';
  }
  if (countEl) countEl.textContent = `${matches.length} of ${state.products.length} items shown`;
  summaryEl.innerHTML = restockItemSummaryHTML(activeProduct);
  if (changedTargetId === 'restock-search' && listEl) listEl.hidden = false;
}
function selectRestockItem(productId) {
  const p = productById(productId);
  if (!p) return;
  const productEl = $('#restock-product');
  const searchEl = $('#restock-search');
  const listEl = $('#restock-drop-list');
  const summaryEl = $('#restock-item-summary');
  const branchEl = $('#restock-branch');
  const statusEl = $('#restock-status');
  const countEl = $('#restock-match-count');
  if (productEl) productEl.value = String(p.id);
  if (searchEl) {
    searchEl.value = '';
    searchEl.placeholder = restockProductLabel(p);
  }
  const matches = filterRestockProducts(
    branchEl ? branchEl.value : 'all',
    statusEl ? statusEl.value : 'all',
    '',
  );
  if (listEl) {
    listEl.innerHTML = restockProductOptionsHTML(matches, p.id);
    listEl.hidden = true;
  }
  if (countEl) countEl.textContent = `${matches.length} of ${state.products.length} items shown`;
  if (summaryEl) summaryEl.innerHTML = restockItemSummaryHTML(p);
}
function requestModal(id) {
  if (!canWrite()) return toast('Your account has read-only access.');
  if (!state.products.length) return toast('Add a product to this branch first.');
  if (!state.suppliers.length) return toast('Add suppliers to the database first.');
  const preselected = id ? productById(id) : null;
  const initialBranch = preselected ? preselected.branch : branch;
  let initialList = filterRestockProducts(initialBranch, 'all', '');
  if (!initialList.length) initialList = state.products;
  const activeProduct = preselected || initialList[0];
  showModal(
    'Restock branch items',
    '<p class="form-note">Search and filter by branch or stock level to find the item being restocked. Requests go to administrator approval before purchasing.</p>' +
      '<div class="restock-filter-grid">' +
      field(
        'Branch option',
        '<select id="restock-branch" name="branch">' +
          '<option value="all"' +
          (initialBranch === 'all' ? ' selected' : '') +
          '>All accessible branches</option>' +
          state.branches
            .map(
              (b) =>
                '<option value="' +
                escapeHTML(b.name) +
                '"' +
                (initialBranch === b.name ? ' selected' : '') +
                '>' +
                escapeHTML(b.name) +
                '</option>',
            )
            .join('') +
          '</select>',
      ) +
      field(
        'Stock filter',
        '<select id="restock-status" name="stockStatus">' +
          '<option value="all">All stock levels</option>' +
          '<option value="low">Needs restocking (low / out)</option>' +
          '<option value="out">Out of stock only</option>' +
          '</select>',
      ) +
      '</div>' +
      '<div class="form-field">' +
      '<span class="restock-field-head"><span>Item being restocked</span><small id="restock-match-count">' +
      initialList.length +
      ' of ' +
      state.products.length +
      ' items shown</small></span>' +
      '<div class="search-drop" id="restock-search-drop">' +
      '<input type="hidden" id="restock-product" name="productId" value="' +
      activeProduct.id +
      '">' +
      '<div class="search-drop-control">' +
      icon('search') +
      '<input id="restock-search" name="search" type="search" placeholder="' +
      escapeHTML(restockProductLabel(activeProduct)) +
      '" autocomplete="off" aria-label="Search item being restocked">' +
      '<button type="button" class="search-drop-toggle" id="restock-drop-toggle" aria-label="Toggle item list">▾</button>' +
      '</div>' +
      '<div id="restock-drop-list" class="search-drop-list" role="listbox" hidden>' +
      restockProductOptionsHTML(initialList, activeProduct.id) +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div id="restock-item-summary">' +
      restockItemSummaryHTML(activeProduct) +
      '</div>' +
      '<div class="restock-filter-grid">' +
      field(
        'Quantity requested',
        '<input id="restock-quantity" name="quantity" type="number" min="1" max="100000" step="1" value="30" required>',
      ) +
      field(
        'Supplier',
        '<select id="restock-supplier" name="supplier">' +
          state.suppliers.map((s) => '<option>' + escapeHTML(s.name) + '</option>').join('') +
          '</select>',
      ) +
      '</div>',
    'Submit request',
    (data) =>
      persist('/api/requests', {
        productId: Number(data.get('productId')),
        quantity: Number(data.get('quantity')),
        supplier: data.get('supplier'),
      }),
  );
}
function receiveModal(id) {
  const r = state.requests.find((r) => r.id === id),
    p = productById(r.productId),
    returned = r.returned || 0,
    remaining = r.quantity - r.received - returned;
  const receiptKey = uuid();
  showModal(
    'Receive delivery',
    '<p class="form-note">' +
      escapeHTML(p.name) +
      ' · ' +
      escapeHTML(p.branch) +
      '<br>' +
      r.received +
      ' of ' +
      r.quantity +
      ' units received' +
      (returned ? ' (' + returned + ' returned)' : '') +
      '. Only accepted units increase inventory. Use Return shipment if any items have defects or are missing from the quoted order.</p>' +
      field(
        'Accepted units in this delivery',
        '<input name="received" type="number" min="1" max="' +
          remaining +
          '" step="1" value="' +
          remaining +
          '" required>',
      ),
    'Record receipt',
    (data) =>
      persist('/api/requests/' + encodeURIComponent(id) + '/receive', {
        quantity: Number(data.get('received')),
        receiptKey,
      }),
  );
}
function returnModal(id) {
  if (!canWrite()) return toast('Your account has read-only access.');
  const eligible = requests().filter(
    (req) =>
      ['Ordered', 'Partially received', 'Completed'].includes(req.status) &&
      req.quantity - (req.returned || 0) > 0,
  );
  const r = id ? state.requests.find((req) => req.id === id) : eligible[0];
  if (!r) return toast('No eligible deliveries available for a return shipment.');
  const p = productById(r.productId),
    returned = r.returned || 0,
    maxReturnable = r.quantity - returned,
    unreceived = Math.max(0, r.quantity - r.received - returned),
    defaultQty = unreceived > 0 ? unreceived : Math.min(1, maxReturnable),
    returnKey = uuid();
  showModal(
    'Record return shipment',
    '<p class="form-note">' +
      'Use a return shipment when a delivery has defective/damaged units or is missing items and not reaching the quoted order (' +
      r.quantity +
      ' units quoted · ' +
      r.received +
      ' received' +
      (returned ? ' · ' + returned + ' returned' : '') +
      ').</p>' +
      field(
        'Delivery / purchase order',
        '<select name="requestId" id="return-request-id">' +
          (id ? [r] : eligible)
            .map((req) => {
              const prod = productById(req.productId);
              const rem = req.quantity - (req.returned || 0);
              return (
                '<option value="' +
                escapeHTML(req.id) +
                '"' +
                (req.id === r.id ? ' selected' : '') +
                '>' +
                escapeHTML(req.poNumber || req.id) +
                ' · ' +
                escapeHTML(prod.name) +
                ' (' +
                escapeHTML(prod.branch) +
                ') — up to ' +
                rem +
                ' units</option>'
              );
            })
            .join('') +
          '</select>',
      ) +
      field(
        'Issue type',
        '<select name="issueType">' +
          '<option value="Defective / damaged">Defective / damaged delivery</option>' +
          '<option value="Missing / below quoted order">Missing / not reaching quoted order</option>' +
          '<option value="Wrong item delivered">Wrong item delivered</option>' +
          '</select>',
      ) +
      field(
        'Affected quantity (units)',
        '<input name="quantity" id="return-quantity" type="number" min="1" max="' +
          maxReturnable +
          '" step="1" value="' +
          defaultQty +
          '" required>',
      ) +
      field(
        'Return / discrepancy reason',
        '<textarea name="reason" rows="3" maxlength="200" placeholder="Describe the defects found or the missing units compared to the quoted order" required></textarea>',
      ),
    'Record return shipment',
    (data) =>
      persist('/api/requests/' + encodeURIComponent(data.get('requestId') || r.id) + '/return', {
        quantity: Number(data.get('quantity')),
        issueType: data.get('issueType') || 'Defective / damaged',
        reason: data.get('reason'),
        returnKey,
      }),
  );
}
function adjustStockModal(id) {
  const p = productById(id);
  if (!p || !canWrite()) return;
  const expectedStock = p.stock,
    adjustmentKey = uuid();
  showModal(
    'Adjust branch stock',
    '<p class="form-note">' +
      escapeHTML(p.name) +
      ' · ' +
      escapeHTML(p.sku) +
      '<br><strong>' +
      escapeHTML(p.branch) +
      '</strong></p>' +
      '<p class="stock-count-summary">Current stock: <strong>' +
      p.stock +
      ' units</strong></p>' +
      field(
        'New quantity on hand',
        '<input name="stock" type="number" min="0" max="2147483647" step="1" value="' +
          p.stock +
          '" required>',
      ) +
      field(
        'Reason for adjustment',
        '<textarea name="reason" rows="3" maxlength="200" placeholder="e.g. Daily count after sales, damaged items, or count correction" required></textarea>',
      ) +
      field(
        'Authorization password',
        '<input name="password" type="password" maxlength="128" autocomplete="current-password" placeholder="Enter your password to authorize adjustment" required>',
      ) +
      '<p class="form-note">Password authorization is required before adjusting stock. Enter the actual remaining count for this branch. Use Receiving for purchase-order deliveries.</p>',
    'Authorize & adjust stock',
    (data) =>
      persist('/api/inventory/' + p.id + '/adjust', {
        stock: Number(data.get('stock')),
        expectedStock,
        reason: data.get('reason'),
        password: data.get('password'),
        adjustmentKey,
      }),
  );
}
function addProduct() {
  showModal(
    'Add branch inventory',
    field('Product name', '<input name="name" maxlength="80" required>') +
      field(
        'SKU',
        '<input name="sku" pattern="[A-Za-z0-9-]+" maxlength="30" placeholder="DLI-013" required>',
      ) +
      field(
        'Branch',
        '<select name="branch">' +
          state.branches
            .map(
              (b) =>
                '<option ' +
                (branch === b.name ? 'selected' : '') +
                '>' +
                escapeHTML(b.name) +
                '</option>',
            )
            .join('') +
          '</select>',
      ) +
      field(
        'Opening quantity',
        '<input name="stock" type="number" min="0" max="100000" value="0" step="1" required>',
      ) +
      field(
        'Reorder level',
        '<input name="reorder" type="number" min="1" max="100000" value="20" step="1" required>',
      ) +
      field(
        'Unit cost (PHP)',
        '<input name="price" type="number" min="0" max="1000000" step="0.01" value="0" required>',
      ),
    'Add product',
    (data) =>
      persist('/api/inventory', {
        name: data.get('name'),
        sku: data.get('sku'),
        branch: data.get('branch'),
        stock: Number(data.get('stock')),
        reorder: Number(data.get('reorder')),
        price: Number(data.get('price')),
      }),
  );
}
async function transition(id, from, to) {
  if (busy) return;
  busy = true;
  try {
    await persist(
      '/api/requests/' +
        encodeURIComponent(id) +
        '/' +
        { Approved: 'approve', Rejected: 'reject', Ordered: 'order' }[to],
      {},
    );
  } catch (error) {
    databaseError(error);
    await refreshWorkspace();
  } finally {
    busy = false;
  }
}
function exportCSV() {
  const rows = [
    [
      'SKU',
      'Product',
      'Branch',
      'On hand',
      'Reorder level',
      'Unit cost PHP',
      'Stock value PHP',
      'Status',
    ],
    ...products().map((p) => [
      p.sku,
      p.name,
      p.branch,
      p.stock,
      p.reorder,
      p.price,
      p.stock * p.price,
      status(p),
    ]),
  ];
  const cell = (value) =>
    `"${String(value)
      .replace(/^[=+@-]/, "'$&")
      .replace(/"/g, '""')}"`;
  const blob = new Blob(['\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = `DALIStock-inventory-${branch}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Inventory report exported.');
}
document.addEventListener('click', (event) => {
  const dropList = $('#restock-drop-list');
  if (dropList && !dropList.hidden && !event.target.closest('#restock-search-drop')) {
    dropList.hidden = true;
  }
  if (event.target.id === 'restock-search') {
    if (dropList) dropList.hidden = false;
    return;
  }
  const target = event.target.closest('button,[data-branch],[data-restock-item]');
  if (!target) return;
  const d = target.dataset;
  if (d.restockItem) selectRestockItem(d.restockItem);
  else if (target.id === 'restock-drop-toggle') {
    if (dropList) dropList.hidden = !dropList.hidden;
  } else if (d.request) requestModal(d.request);
  else if (d.revokeClient) revokeConnection(d.revokeClient);
  else if (d.access) editUserAccess(d.access);
  else if (d.adjust) adjustStockModal(d.adjust);
  else if (d.approve) transition(d.approve, 'Pending approval', 'Approved');
  else if (d.reject) transition(d.reject, 'Pending approval', 'Rejected');
  else if (d.order) transition(d.order, 'Approved', 'Ordered');
  else if (d.receive) receiveModal(d.receive);
  else if (d.return) returnModal(d.return);
  else if (d.branch) {
    branch = d.branch;
    $('#branch').value = branch;
    stockFilter = 'all';
    location.hash = 'inventory';
    render();
  } else if (['retry-load', 'refresh-data'].includes(target.id)) refreshWorkspace();
  else if (target.id === 'new-request') requestModal();
  else if (target.id === 'new-return') returnModal();
  else if (target.id === 'review-alerts' || target.id === 'notifications') {
    stockFilter = 'low';
    location.hash = 'inventory';
    render();
  } else if (target.id === 'create-connection') createConnection();
  else if (target.id === 'add-product') addProduct();
  else if (target.id === 'export') exportCSV();
  else if (['close-modal', 'cancel-modal'].includes(target.id)) $('#modal').close();
  else if (target.id === 'menu-toggle') $('#sidebar').classList.toggle('open');
  else if (target.id === 'guide')
    showModal(
      'Your first stock journey',
      /* HTML */ `
        <p class="form-note">
          Changes are saved to the shared database. Administrators approve requests and create
          orders. Branch staff can request and receive stock for their assigned branch.
        </p>
        ${[
          [
            'Review & update inventory',
            'Use the branch selector to find products. Choose Adjust stock and authorize with your password to record the remaining quantity after sales, damage, or a physical count.',
          ],
          [
            'Request & approve',
            'Create a replenishment request, then approve it in Replenishment.',
          ],
          [
            'Create a purchase order',
            'Open Purchase orders and create a PO from an approved request. Orders are saved in the database; suppliers are not contacted automatically.',
          ],
          [
            'Receive & return shipments',
            'Record accepted units in Receiving, or record a return shipment if a delivery has defects or is missing items from the quoted order.',
          ],
        ]
          .map(
            ([title, desc], i) => /* HTML */ `
              <div class="guide-step">
                <b>${i + 1}</b>
                <div>
                  <strong>${title}</strong>
                  <p>${desc}</p>
                </div>
              </div>
            `,
          )
          .join('')}
      `,
      '',
      null,
    );
});
$('#modal-form').addEventListener('focusin', (event) => {
  if (event.target.id === 'restock-search') {
    const dropList = $('#restock-drop-list');
    if (dropList) dropList.hidden = false;
  }
});
$('#modal-form').addEventListener('input', (event) => {
  if (event.target.id === 'restock-search') syncRestockModal('restock-search');
});
$('#modal-form').addEventListener('change', (event) => {
  if (['restock-branch', 'restock-status'].includes(event.target.id)) {
    syncRestockModal(event.target.id);
  }
});
$('#modal-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!modalAction || busy) return;
  busy = true;
  $('#submit-modal').disabled = true;
  $('#modal-error').hidden = true;
  try {
    if ((await modalAction(new FormData(event.target))) !== false) $('#modal').close();
  } catch (error) {
    $('#modal-error').textContent = error.message || 'Unable to save. Try again.';
    $('#modal-error').hidden = false;
    databaseError(error);
  } finally {
    busy = false;
    $('#submit-modal').disabled = false;
  }
});
$('#branch').addEventListener('change', (event) => {
  branch = event.target.value;
  render();
});
$('#content').addEventListener('input', (event) => {
  if (event.target.id === 'search') {
    query = event.target.value;
    const list = filteredProducts();
    $('#product-rows').innerHTML = productRows(list);
    $('.table-panel .subtle-tag').textContent = `${list.length} records`;
    $('.table-foot span').textContent = `${list.length} branch inventory records`;
  }
});
$('#content').addEventListener('change', (event) => {
  if (event.target.id === 'stock-filter') {
    stockFilter = event.target.value;
    render();
  }
});
function route() {
  current = Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
  $('#sidebar').classList.remove('open');
  if (state.user) render();
}
window.addEventListener('hashchange', route);
$('#today').textContent = new Date().toLocaleDateString('en-PH', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'Asia/Shanghai',
});
route();
$('#content').innerHTML = '<section class="panel empty">Loading saved inventory…</section>';
refreshWorkspace();
