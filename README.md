# DALIStock

Multi-branch inventory and replenishment management built with XianFire, Express, Sequelize and MySQL. The magenta-and-white UI now reads and writes shared database records instead of browser localStorage.

For the complete module inventory, current API contract, team handoff template, and local/EC2 integration plan, see [implementation.md](implementation.md). Proposed integrations are clearly separated from implemented behavior.

**Local defense connection:** DALIStock now provides a branch-scoped Bearer-token integration API, duplicate-safe relative removals and an admin **Connections** page. Follow [the local connection guide](docs/integration/local-connection.md) for credentials, teammate setup, the exact implemented contract and a labeled demonstration. The actual apps on the other laptops must still add the provided server client calls; the standalone demo is not those apps.

## Local setup

Requirements: Node.js 20.12+ and MySQL 8 (Laragon's MySQL 8.4 is supported).

1. Start MySQL in Laragon.
2. Run `npm install` if dependencies are missing.
3. Copy `.env.example` to `.env` if it does not already exist. Configure `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD`.
4. Run `npm run migrate`. It creates the database and missing tables, adds the nullable branch field and unique email index to a legacy Users table, and preserves existing records. Duplicate legacy emails must be resolved before adding the unique index. The database account needs CREATE DATABASE/table permissions for setup.
5. Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (12–128 characters) in `.env`, then run `npm run seed` for sample branches, suppliers, inventory and an administrator. This is optional sample data; the migration alone creates empty tables.
6. Run `npm start` and open http://localhost:3000. Sign in using your seed account.

For this workspace, `.env` was created with `admin@dalistock.local` and a generated password in `SEED_ADMIN_PASSWORD`. The local database and sample inventory have already been created. `.env` is ignored by Git. The seed preserves existing inventory and existing administrator passwords on reruns; changing the seed password is not a password reset.

## Saved records and workflow

- Branches, suppliers and a shared SKU catalog, with separate stock and reorder levels per branch.
- Replenishment requests and request items, approvals/rejections, purchase orders and order items.
- Partial/full deliveries, opening/delivery stock movements, and an audit trail with the acting user.
- User accounts and persistent MySQL sessions. New passwords use Node's built-in scrypt. Legacy bcrypt hashes are supported when the original native bcrypt dependency is installed.

Requests progress from pending approval to approved/rejected, ordered, partially received and completed. Creating a purchase order stores its unit cost at order time. Receiving uses a transaction with row locks to save the delivery, request totals, stock balance, movement and audit entry together. Receipt keys prevent a retry from counting the same delivery twice. The UI still supports one product per request. It does not send orders to suppliers automatically.

Changes become visible to other signed-in browsers when they reload or click **Refresh data**. Database errors are shown; the UI never silently switches to sample/browser data. Old `dalistock-v1` localStorage data is not imported automatically and remains untouched.

### Manual stock counts

In **Inventory**, select a branch and click **Edit stock** beside a product. Enter the actual remaining quantity and a reason (for example daily sales count, damaged goods, or a count correction). Administrators can adjust any branch; staff can adjust only their assigned branch. Read-only accounts cannot adjust stock. Zero is allowed; negative and fractional counts are rejected.

The system saves the new balance, a signed stock movement, before/after quantities, reason and user activity in one transaction. Retries of the same adjustment do not create duplicates. If stock changes after the form is opened, close the form, refresh inventory, and reopen it to use the latest count. Stock alerts and inventory value recalculate after saving. Use **Receiving** to record purchase-order deliveries; manual stock counts do not change ordered or received quantities. There is currently no POS integration to deduct sales automatically.

Run `npm run migrate` after pulling this change. It adds adjustment fields and expands the movement type enum while preserving existing stock and history.

## Account access

- `admin`: all branches; inventory creation, approvals, purchase orders, requests and receiving.
- `staff`: requests, receiving and manual stock counts for their assigned branch, with read access to that branch.
- `visitors`: read-only access to an assigned branch. Public registration creates this role without branch access.

Administrators assign access in **Users → Edit access**. Select the account role and branch, then save. Staff require an assigned branch. Visitors can view their assigned branch but cannot write records; leaving them unassigned keeps access pending. Administrators have access to all branches. You cannot change your own administrator permissions from this screen. Access changes are recorded in the activity log, and account lists are only sent to administrators.

If an account sees **Branch assignment pending**, an administrator must assign its branch in Users. Click **Refresh data** afterward; signing out is not required. Choosing a branch filter does not grant branch permissions.

Permissions are reloaded from the database on every API request. Form and API writes require a session CSRF token. Sign out uses POST. Sessions last eight hours and survive an application restart. Expired sessions are deleted when accessed; scheduled cleanup can remove unused expired records.

## Configuration

`models/db.js` reads `.env`; no credentials are hardcoded into application files. Set a strong `SESSION_SECRET` before deployment; production requires it and uses secure cookies. HTTPS must be provided by the deployment environment. Configure Express proxy trust appropriately if deploying behind a trusted TLS reverse proxy. No production deployment was performed.

Migration runs are explicit; login/startup do not create or drop tables. `sequelize.sync()` only creates missing tables, without `force` or `alter`. Future changes to existing schemas should use explicit reviewed migrations and backups.

## Verification

```sh
npm test
npm run test:db
```

Unit/UI tests verify API loading, filters, CSRF headers, failure handling and password hashing. The database integration suite needs a running MySQL server and privileges to create/drop a temporary `DALIStock_test_<random>` database. It verifies login, sessions, branch/role restrictions, request transitions, partial receipts, retries, concurrent receiving and persistence using real MySQL, then removes only its temporary test database. Application records are not modified by that suite. Visual browser testing has not been performed.

## Main files

- `models/inventoryModels.js`: schema and relationships.
- `migrate.js`: safe database/table setup; `scripts/seed.js`: repeatable sample data and admin creation.
- `services/inventoryService.js`: validated transactions and workspace reads.
- `routes/api.js`: authenticated persistence endpoints.
- `public/workspace.js`: dashboard and forms connected to the API.

The schema follows the supplied DALIStock system diagrams. Draft/revision requests, a management/manager role hierarchy, multi-item request forms, supplier communication and historical analytics remain future work. The current `admin` role performs approval duties. The brand palette uses `#B21984`, sampled from the supplied DALI logo, with matching lighter and darker shades. These sampled colors are not a published official brand specification.
