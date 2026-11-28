# DALITrack integration handoff: DALIStock

**Project:** DALITrack: An Integrated Grocery Operations and Customer Service Management System Using the XianFire Framework  
**Module:** DALIStock: Inventory and Stock Replenishment Management System  
**Reviewed:** 13 November 2026  
**Purpose:** Give the other module teams and their AI assistants a factual description of this application and a shared way to document their own implementations.

This document describes the code in this repository. **Current** means implemented here; **proposed** means a design for team agreement, not a working endpoint or connection. Only DALIStock's repository was inspected. The other modules' features below are intended responsibilities supplied by the project team, not verified implementations. No AWS resources were created and no deployment was performed for this document.

## 1. How each team should use this file

**Local integration update:** Stock's version-one API, hashed per-module credentials, stable branch codes, inbound event ledger and **Connections** screen are now implemented. The authoritative runnable contract, setup steps and limitations are in [local-connection.md](docs/integration/local-connection.md). The other laptops' applications have not been modified here; their approved-event/outbox and referral workflows remain to implement.

Received DALIResolve documents: [implementation report](docs/integration/daliresolve-implementation.md) and [its team's review/AI response](docs/integration/daliresolve-review.md). See the [Resolve–Check–Stock coordination review](docs/integration/daliresolve-stock-review.md) for endpoint naming differences, shared-reference decisions, ownership and the proposed end-to-end flow. DALIResolve's reported behavior has not been independently verified in this repository.

Received handoff: [DALICheck's report](docs/integration/dalicheck-implementation.md). See the [DALICheck–DALIStock comparison and proposed contract](docs/integration/dalicheck-review.md) for gaps, ownership decisions and a staged connection plan. That review is based on the supplied report; DALICheck's repository has not been independently verified and the connection is not implemented.

1. Give this file to the AI assistant working on your module.
2. Ask it to inspect its own source code and create its own `implementation.md` using the template in section 12.
3. Exchange the five documents. Resolve differences in IDs, roles, units, data ownership and authentication before coding the connections.
4. Agree on one versioned API contract and implement one connection first.
5. Share updated documents whenever an endpoint, schema or business rule changes.

Do not share `.env`, database dumps containing personal data, session cookies, passwords, password hashes or integration credentials. Share configuration variable names and sanitized examples instead.

### Prompt to give the other teams' AI assistants

> Inspect this module's actual routes, controllers, models, services, frontend and tests. Create `implementation.md` describing what is implemented: features, user roles and branch restrictions, workflows and statuses, database entities and relationships, API endpoints with authentication, request/response examples, validation, errors, duplicate protection, configuration and tests. Distinguish current features from proposed integration work. Use the DALIStock handoff as a structural reference, not as proof that your module has the same features. Identify data this module owns, information it needs from other DALITrack modules and information it can provide. Flag incompatible IDs, missing APIs and unknown business decisions. Do not invent endpoints or expose secrets. Include a proposed connection plan and list the decisions that need agreement with the other teams. Document findings before changing runtime behavior.

## 2. DALITrack module map

| Module      | Intended responsibility                                 | Integration relevance                                                                |
| ----------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| DALIResolve | Customer complaints and resolution tracking             | Refers product complaints to quality inspection and links related transactions       |
| DALIStock   | Inventory, stock movements, replenishment and receiving | Owns the branch stock balance and records each accepted stock change                 |
| DALICheck   | Product quality and expiration monitoring               | Supplies findings that may require authorized stock removal or quarantine            |
| DALIAudit   | Sanitation and compliance inspections                   | Supplies inspection findings and corrective-action references                        |
| DALIInsight | Sales, expense and performance analytics                | Consumes reporting data; the source of sales and expense transactions must be agreed |

**Proposed ownership:** DALIStock owns product catalog and stock balances; a future DALITrack core owns common account identity and branch definitions. Teams must agree whether suppliers are also centrally managed. Currently DALIStock manages all of these locally. Shared IDs or a portal do not by themselves provide single sign-on.

## 3. Current DALIStock technology and entry points

| Area               | Implementation                                                                                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server             | Node.js ES modules, Express, XianFire project structure                                                                                                                                          |
| Templates          | Handlebars rendered as `.xian` files                                                                                                                                                             |
| Browser UI         | `public/workspace.js`, `public/workspace.css`; hash-based page navigation                                                                                                                        |
| Persistence        | MySQL using Sequelize and `mysql2`                                                                                                                                                               |
| Identity           | Local User records, passwords and persistent MySQL-backed sessions                                                                                                                               |
| Passwords          | New hashes use Node's scrypt; existing bcrypt hashes require a working native bcrypt installation                                                                                                |
| Default HTTP port  | `3000`, configurable through `PORT`                                                                                                                                                              |
| API mounting       | `/api` in `index.js`                                                                                                                                                                             |
| Integration status | Dedicated branch-scoped Bearer API, inbound event ledger, hashed credentials and portable server client; actual remote app hooks, outgoing queue/webhooks and complaint referrals remain pending |

The workspace reads saved records from the server and refreshes after its own writes. Other browsers see changes after reloading or clicking **Refresh data**. There is no live push or automatic background synchronization. Old browser localStorage demo data is not read or imported.

### Current pages and functions

| Page                 | Functions                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Login / registration | Sign in, register as a visitor, sign out; account-help page refers users to an administrator                                          |
| Overview             | Stock health, tracked products, unit counts, low-stock alerts, pending requests, inventory value, pipeline counts and recent activity |
| Inventory            | Branch filter, product/SKU search, stock-status filter, add inventory and edit actual branch stock counts                             |
| Replenishment        | Submit a request, approve/reject it, view status and quantities                                                                       |
| Purchase orders      | Create an order from an approved request; view its supplier and progress                                                              |
| Receiving            | Record accepted units for partial or complete deliveries                                                                              |
| Branches             | View accessible branches and their inventory summaries                                                                                |
| Reports              | Current inventory summary and browser-generated CSV export                                                                            |
| Activity log         | Latest 200 accessible audit entries returned by the workspace API                                                                     |
| Users                | Administrator-only list and role/branch assignment form                                                                               |

Inventory value is `sum(stock × Product.price)`, with PHP formatting. It is a current unit-cost estimate, not sales revenue, profit or historical valuation. CSV export is not a CSV import or an external reporting API.

## 4. Current account roles and access

| Action                                         | `admin`      | `staff`         | `visitors`      |
| ---------------------------------------------- | ------------ | --------------- | --------------- |
| View inventory, requests, reports and activity | All branches | Assigned branch | Assigned branch |
| Create product/branch inventory                | Yes          | No              | No              |
| Adjust existing stock counts                   | Yes          | Assigned branch | No              |
| Submit replenishment request                   | Yes          | Assigned branch | No              |
| Approve/reject requests                        | Yes          | No              | No              |
| Create purchase orders                         | Yes          | No              | No              |
| Receive goods                                  | Yes          | Assigned branch | No              |
| List users and assign access                   | Yes          | No              | No              |

New registrations use the exact stored role `visitors` and have no branch. Both staff and visitors see no branch records until assigned. Administrators use **Users → Edit access**. Staff assignments require a branch; visitors can remain unassigned with access pending. Administrators access all branches and cannot change their own access through that form. Account access changes are audited.

Permissions are loaded from MySQL for each request. The application does not grant direct database login privileges to staff or visitors. These are application roles, not MySQL accounts. Separate branch-manager, management and supplier login roles are not implemented.

## 5. Current business workflows

### 5.1 Stock monitoring and manual counts

- A product is low stock when `stock <= reorder`; zero is displayed as out of stock.
- An administrator can add a SKU to a branch with opening stock and a reorder level. A shared SKU has one catalog name and unit cost; an existing SKU must use those existing values.
- Staff or administrators can enter the actual remaining count with a reason, for example after sales, damage or a physical count.
- The adjustment is an **absolute count**, not a quantity to subtract. Sending `stock: 5` sets the balance to five units.
- The server locks inventory, checks `expectedStock`, and saves the balance, signed movement, before/after quantities and audit entry in one transaction.
- Reusing the same adjustment UUID with the same content/user returns success without another movement. Reusing it with different content is a conflict.
- A stale count returns `409`; reopen the form with fresh data. Negative and fractional counts are rejected; zero is allowed.
- Manual adjustments do not change purchase-order received totals. Record order deliveries through Receiving.
- Sales are not deducted automatically; there is no POS connection.

### 5.2 Replenishment and purchasing

| Starting status                  | Action                                                 | Resulting status     | Actor                  |
| -------------------------------- | ------------------------------------------------------ | -------------------- | ---------------------- |
| No request                       | Submit request with one product, supplier and quantity | `Pending approval`   | Admin / assigned staff |
| `Pending approval`               | Approve                                                | `Approved`           | Admin                  |
| `Pending approval`               | Reject                                                 | `Rejected`           | Admin                  |
| `Approved`                       | Create purchase order                                  | `Ordered`            | Admin                  |
| `Ordered` / `Partially received` | Receive less than the remaining quantity               | `Partially received` | Admin / assigned staff |
| `Ordered` / `Partially received` | Receive all remaining units                            | `Completed`          | Admin / assigned staff |

Purchase-order creation records unit cost at order time. Only one order can reference a request. A repeated approval or order action after a status change returns `409`; those actions do not currently offer request-style idempotency keys.

The current UI and services support **one inventory item per request**, even though separate item tables exist. There are no draft, revision, cancellation or rejected-request resubmission actions. Supplier communication is manual; creating an order does not email or contact a supplier.

### 5.3 Delivery receiving

Receiving requires an open order and a positive accepted quantity no greater than the unreceived remainder. The server uses row locks and one transaction for the Delivery, RequestItem received total, request status, branch stock increase, StockMovement and AuditLog. Concurrent receipts cannot over-receive an order.

An identical `receiptKey` retry returns success without increasing stock twice, even after completion. Reusing that key for a different item or quantity returns `409`. Rejected/damaged delivered units are not tracked in a separate rejected-delivery table; only accepted units are recorded.

## 6. Current database entities

All IDs are local MySQL integer primary keys unless stated otherwise. Sequelize supplies `createdAt` and `updatedAt`, except AuditLog has only `createdAt` and Session has neither. Schema is in `models/inventoryModels.js` and `models/userModel.js`.

| Entity               | Important fields / relationships                                                                                                                                                                                                             |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User                 | `id`, `name`, unique `email`, password hash, `role`, nullable `branchId → Branch`                                                                                                                                                            |
| Branch               | `id`, unique nullable `code` (backfilled by migration), unique `name`, `location`                                                                                                                                                            |
| Supplier             | `id`, unique `name`; no contact fields yet                                                                                                                                                                                                   |
| Product              | `id`, unique `sku`, `name`, `size`, `category`, `emoji`, decimal `price`                                                                                                                                                                     |
| BranchInventory      | `id`, `branchId → Branch`, `productId → Product`, `stock`, `reorder`; unique branch/product pair                                                                                                                                             |
| ReplenishmentRequest | `id`, status, `branchId → Branch`, `supplierId → Supplier`, `createdBy → User`, nullable `approvedBy → User`                                                                                                                                 |
| RequestItem          | `id`, `requestId → ReplenishmentRequest`, `inventoryId → BranchInventory`, `quantity`, `received`; unique request/inventory pair                                                                                                             |
| PurchaseOrder        | `id`, unique `requestId → ReplenishmentRequest`, `supplierId → Supplier`, `createdBy → User`                                                                                                                                                 |
| PurchaseOrderItem    | `id`, `purchaseOrderId → PurchaseOrder`, `requestItemId → RequestItem`, `quantity`, decimal `unitCost`                                                                                                                                       |
| Delivery             | `id`, `purchaseOrderId → PurchaseOrder`, `requestItemId → RequestItem`, `receivedBy → User`, `quantity`, unique UUID `receiptKey`                                                                                                            |
| StockMovement        | `id`, `inventoryId`, nullable `deliveryId`, nullable human `userId`, nullable `integrationClientId`, signed `quantity`, type `Opening` / `Delivery` / `Adjustment` / `Integration`, optional reason, before/after counts and adjustment UUID |
| AuditLog             | `id`, `text`, nullable `branchId`, nullable human `userId`, nullable `integrationClientId`, `createdAt`                                                                                                                                      |
| Session              | String primary key `sid`, serialized `data`, `expiresAt`; contains private authentication information                                                                                                                                        |
| IntegrationClient    | UUID `id`, source module, label, token hash, branch IDs, scopes, active state, last use and creating administrator                                                                                                                           |
| IntegrationEvent     | `id`, unique source/event pair, request hash, payload, state, HTTP status, result, client/inventory/movement references                                                                                                                      |

Stock is whole units; packs/cases are not automatically converted. `size` is descriptive text, not a unit conversion rule. There is no batch, expiration, warehouse-transfer, reservation or quarantine model. Supplier names, branch names and catalog IDs currently belong to this application only.

### Critical ID distinction for connecting modules

In `GET /api/workspace`, a `products[]` row's **`id` is BranchInventory.id**, while **`catalogId` is Product.id**. Likewise the existing request POST field **`productId` actually expects BranchInventory.id**. Do not send a catalog ID in that field.

Request references are `REQ-<request id>` and purchase-order references are `PO-<order id>`. The numbers are independent: a request and its order do not necessarily have the same number. Use the returned `poNumber` rather than deriving it.

The local pilot now adds unique `Branch.code` values such as `BR-001`; use GET `/api/integration/v1/branches` to obtain the actual codes and map other systems to them. Central product UUIDs and shared batch IDs are still not existing fields. Independently seeded databases can assign different numeric IDs to the same branch/product. Teams must map to Stock's returned codes/SKUs rather than assume numeric IDs match.

## 7. Current browser/API contract

### Authentication and errors

All `/api` routes require a local authenticated session. The cookie is `dalistock.sid`, HTTP-only, SameSite=Lax, with an eight-hour lifetime stored in MySQL. Production enables Secure cookies and requires `SESSION_SECRET`. New login sessions are regenerated.

Browser flow: GET `/login` for a form/session CSRF token; POST `/login` with email, password and `_csrf`; keep the returned session cookie; GET `/api/workspace`; use its `csrfToken` in `X-CSRF-Token` for JSON writes. Registration and POST `/logout` also require form CSRF. These are browser authentication flows, not an approved external integration credential scheme.

Current writes send `Content-Type: application/json`. Success is a JSON object with a `message`; reads return a workspace snapshot. API failures generally return `{ "error": "..." }`:

| HTTP status | Meaning                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------- |
| `401`       | No valid signed-in account                                                               |
| `403`       | Missing/invalid CSRF, read-only account, administrator restriction or branch restriction |
| `404`       | Referenced inventory, request, branch, supplier or account not found where checked       |
| `409`       | Existing record, wrong workflow status, stale stock or conflicting retry key             |
| `422`       | Invalid fields, quantity or action                                                       |
| `503`       | Recognized unavailable database/table conditions                                         |
| `500`       | Other server failure; current messages are not stable machine-readable error codes       |

### Implemented endpoints

| Method / path                           | Input                                                     | Success                             | Permissions                          |
| --------------------------------------- | --------------------------------------------------------- | ----------------------------------- | ------------------------------------ |
| GET `/api/workspace`                    | No documented query parameters                            | `200`, workspace object below       | Any signed-in account; branch-scoped |
| POST `/api/inventory`                   | `name`, `sku`, `branch` name, `stock`, `reorder`, `price` | `201`, message                      | Admin                                |
| POST `/api/inventory/:id/adjust`        | `stock`, `expectedStock`, `reason`, `adjustmentKey`       | `200`, message                      | Admin / assigned staff               |
| POST `/api/requests`                    | `productId` (inventory ID), `quantity`, `supplier` name   | `201`, message containing `REQ-...` | Admin / assigned staff               |
| POST `/api/requests/:reference/approve` | `{}`                                                      | `200`, message                      | Admin                                |
| POST `/api/requests/:reference/reject`  | `{}`                                                      | `200`, message                      | Admin                                |
| POST `/api/requests/:reference/order`   | `{}`                                                      | `200`, message                      | Admin                                |
| POST `/api/requests/:reference/receive` | `quantity`, `receiptKey`                                  | `200`, message                      | Admin / assigned staff               |
| POST `/api/users/:id/access`            | `role`, `branchId` (integer or null)                      | `200`, message                      | Admin; cannot edit self              |

Browser filtering and CSV generation still use the workspace snapshot. Separately, `/api/integration/v1` now provides authenticated product, branch, inventory and movement reads, relative removal writes, event reconciliation and a protected health route. Its paginated contract is in [local-connection.md](docs/integration/local-connection.md). There is still no `updatedSince`, webhook, central login callback, delivery export or historical analytics API.

### Example current workspace response

Illustrative values only. The same inventory ID is used consistently in the following examples; replace it with real returned IDs. Session CSRF values must never be shared between teams.

```json
{
  "user": { "id": 9, "name": "Branch Staff", "role": "staff", "branchId": 1 },
  "branches": [{ "id": 1, "name": "Calapan", "location": "Oriental Mindoro" }],
  "suppliers": [{ "id": 2, "name": "Mindoro Wholesale" }],
  "products": [
    {
      "id": 21,
      "catalogId": 5,
      "sku": "DLI-001",
      "name": "Rice",
      "size": "5 kg",
      "category": "Pantry",
      "emoji": "📦",
      "price": 245,
      "branch": "Calapan",
      "branchId": 1,
      "stock": 12,
      "reorder": 30
    }
  ],
  "requests": [
    {
      "id": "REQ-17",
      "productId": 21,
      "quantity": 60,
      "received": 0,
      "supplier": "Mindoro Wholesale",
      "status": "Ordered",
      "poNumber": "PO-8"
    }
  ],
  "activity": [
    {
      "text": "REQ-17 converted to a purchase order",
      "branch": "Calapan",
      "time": "2026-11-13T02:00:00.000Z"
    }
  ],
  "csrfToken": "<session-specific-value>"
}
```

Administrators additionally receive `users`, containing only account ID, name, email, role and branch ID. Non-admin responses omit that account list. Unassigned staff/visitors receive empty branches, products, requests and activity; this does not mean MySQL is disconnected.

### Example current write bodies

```json
{
  "name": "Rice",
  "sku": "DLI-001",
  "branch": "Calapan",
  "stock": 12,
  "reorder": 30,
  "price": 245
}
```

POST `/api/inventory`. Creates catalog information if the SKU is new and adds a branch inventory record. Existing catalog name/cost must match. Opening stock accepts 0–100,000 units; reorder level accepts 1–100,000; cost accepts 0–1,000,000 with up to two decimal places.

```json
{
  "stock": 8,
  "expectedStock": 12,
  "reason": "Physical count after sales",
  "adjustmentKey": "9f71ae38-7448-4cc4-a077-faa438187d61"
}
```

POST `/api/inventory/21/adjust`. Sets the balance to eight, a movement of minus four. Counts accept integers from 0 to 2,147,483,647. Reason is required, maximum 200 characters. Keys must be UUID v4.

```json
{ "productId": 21, "quantity": 60, "supplier": "Mindoro Wholesale" }
```

POST `/api/requests`. Quantity accepts 1–100,000 whole units. Repeating this POST can create another request: there is no submission idempotency key yet.

```json
{ "quantity": 20, "receiptKey": "47ead4dd-8f87-43aa-9226-d03772186092" }
```

POST `/api/requests/REQ-17/receive`. Accepts 1–100,000 whole units, constrained by the remaining order quantity. Keep the UUID v4 unchanged when retrying the same receipt.

```json
{ "role": "staff", "branchId": 1 }
```

POST `/api/users/9/access`. Visitor role is spelled `visitors`. Admin assignments require `branchId: null`; staff require a valid branch; visitors can have a valid branch or null. This is an administrator browser action, not an endpoint another module should use to grant itself access.

## 8. Proposed cross-module connections — not implemented

The following is a negotiation starting point, not a promise about the other repositories.

| Producer → consumer                       | Proposed exchange                                                    | Owner's action                                                               |
| ----------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| DALIStock → DALICheck                     | Catalog and branch stock lookup                                      | Expose safe, scoped read APIs                                                |
| DALICheck → DALIStock                     | Approved removal of damaged/expired units, linked to quality finding | Validate and record one stock movement; return a reference                   |
| DALIResolve → DALICheck                   | Product complaint referral with complaint reference                  | Record inspection and return the finding reference                           |
| DALICheck / DALIAudit → DALIResolve       | Linked findings/corrective-action status where relevant              | Attach references to the complaint rather than copy all private data         |
| DALIStock → DALIInsight                   | Balances, replenishment, order costs, receipts and adjustments       | Provide reporting data without users, passwords, sessions or CSRF tokens     |
| DALIAudit → DALIInsight                   | Inspection/compliance metrics                                        | Inspection system publishes its own approved reporting records               |
| DALIResolve / DALICheck → DALIInsight     | Complaint and quality-loss metrics                                   | Each source publishes its own approved reporting records                     |
| Agreed sales/expense source → DALIInsight | Sales and expense transactions                                       | Define the actual source and accounting meaning first                        |
| Agreed sales source → DALIStock           | Completed sales, returns and reversals                               | Define how each event changes stock, then implement duplicate-safe movements |

DALIStock cannot currently track which batch is expired or quarantined. Decide whether to add batch inventory before implementing batch-based deductions. Decide whether inspection immediately authorizes removal or requires an approval step. Do not double-deduct stock when a complaint and a quality finding refer to the same physical goods.

### Proposed version-one integration surface

| Proposed endpoint                          | Purpose                                                          |
| ------------------------------------------ | ---------------------------------------------------------------- |
| GET `/api/integration/v1/products`         | Catalog lookup, with stable IDs and pagination                   |
| GET `/api/integration/v1/branches`         | Branch lookup or agreed central-ID mapping                       |
| GET `/api/integration/v1/inventory`        | Scoped stock lookup using branch/product identifiers             |
| POST `/api/integration/v1/stock-movements` | Authorized relative stock change linked to a unique source event |
| GET `/api/integration/v1/stock-movements`  | Reporting/reconciliation feed with cursor or time watermark      |

**Stock's routes in this table are now implemented for the local pilot**, with a separate per-module token, fixed operation profile and explicit branch scope. See [the exact contract](docs/integration/local-connection.md); remaining cross-module workflows described here are still proposals. Do not reuse browser sessions or expose tokens to browser code.

The external movement API should accept an authorized **delta**, lock the balance, reject deductions beyond available stock, and record the result atomically. Do not use the existing absolute-count adjustment API as an automated deduction API: concurrent sales and inspections could otherwise overwrite each other's balances.

Example proposed body, subject to team agreement:

```json
{
  "schemaVersion": 1,
  "eventId": "quality-finding-1042-removal-1",
  "branchCode": "BR-001",
  "sku": "DLI-001",
  "quantityDelta": -5,
  "reasonCode": "EXPIRED_REMOVAL",
  "sourceReference": "QC-1042",
  "occurredAt": "2026-11-13T02:00:00Z"
}
```

`branchCode` and the external event ledger would require new schema/mapping work. Derive the trusted source module from authenticated credentials, not an unverified `source` body field. Deduplicate on `(authenticated source, eventId)`, reject changed payloads under the same key, and return the original movement reference for identical retries. Define reversal events instead of deleting history. An HTTP timeout is an unknown outcome, not proof that nothing was saved.

### Integration decisions all teams must agree

- Which module creates identities, branches, products, suppliers and batch identifiers?
- Are modules separate apps/databases, or modules inside one application? Both are possible; this handoff assumes separate apps until agreed otherwise.
- Which actions require human approval, and which can an authenticated module perform automatically?
- What counts as a sale, return, receipt, disposal, reservation or quarantine? Are quantities units, cases or packs?
- Which data may DALIInsight access, and which application supplies sales/expenses?
- What authentication, credential rotation, error codes, versioning and retry policy will every module use?
- Will changes be delivered by server-to-server calls, polling or signed webhooks? How will failed deliveries and reconciliation be tracked?
- How are central IDs mapped to existing local IDs without overwriting historical records?
- Who implements each producer and consumer, and what test proves the connection works?

Proposed event timestamps use UTC ISO 8601; branch displays can convert to Asia/Shanghai. Monetary fields need an agreed currency and decimal convention. Do not assume every module's internal timestamp or numeric serialization already follows this convention.

## 9. Do these systems have to be deployed to connect?

**No. They must be running and reachable; they do not have to be deployed to AWS or the public internet.**

| Setup                                      | How apps communicate                                               | Important limitation                                                   |
| ------------------------------------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| All apps on one computer                   | Different localhost ports                                          | Every app needs a different listening port                             |
| Apps on separate computers on the same LAN | The other computer's LAN IP and port                               | Local firewall, server binding and network isolation must allow access |
| Apps on different remote networks          | A reachable private network/VPN or deployed endpoints              | An ordinary private LAN address is not reachable over the internet     |
| Apps on one EC2 host                       | Loopback ports behind a reverse proxy                              | One host failure affects every module                                  |
| Apps on separate EC2 hosts                 | Private addresses/DNS within a connected VPC, with allowed traffic | AWS network and security-group rules must permit the connection        |

Suggested **local-only port allocation**, not a claim that the other apps already run there:

```text
DALIStock    http://127.0.0.1:3000
DALIResolve  http://127.0.0.1:3001
DALICheck    http://127.0.0.1:3002
DALIAudit    http://127.0.0.1:3003
DALIInsight  http://127.0.0.1:3004
```

On a different computer, `localhost` refers to that computer, not your teammate's machine. Use the serving computer's LAN address for a trusted LAN test. Keep MySQL local/private; applications should exchange authorized API calls, not share root database credentials. Local browser use can remain development HTTP; use encrypted transport when credentials or records cross an untrusted network.

Assign a distinct session cookie name to each application. Cookies are not isolated by port, so five localhost ports with the same cookie name can interfere with each other. DALIStock already uses `dalistock.sid`; agree on distinct names for the others. Backend-to-backend requests are not governed by browser CORS. If browsers call another origin directly, CORS and browser cookie rules require explicit design; CORS does not replace authentication.

## 10. Proposed AWS EC2 arrangement

For an initial shared demonstration, one EC2 instance can run five independent app processes if its resources are sufficient. This is an option, not a sizing or availability guarantee. Use a reverse proxy and separate subdomains rather than placing these existing root-based apps under URL subpaths without code changes.

```text
Browsers → HTTPS reverse proxy on EC2
             ├─ stock.<your-domain>   → DALIStock :3000
             ├─ resolve.<your-domain> → DALIResolve :3001
             ├─ check.<your-domain>   → DALICheck :3002
             ├─ audit.<your-domain>   → DALIAudit :3003
             └─ insight.<your-domain> → DALIInsight :3004

App servers → authenticated module APIs
Each module → its own database/schema and application database account
```

Do not assume an EC2 deployment automatically connects the applications or implements single sign-on. It provides hosting; the integration API and identity design still need implementation.

### EC2 preparation checklist for the team

1. Agree whether apps share one host or use separate instances; record who owns deployment, DNS and backups. Keep module databases separate unless another design is explicitly agreed.
2. Install a supported Node.js version, dependency sets and reverse proxy; supply each app's own environment file, port and database credentials. Verify compatibility of any native dependencies on the EC2 operating system.
3. Back up existing data, provision the schema with setup privileges, and run migrations deliberately. Use restricted database accounts at runtime. Do not run production migrations or seeds blindly from all module processes.
4. Configure DNS and HTTPS. DALIStock production requires `SESSION_SECRET` and sets Secure cookies. If TLS terminates at a trusted reverse proxy, configure Express proxy trust **before session middleware** for that exact proxy arrangement. The current code does not set it; otherwise secure session cookies may not be issued correctly behind the proxy.
5. Keep app processes running and restart them after failures/reboots using a service manager. Give each module a separate working directory: this app's static files and `.env` depend on its project location.
6. Configure approved base URLs and per-module integration credentials after those features are implemented. They are not present in DALIStock's current environment configuration.
7. Test login, branch isolation, each agreed API exchange, retries, restart persistence and database restore before the shared demonstration.

For a public web entry point, configure the appropriate HTTP/HTTPS rules. Limit SSH to approved administrator addresses. Keep MySQL reachable only from the application hosts that need it, not the public internet. Restrict Node ports to the required proxy/private callers. AWS documents web, database and administrative security-group patterns in its [EC2 security-group reference](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html).

If modules run on separate instances, private IPv4 addresses can support communication in the same VPC; those addresses are not internet-reachable. Ordinary public IPs can change after stop/start, so do not hardcode them into an API contract. Use an agreed DNS/addressing arrangement. See [AWS EC2 instance IP addressing](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/using-instance-addressing.html).

This section is a deployment plan only. It does not select an instance type, estimate costs, provision infrastructure or authorize spending.

## 11. Configuration, setup and code map

Current environment variable names from `.env.example`:

| Variable                                                     | Purpose                                         |
| ------------------------------------------------------------ | ----------------------------------------------- |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`    | This module's MySQL connection                  |
| `PORT`                                                       | HTTP listening port                             |
| `NODE_ENV`                                                   | Development/production behavior                 |
| `SESSION_SECRET`                                             | Session-signing secret; required for production |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME` | Explicit optional sample/admin seed inputs      |

Stock's new service credentials are hashed in MySQL; private client `.env` files use `STOCK_API_BASE_URL`, `STOCK_API_TOKEN` and `STOCK_BRANCH_CODE` on the calling server. The standalone demo also uses `STOCK_DEMO_SKU`. There is still no outgoing `DALICHECK_BASE_URL` or webhook-signing configuration.

Local setup: use Node.js 20.12+ and MySQL 8, install dependencies, configure `.env`, start MySQL, run `npm run migrate`, optionally configure/run `npm run seed`, then `npm start`. The migration preserves records and creates missing tables/additive fields; it is not a reset. Seed reruns preserve existing inventory and administrator passwords. Do not distribute a real `.env` as part of this handoff.

| File                                                              | Responsibility                                                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `index.js`                                                        | Express setup, sessions, route mounting, error handling and startup                                 |
| `routes/index.js`                                                 | Browser/auth routes                                                                                 |
| `routes/api.js`                                                   | Current authenticated browser API                                                                   |
| `controllers/authController.js`                                   | Registration, login, logout and account-help flow                                                   |
| `controllers/homeController.js`                                   | Workspace rendering                                                                                 |
| `middleware/workspaceAuth.js`                                     | Session user lookup, CSRF, writer/admin checks                                                      |
| `models/userModel.js`, `models/inventoryModels.js`                | Database models, indexes and relationships                                                          |
| `models/db.js`, `config/env.js`                                   | Database configuration and `.env` loading                                                           |
| `services/inventoryService.js`                                    | Workspace reads, validation and transactional business operations                                   |
| `services/passwords.js`, `services/sessionStore.js`               | Password verification and persistent session storage                                                |
| `migrate.js`, `scripts/seed.js`                                   | Explicit schema setup and optional sample records                                                   |
| `public/workspace.js`                                             | Page rendering, filters, forms, API calls and CSV export                                            |
| `views/auth.xian`, `views/workspace.xian`, `public/workspace.css` | Templates and interface styling                                                                     |
| `tests/workspace.test.cjs`                                        | UI/API-loading behavior, pending access, permissions display, submissions and password checks       |
| `tests/database.integration.cjs`                                  | Actual MySQL/API lifecycle, authorization, assignments, concurrency, retries and persistence checks |

Existing verification commands: `npm test`, `npm run test:db`, `npm run format:check`. The database suite creates and drops only a randomly named test database and requires the corresponding database privileges. This document was prepared from source inspection; it does not assert that cross-module or EC2 tests have been executed.

## 12. Template for every other module's implementation.md

Copy the following outline into the other repositories and fill it with evidence from their code. Use **not implemented** or **unknown** instead of assumptions.

```markdown
# DALITrack integration handoff: <module>

Reviewed: <date>
Repository/version: <identifier if available>
Contact/team: <owner>

## Current technology and startup

Framework, runtime, database, port, commands, configuration variable names.

## Current features and roles

Pages, actual functions, role permissions and branch access rules.

## Workflows

Exact statuses, allowed transitions, actor, approval and stock/reporting effects.

## Data ownership and schema

Entities, important fields, relationships, unique constraints and stable IDs.
Distinguish local primary keys from shared identifiers.

## Implemented API contract

Each method/path, auth, fields/types/units, response, errors and examples.
Pagination, filtering, concurrency and retry/duplicate behavior.

## Data needed from other modules

Producer, required fields, identifiers, frequency and purpose.

## Data this module can provide

Consumer, fields, trigger and access restrictions.

## Proposed integration work

Clearly label endpoints, events, credentials and schema that do not exist yet.

## Tests and limitations

Existing checks, missing coverage, unimplemented functions and known blockers.

## Local and EC2 connectivity

Base URL placeholders, ports, cookie names, proxy needs and deployment status.
Never include real secrets.

## Decisions needed from the other teams

Ownership, identity, IDs, approvals, units, timestamp/currency rules and API version.
```

## 13. First connection and acceptance criteria

Stock's authenticated reads, relative-removal endpoint and external event ledger are implemented for a whole-unit branch/product pilot. Next, DALICheck's team must connect its explicit finding/approval workflow and persistent outgoing events to the provided server client. Batch inventory is not included. Follow [local-connection.md](docs/integration/local-connection.md) to verify from the other laptop before claiming an end-to-end application connection.

The first connection is complete when both teams can demonstrate:

- The same branch and product are resolved consistently despite different local IDs.
- An authorized quality-removal event deducts the correct quantity exactly once and returns a traceable stock reference.
- A retry after a timeout returns the same result without another deduction.
- Changed payloads under a reused event ID, invalid quantities and insufficient stock are rejected.
- Unauthorized modules and out-of-scope branches are rejected.
- Concurrent deliveries/removals preserve the correct balance; movement, audit and event records commit together.
- A failed exchange is visible and retryable, and the quality finding links to the final stock transaction.
- The connection works locally before repeating the same test against the agreed EC2 addresses.

Next, expose a read-only stock/reporting feed for DALIInsight, then connect complaint referrals and compliance references as each producer's contract is confirmed. Hosting addresses should be configuration, not hardcoded business logic.
