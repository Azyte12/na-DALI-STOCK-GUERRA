const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { randomUUID } = require('node:crypto');

async function workspace({ failLoad = false } = {}) {
  const seed = JSON.parse(readFileSync('database/sample-data.json', 'utf8'));
  const data = {
    ...seed,
    branches: ['Calapan', 'Pinamalayan', 'Roxas'].map((name, i) => ({
      id: i + 1,
      name,
      location: 'Oriental Mindoro',
    })),
    suppliers: [{ name: 'Mindoro Wholesale' }, { name: 'Everyday Distributors' }],
    user: { name: 'Test Admin', role: 'admin' },
    csrfToken: 'test-token',
  };
  const nodes = new Map(),
    calls = [];
  const node = (key) => {
    if (!nodes.has(key))
      nodes.set(key, {
        textContent: '',
        innerHTML: '',
        value: '',
        hidden: false,
        disabled: false,
        classList: { add() {}, remove() {}, toggle() {} },
        addEventListener() {},
        showModal() {},
        close() {},
      });
    return nodes.get(key);
  };
  let failSave = false;
  const context = vm.createContext({
    document: { querySelector: node, querySelectorAll: () => [], addEventListener() {} },
    window: { addEventListener() {} },
    location: { hash: '' },
    crypto: { randomUUID },
    Intl,
    Date,
    console,
    AbortSignal,
    structuredClone,
    setTimeout() {
      return 1;
    },
    clearTimeout() {},
    async fetch(path, options) {
      calls.push({ path, options });
      if (path === '/api/workspace')
        return {
          status: failLoad ? 503 : 200,
          ok: !failLoad,
          json: async () => (failLoad ? { error: 'Database unavailable.' } : structuredClone(data)),
        };
      return {
        status: failSave ? 422 : 201,
        ok: !failSave,
        json: async () =>
          failSave ? { error: 'Quantity is invalid.' } : { message: 'Saved to MySQL.' },
      };
    },
  });
  vm.runInContext(readFileSync('public/workspace.js', 'utf8'), context);
  await new Promise((resolve) => setImmediate(resolve));
  return {
    run: (code) => vm.runInContext(code, context),
    nodes,
    calls,
    setFailSave: () => {
      failSave = true;
    },
  };
}

test('workspace loads API records and filters by branch and product', async () => {
  const app = await workspace();
  assert.equal(app.calls[0].path, '/api/workspace');
  app.run("branch='Roxas';query='coffee';stockFilter='low';current='inventory';render()");
  assert.equal(app.run('filteredProducts().length'), 1);
  app.run("branch='Calapan'");
  assert.equal(app.run('filteredProducts().length'), 0);
  app.run('for(const page of Object.keys(pages)){current=page;render()}');
  assert.equal(app.nodes.get('#profile-name').textContent, 'Test Admin');
});

test('unassigned accounts see a pending notice; visitors and staff do not see admin tabs', async () => {
  const app = await workspace();
  app.run("state.user.role='staff';state.branches=[];current='overview';render()");
  assert.match(app.nodes.get('#content').innerHTML, /Branch assignment pending/);
  assert.equal(app.nodes.get('#new-request').hidden, true);
  assert.doesNotMatch(app.nodes.get('#navigation').innerHTML, /href="#users"/);
  assert.doesNotMatch(app.nodes.get('#navigation').innerHTML, /href="#connections"/);
  assert.doesNotMatch(app.nodes.get('#navigation').innerHTML, /href="#reports"/);
  assert.doesNotMatch(app.nodes.get('#navigation').innerHTML, /href="#audit"/);
  assert.doesNotMatch(app.nodes.get('#content').innerHTML, /All activity/);
  app.run("current='reports';render()");
  assert.equal(app.run('current'), 'overview');
  app.run("current='audit';render()");
  assert.equal(app.run('current'), 'overview');
  app.run("state.user.role='visitors';state.branches=[{id:1,name:'Calapan'}];render()");
  assert.match(app.nodes.get('#content').innerHTML, /Visitor access/);
  assert.doesNotMatch(app.nodes.get('#content').innerHTML, /Branch assignment pending/);
  assert.doesNotMatch(app.nodes.get('#navigation').innerHTML, /href="#reports"/);
  assert.doesNotMatch(app.nodes.get('#navigation').innerHTML, /href="#audit"/);
  app.run("current='users';render()");
  assert.equal(app.run('current'), 'overview');
});

test('connections page shows machine outcomes and never fabricates a connected peer', async () => {
  const app = await workspace();
  app.run("state.connections={clients:[],events:[]};current='connections';render()");
  assert.match(app.nodes.get('#content').innerHTML, /No module credentials yet/);
  assert.match(app.nodes.get('#content').innerHTML, /No stock events received/);
  assert.match(app.nodes.get('#navigation').innerHTML, /href="#connections"/);
  assert.equal(app.nodes.get('#new-request').hidden, true);
  app.run("state.user.role='staff';current='connections';render()");
  assert.equal(app.run('current'), 'overview');
});

test('administrator can submit branch access assignments from Users', async () => {
  const app = await workspace();
  app.run(
    "state.user.id=1;state.users=[{id:2,name:'New Staff',email:'staff@example.com',role:'staff',branchId:null}];current='users';render()",
  );
  assert.match(app.nodes.get('#content').innerHTML, /Pending branch assignment/);
  assert.match(app.nodes.get('#navigation').innerHTML, /href="#users"/);
  app.run('editUserAccess(2)');
  await app.run("modalAction(new Map([['role','staff'],['branchId','1']]))");
  const call = app.calls.find((c) => c.path === '/api/users/2/access');
  assert.deepEqual(JSON.parse(call.options.body), { role: 'staff', branchId: 1 });
});

test('request modal provides searchable item, branch and stock options and saves via API', async () => {
  const app = await workspace();
  app.run('requestModal(2)');
  assert.match(app.nodes.get('#modal-body').innerHTML, /restock-search-drop/);
  assert.match(app.nodes.get('#modal-body').innerHTML, /restock-drop-list/);
  assert.match(app.nodes.get('#modal-body').innerHTML, /search-drop-item/);
  assert.match(app.nodes.get('#modal-body').innerHTML, /restock-branch/);
  assert.match(app.nodes.get('#modal-body').innerHTML, /Item being restocked/);
  assert.match(app.nodes.get('#modal-body').innerHTML, /Daily Fresh Milk/);
  assert.equal(app.run("filterRestockProducts('Roxas', 'low', 'coffee').length"), 1);
  await app.run(
    "modalAction(new Map([['productId','2'],['quantity','30'],['supplier','Mindoro Wholesale']]))",
  );
  const call = app.calls.find((c) => c.path === '/api/requests');
  assert.equal(call.options.method, 'POST');
  assert.equal(call.options.headers['X-CSRF-Token'], 'test-token');
  assert.equal(JSON.parse(call.options.body).quantity, 30);
  const before = app.run('JSON.stringify(state)');
  app.setFailSave();
  await assert.rejects(app.run("persist('/api/requests',{quantity:-1})"), /Quantity is invalid/);
  assert.equal(app.run('JSON.stringify(state)'), before);
});

test('database failure displays a retry action instead of substituting sample data', async () => {
  const app = await workspace({ failLoad: true });
  assert.match(app.nodes.get('#content').innerHTML, /Unable to load inventory/);
  assert.match(app.nodes.get('#content').innerHTML, /retry-load/);
  assert.equal(app.run('state.products.length'), 0);
});

test('stock adjustment uses Adjust stock terminology and requires password authorization', async () => {
  const app = await workspace();
  app.run("current='inventory';render()");
  assert.match(app.nodes.get('#content').innerHTML, /Adjust stock/);
  assert.doesNotMatch(app.nodes.get('#content').innerHTML, /Edit stock/);
  const original = app.run('productById(1).stock');
  app.run('adjustStockModal(1)');
  assert.equal(app.nodes.get('#modal-title').textContent, 'Adjust branch stock');
  assert.match(app.nodes.get('#modal-body').innerHTML, /Calapan/);
  assert.match(app.nodes.get('#modal-body').innerHTML, /Current stock/);
  assert.match(app.nodes.get('#modal-body').innerHTML, /Authorization password/);
  await app.run(
    "modalAction(new Map([['stock','3'],['reason','Daily count after sales'],['password','Test-password-12345']]))",
  );
  const call = app.calls.find((c) => c.path === '/api/inventory/1/adjust');
  const body = JSON.parse(call.options.body);
  assert.equal(body.stock, 3);
  assert.equal(body.expectedStock, original);
  assert.equal(body.reason, 'Daily count after sales');
  assert.equal(body.password, 'Test-password-12345');
  assert.match(body.adjustmentKey, /^[0-9a-f-]{36}$/);
  assert.equal(call.options.headers['X-CSRF-Token'], 'test-token');
});

test('return shipment modal submits defective or missing delivery details', async () => {
  const app = await workspace();
  app.run("returnModal('REQ-1002')");
  assert.equal(app.nodes.get('#modal-title').textContent, 'Record return shipment');
  assert.match(app.nodes.get('#modal-body').innerHTML, /Defective \/ damaged/);
  assert.match(app.nodes.get('#modal-body').innerHTML, /Missing \/ below quoted order/);
  await app.run(
    "modalAction(new Map([['requestId','REQ-1002'],['issueType','Missing / below quoted order'],['quantity','10'],['reason','10 units missing from quoted order']]))",
  );
  const call = app.calls.find((c) => c.path === '/api/requests/REQ-1002/return');
  const body = JSON.parse(call.options.body);
  assert.equal(body.quantity, 10);
  assert.equal(body.issueType, 'Missing / below quoted order');
  assert.equal(body.reason, '10 units missing from quoted order');
  assert.match(body.returnKey, /^[0-9a-f-]{36}$/);
});

test('password hashes verify without the native bcrypt dependency', async () => {
  const { hashPassword, verifyPassword } = await import('../services/passwords.js');
  const hash = await hashPassword('A-test-password-123');
  assert.equal(await verifyPassword('A-test-password-123', hash), true);
  assert.equal(await verifyPassword('wrong-password', hash), false);
  assert.notEqual(await hashPassword('A-test-password-123'), hash);
});
