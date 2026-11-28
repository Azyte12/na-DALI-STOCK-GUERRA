import express from 'express';
import { timingSafeEqual, randomUUID } from 'node:crypto';
import { IntegrationClient } from '../models/inventoryModels.js';
import { asyncHandler } from '../middleware/workspaceAuth.js';
import {
  IntegrationError,
  tokenHash,
  readBranches,
  readProducts,
  readInventory,
  readMovements,
  applyExternalRemoval,
  readEvent,
} from '../services/integrationService.js';
const router = express.Router();
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Request-Id', randomUUID());
  req.apiKeyContract = req.get('x-api-key') !== undefined;
  if (req.apiKeyContract) {
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (body.error) {
        if (body.error.code === 'INSUFFICIENT_STOCK' && res.statusCode === 422) res.status(409);
        const code =
          res.statusCode === 401
            ? 'INVALID_API_KEY'
            : res.statusCode === 403
              ? 'SCOPE_FORBIDDEN'
              : res.statusCode === 404
                ? 'NOT_FOUND'
                : res.statusCode === 422
                  ? 'VALIDATION_ERROR'
                  : res.statusCode === 503
                    ? 'SERVICE_UNAVAILABLE'
                    : body.error.code;
        return originalJson({ ...body, ok: false, error: { ...body.error, code } });
      }
      return originalJson({
        ...body,
        ok: true,
        schemaVersion: 1,
        ...(body.system ? { service: body.system } : {}),
        ...(body.movementRef ? { movementReference: body.movementRef } : {}),
        ...(body.beforeStock === undefined
          ? {}
          : { stockBefore: body.beforeStock, stockAfter: body.afterStock }),
      });
    };
  }
  next();
});
router.use(
  asyncHandler(async (req, res, next) => {
    const rawBearer = req.get('authorization')?.match(/^Bearer\s+([^\s]+)$/)?.[1];
    const token = req.apiKeyContract ? req.get('x-api-key') : rawBearer;
    const id = token?.match(/^dstock_([a-f0-9-]{36})\.[A-Za-z0-9_-]{43}$/)?.[1];
    const client = id
      ? await IntegrationClient.findByPk(id)
      : token && token.length >= 16 && token.length <= 256
        ? await IntegrationClient.findOne({
            where: { tokenHash: tokenHash(token), active: true },
          })
        : null;
    if (
      !client?.active ||
      !timingSafeEqual(Buffer.from(client.tokenHash, 'hex'), Buffer.from(tokenHash(token), 'hex'))
    )
      throw new IntegrationError(
        401,
        'INVALID_CREDENTIAL',
        'A valid integration credential is required.',
      );
    req.integrationClient = client;
    await client.update({ lastUsedAt: new Date() });
    next();
  }),
);
const scope = (name) => (req, res, next) => {
  if (!req.integrationClient.scopes.includes(name))
    return next(
      new IntegrationError(
        403,
        'SCOPE_FORBIDDEN',
        `This credential does not have ${name} permission.`,
      ),
    );
  next();
};
router.get('/health', (req, res) =>
  res.json({
    system: 'DALIStock',
    version: 1,
    source: req.integrationClient.source,
    status: 'ready',
  }),
);
router.get(
  '/branches',
  scope('branches:read'),
  asyncHandler(async (req, res) => res.json(await readBranches(req.integrationClient, req.query))),
);
router.get(
  '/products',
  scope('catalog:read'),
  asyncHandler(async (req, res) => res.json(await readProducts(req.integrationClient, req.query))),
);
router.get(
  '/inventory',
  scope('inventory:read'),
  asyncHandler(async (req, res) => res.json(await readInventory(req.integrationClient, req.query))),
);
router.get(
  '/stock-movements',
  scope('movements:read'),
  asyncHandler(async (req, res) => res.json(await readMovements(req.integrationClient, req.query))),
);
router.post(
  '/stock-movements',
  scope('stock:remove'),
  asyncHandler(async (req, res) => {
    const result = await applyExternalRemoval(req.integrationClient, req.body);
    res.status(result.status).json(result.body);
  }),
);
router.get(
  '/events/:eventId',
  scope('stock:remove'),
  asyncHandler(async (req, res) =>
    res.json(await readEvent(req.integrationClient, req.params.eventId)),
  ),
);
router.get(
  '/stock-movements/:eventId',
  scope('stock:remove'),
  asyncHandler(async (req, res) =>
    res.json(await readEvent(req.integrationClient, req.params.eventId)),
  ),
);
router.use((req, res) =>
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Integration route not found.' } }),
);
router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const database =
    error.name?.includes('Connection') ||
    ['ER_NO_SUCH_TABLE', 'ER_BAD_DB_ERROR'].includes(error.original?.code);
  if (!error.status)
    console.error('Integration request failed:', error.name, error.original?.code || '');
  res.status(error.status || (database ? 503 : 500)).json({
    error: {
      code: error.code || (database ? 'DATABASE_UNAVAILABLE' : 'INTERNAL_ERROR'),
      message: error.status
        ? error.message
        : database
          ? 'Start MySQL and run npm run migrate.'
          : 'The request could not be completed.',
    },
  });
});
export default router;
