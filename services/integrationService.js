import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Op } from 'sequelize';
import {
  sequelize,
  Branch,
  Product,
  BranchInventory,
  IntegrationClient,
  IntegrationEvent,
  StockMovement,
  AuditLog,
} from '../models/inventoryModels.js';

export const moduleScopes = Object.freeze({
  DALICheck: ['catalog:read', 'branches:read', 'inventory:read', 'stock:remove'],
  DALIResolve: ['catalog:read', 'branches:read'],
  DALIAudit: ['catalog:read', 'branches:read', 'inventory:read', 'movements:read'],
  DALIInsight: ['catalog:read', 'branches:read', 'inventory:read', 'movements:read'],
});
export class IntegrationError extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}
const fail = (status, code, message) => {
  throw new IntegrationError(status, code, message);
};
export const tokenHash = (token) => createHash('sha256').update(token).digest('hex');
const publicClient = (client) => ({
  id: client.id,
  name: client.name,
  source: client.source,
  branchIds: client.branchIds,
  scopes: client.scopes,
  active: client.active,
  lastUsedAt: client.lastUsedAt,
  createdAt: client.createdAt,
});

export async function createIntegrationClient(user, input, suppliedKey) {
  if (user.role !== 'admin') fail(403, 'FORBIDDEN', 'Administrator access is required.');
  if (!Object.hasOwn(moduleScopes, input.source))
    fail(422, 'INVALID_SOURCE', 'Select a DALITrack module.');
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 80)
    fail(422, 'INVALID_NAME', 'A client name of up to 80 characters is required.');
  if (
    !Array.isArray(input.branchIds) ||
    !input.branchIds.length ||
    input.branchIds.length > 100 ||
    input.branchIds.some((id) => !Number.isSafeInteger(id) || id < 1)
  )
    fail(422, 'INVALID_BRANCHES', 'Select at least one valid branch.');
  const branchIds = [...new Set(input.branchIds)];
  if ((await Branch.count({ where: { id: { [Op.in]: branchIds } } })) !== branchIds.length)
    fail(422, 'UNKNOWN_BRANCH', 'A selected branch does not exist.');
  const customKey =
    suppliedKey ||
    (typeof input.customKey === 'string' && input.customKey.trim()
      ? input.customKey.trim()
      : undefined);
  const id = randomUUID(),
    token = customKey || `dstock_${id}.${randomBytes(32).toString('base64url')}`;
  if (
    customKey &&
    (typeof customKey !== 'string' || customKey.length < 16 || customKey.length > 256)
  )
    fail(422, 'INVALID_CREDENTIAL', 'A supplied module key must contain 16–256 characters.');
  const client = await sequelize.transaction(async (transaction) => {
    const client = await IntegrationClient.create(
      {
        id,
        name: input.name.trim(),
        source: input.source,
        tokenHash: tokenHash(token),
        branchIds,
        scopes: moduleScopes[input.source],
        createdBy: user.id,
      },
      { transaction },
    );
    await AuditLog.create(
      { userId: user.id, text: `Created ${client.source} integration client: ${client.name}` },
      { transaction },
    );
    return client;
  });
  return { client: publicClient(client), token };
}
export async function revokeIntegrationClient(user, id) {
  if (user.role !== 'admin') fail(403, 'FORBIDDEN', 'Administrator access is required.');
  await sequelize.transaction(async (transaction) => {
    const client = await IntegrationClient.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!client) fail(404, 'NOT_FOUND', 'Integration client not found.');
    if (!client.active) return;
    await client.update({ active: false }, { transaction });
    await AuditLog.create(
      { userId: user.id, text: `Revoked ${client.source} integration client: ${client.name}` },
      { transaction },
    );
  });
}
export async function integrationOverview() {
  const [clients, events] = await Promise.all([
    IntegrationClient.findAll({
      attributes: { exclude: ['tokenHash'] },
      order: [['createdAt', 'DESC']],
    }),
    IntegrationEvent.findAll({
      attributes: ['id', 'source', 'eventId', 'state', 'result', 'createdAt'],
      order: [['id', 'DESC']],
      limit: 30,
    }),
  ]);
  return { clients: clients.map(publicClient), events: events.map((event) => event.toJSON()) };
}
function pagination(query) {
  const page = query.page === undefined ? 1 : Number(query.page),
    limit = query.limit === undefined ? 50 : Number(query.limit);
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 100000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    fail(422, 'INVALID_PAGINATION', 'page must be 1–100000 and limit 1–100.');
  return { page, limit, offset: (page - 1) * limit };
}
const list = (data, total, page, limit) => ({
  data,
  pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
});
export async function readBranches(client, query = {}) {
  const where = { id: { [Op.in]: client.branchIds } };
  if (query.code !== undefined) {
    const code = identifier(query.code, 'code', 32).toUpperCase();
    const branch = await Branch.findOne({ where: { code } });
    if (!branch) fail(404, 'UNKNOWN_BRANCH', 'Unknown branch code.');
    if (!client.branchIds.includes(branch.id))
      fail(403, 'BRANCH_FORBIDDEN', 'This branch is outside this credential’s scope.');
    where.code = code;
  }
  const branches = await Branch.findAll({
    where,
    order: [['id', 'ASC']],
  });
  return {
    data: branches.map((b) => ({ branchCode: b.code, name: b.name, location: b.location })),
  };
}
export async function readProducts(client, query) {
  const { page, limit, offset } = pagination(query);
  const inventory = await BranchInventory.findAll({
    attributes: ['productId'],
    where: { branchId: { [Op.in]: client.branchIds } },
  });
  const where = { id: { [Op.in]: [...new Set(inventory.map((i) => i.productId))] } };
  if (query.sku !== undefined) where.sku = identifier(query.sku, 'sku', 30).toUpperCase();
  const result = await Product.findAndCountAll({ where, order: [['id', 'ASC']], limit, offset });
  return list(
    result.rows.map((p) => ({
      sku: p.sku,
      name: p.name,
      size: p.size,
      category: p.category,
      unitCost: Number(p.price),
      currency: 'PHP',
      updatedAt: p.updatedAt.toISOString(),
    })),
    result.count,
    page,
    limit,
  );
}
async function accessibleInventory(client, query) {
  const where = { branchId: { [Op.in]: client.branchIds } };
  if (query.branchCode !== undefined) {
    const branch = await Branch.findOne({
      where: { code: identifier(query.branchCode, 'branchCode', 32).toUpperCase() },
    });
    if (!branch) fail(404, 'UNKNOWN_BRANCH', 'Unknown branch code.');
    if (!client.branchIds.includes(branch.id))
      fail(403, 'BRANCH_FORBIDDEN', 'This branch is outside this credential’s scope.');
    where.branchId = branch.id;
  }
  if (query.sku !== undefined) {
    const product = await Product.findOne({
      where: { sku: identifier(query.sku, 'sku', 30).toUpperCase() },
    });
    if (!product) fail(404, 'UNKNOWN_SKU', 'Unknown SKU.');
    where.productId = product.id;
  }
  return BranchInventory.findAll({ where, include: [Branch, Product], order: [['id', 'ASC']] });
}
export async function readInventory(client, query) {
  const { page, limit, offset } = pagination(query),
    inventory = await accessibleInventory(client, query);
  return list(
    inventory.slice(offset, offset + limit).map((i) => ({
      branchCode: i.Branch.code,
      sku: i.Product.sku,
      name: i.Product.name,
      stock: i.stock,
      reorder: i.reorder,
      unit: 'unit',
      updatedAt: i.updatedAt.toISOString(),
    })),
    inventory.length,
    page,
    limit,
  );
}
export async function readMovements(client, query) {
  const { page, limit, offset } = pagination(query),
    inventory = await accessibleInventory(client, query);
  const map = new Map(inventory.map((i) => [i.id, i]));
  const result = await StockMovement.findAndCountAll({
    where: { inventoryId: { [Op.in]: [...map.keys()] } },
    order: [['id', 'DESC']],
    limit,
    offset,
  });
  return list(
    result.rows.map((m) => ({
      movementRef: `SM-${m.id}`,
      branchCode: map.get(m.inventoryId).Branch.code,
      sku: map.get(m.inventoryId).Product.sku,
      quantityDelta: m.quantity,
      type: m.type,
      beforeStock: m.beforeStock,
      afterStock: m.afterStock,
      recordedAt: m.createdAt.toISOString(),
    })),
    result.count,
    page,
    limit,
  );
}
function identifier(value, name, max = 120) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    !/^[A-Za-z0-9._:-]+$/.test(value.trim())
  )
    fail(422, 'INVALID_PAYLOAD', `${name} must be an identifier of up to ${max} characters.`);
  return value.trim();
}
export function movementPayload(input) {
  const fields = [
    'schemaVersion',
    'eventId',
    'branchCode',
    'sku',
    'quantityDelta',
    'reasonCode',
    'sourceReference',
    'occurredAt',
    'complaintRef',
  ];
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !fields.includes(key))
  )
    fail(422, 'INVALID_PAYLOAD', 'Unexpected movement fields.');
  if (input.schemaVersion !== 1) fail(422, 'UNSUPPORTED_VERSION', 'schemaVersion must be 1.');
  if (
    !Number.isSafeInteger(input.quantityDelta) ||
    input.quantityDelta >= 0 ||
    input.quantityDelta < -100000
  )
    fail(
      422,
      'INVALID_QUANTITY',
      'A removal must be a whole-unit quantityDelta between -100000 and -1.',
    );
  if (!['EXPIRED_REMOVAL', 'DAMAGED_REMOVAL', 'RECALL_REMOVAL'].includes(input.reasonCode))
    fail(422, 'INVALID_REASON', 'Use an approved removal reason code.');
  if (
    typeof input.occurredAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(input.occurredAt) ||
    !Number.isFinite(Date.parse(input.occurredAt)) ||
    new Date(input.occurredAt).toISOString().replace('.000Z', 'Z') !==
      input.occurredAt.replace('.000Z', 'Z')
  )
    fail(422, 'INVALID_TIMESTAMP', 'occurredAt must be a valid UTC ISO timestamp ending in Z.');
  return {
    schemaVersion: 1,
    eventId: identifier(input.eventId, 'eventId'),
    branchCode: identifier(input.branchCode, 'branchCode', 32).toUpperCase(),
    sku: identifier(input.sku, 'sku', 30).toUpperCase(),
    quantityDelta: input.quantityDelta,
    reasonCode: input.reasonCode,
    sourceReference: identifier(input.sourceReference, 'sourceReference'),
    occurredAt: new Date(input.occurredAt).toISOString(),
    ...(input.complaintRef === undefined
      ? {}
      : { complaintRef: identifier(input.complaintRef, 'complaintRef') }),
  };
}
const eventResponse = (event, duplicate = false) => ({
  status: event.httpStatus,
  body: { ...event.result, duplicate },
});
export async function applyExternalRemoval(client, input) {
  const payload = movementPayload(input),
    hash = tokenHash(JSON.stringify(payload));
  // Resolve authorization before returning a prior event, including after credential rotation.
  const branch = await Branch.findOne({ where: { code: payload.branchCode } });
  if (!branch) fail(404, 'UNKNOWN_BRANCH', 'Unknown branch code.');
  if (!client.branchIds.includes(branch.id))
    fail(403, 'BRANCH_FORBIDDEN', 'This branch is outside this credential’s scope.');
  const product = await Product.findOne({ where: { sku: payload.sku } });
  if (!product) fail(404, 'UNKNOWN_SKU', 'Unknown SKU.');
  try {
    return await sequelize.transaction(async (transaction) => {
      // The unique source/event insert also serializes concurrent identical submissions.
      const event = await IntegrationEvent.create(
        {
          source: client.source,
          clientId: client.id,
          eventId: payload.eventId,
          requestHash: hash,
          payload,
        },
        { transaction },
      );
      const inventory = await BranchInventory.findOne({
        where: { branchId: branch.id, productId: product.id },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!inventory)
        fail(404, 'INVENTORY_NOT_FOUND', 'This product has no inventory in that branch.');
      event.inventoryId = inventory.id;
      if (inventory.stock + payload.quantityDelta < 0) {
        event.state = 'rejected';
        event.httpStatus = 422;
        event.result = {
          eventId: payload.eventId,
          source: client.source,
          error: {
            code: 'INSUFFICIENT_STOCK',
            message:
              'The removal exceeds available stock. Review the finding before submitting a new event.',
          },
        };
      } else {
        const beforeStock = inventory.stock;
        inventory.stock += payload.quantityDelta;
        await inventory.save({ transaction });
        const movement = await StockMovement.create(
          {
            inventoryId: inventory.id,
            integrationClientId: client.id,
            type: 'Integration',
            quantity: payload.quantityDelta,
            reason: `${payload.reasonCode}: ${payload.sourceReference}`,
            beforeStock,
            afterStock: inventory.stock,
          },
          { transaction },
        );
        await AuditLog.create(
          {
            branchId: branch.id,
            integrationClientId: client.id,
            text: `${client.source} ${payload.sourceReference}: ${product.name} ${beforeStock} → ${inventory.stock} units (${payload.quantityDelta}); event ${payload.eventId}`,
          },
          { transaction },
        );
        event.movementId = movement.id;
        event.state = 'applied';
        event.httpStatus = 201;
        event.result = {
          eventId: payload.eventId,
          source: client.source,
          sourceReference: payload.sourceReference,
          movementRef: `SM-${movement.id}`,
          branchCode: branch.code,
          sku: product.sku,
          quantityDelta: payload.quantityDelta,
          beforeStock,
          afterStock: inventory.stock,
          occurredAt: payload.occurredAt,
          recordedAt: movement.createdAt.toISOString(),
        };
      }
      await event.save({ transaction });
      return eventResponse(event);
    });
  } catch (error) {
    if (error.name !== 'SequelizeUniqueConstraintError') throw error;
    const event = await IntegrationEvent.findOne({
      where: { source: client.source, eventId: payload.eventId },
    });
    if (!event) throw error;
    if (event.requestHash !== hash)
      fail(409, 'EVENT_CONFLICT', 'This eventId was already used with a different payload.');
    const result = eventResponse(event, true);
    if (result.status === 201) result.status = 200;
    return result;
  }
}
export async function readEvent(client, eventId) {
  const event = await IntegrationEvent.findOne({
    where: { source: client.source, eventId: identifier(eventId, 'eventId') },
  });
  if (!event) fail(404, 'EVENT_NOT_FOUND', 'No committed event exists for this source and ID.');
  if (!client.branchIds.includes((await BranchInventory.findByPk(event.inventoryId)).branchId))
    fail(403, 'BRANCH_FORBIDDEN', 'This event is outside this credential’s branch scope.');
  return {
    eventId: event.eventId,
    state: event.state,
    originalStatus: event.httpStatus,
    ...eventResponse(event).body,
  };
}
