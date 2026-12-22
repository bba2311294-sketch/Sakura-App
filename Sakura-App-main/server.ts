import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  buildAnalytics,
  buildReportCsv,
  buildSalesCsv,
  calculateSaleTotals,
  filterSales,
  type SaleFilters,
} from './server/finance.ts';
import {
  hashPassword,
  safeEqualText,
  sakuraStore,
  verifyPassword,
} from './server/store.ts';
import type { DatePreset, Sale, SaleItem, SaleStatus, Service } from './src/types/domain.ts';
import {
  APP_TIMEZONE,
  getKarachiTimestamp,
  getKarachiToday,
  isValidIsoDate,
  roundPkr,
} from './src/utils/format.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface SessionRecord {
  email: string;
  expiresAt: number;
}

const sessions = new Map<string, SessionRecord>();
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getEnvOwnerCredentials(): { email: string; password: string } | null {
  const password = (process.env.OWNER_PASSWORD ?? '').trim();
  if (!password) return null;
  const email = (process.env.OWNER_EMAIL ?? 'owner@sakuradesign.pk').trim().toLowerCase();
  return { email, password };
}

function getAuthState() {
  const envCreds = getEnvOwnerCredentials();
  if (envCreds) {
    return { needsSetup: false, envConfigured: true };
  }
  const db = sakuraStore.getSnapshot();
  return { needsSetup: !db.owner, envConfigured: false };
}

function pruneSessions() {
  const now = Date.now();
  for (const [token, session] of sessions.entries()) {
    if (session.expiresAt <= now) {
      sessions.delete(token);
    }
  }
}

function createSession(email: string): string {
  pruneSessions();
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { email, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 12;
  const record = loginAttempts.get(key);
  if (!record || record.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (record.count >= maxAttempts) {
    return false;
  }
  record.count += 1;
  return true;
}

function clearRateLimit(key: string) {
  loginAttempts.delete(key);
}

interface AuthedRequest extends Request {
  ownerEmail?: string;
  authToken?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const session = sessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    if (session) sessions.delete(token);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  // Sliding expiration
  session.expiresAt = Date.now() + SESSION_TTL_MS;
  req.ownerEmail = session.email;
  req.authToken = token;
  next();
}

// Validation schemas
const setupSchema = z.object({
  email: z.string().trim().email('Please enter a valid owner email address.').max(160),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password is too long.'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  password: z.string().min(1, 'Please enter your password.').max(128),
});

const serviceCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Service name must be at least 2 characters.')
    .max(120, 'Service name cannot exceed 120 characters.'),
  description: z
    .string()
    .trim()
    .max(500, 'Description cannot exceed 500 characters.')
    .optional()
    .default(''),
  currentPrice: z
    .number({ error: 'Price must be a valid number.' })
    .finite('Price must be finite.')
    .min(0, 'Price cannot be negative.')
    .max(100_000_000, 'Price exceeds allowed limit.'),
  isActive: z.boolean().optional().default(true),
});

const serviceUpdateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Service name must be at least 2 characters.')
      .max(120, 'Service name cannot exceed 120 characters.')
      .optional(),
    description: z.string().trim().max(500).optional(),
    currentPrice: z
      .number({ error: 'Price must be a valid number.' })
      .finite()
      .min(0, 'Price cannot be negative.')
      .max(100_000_000)
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'No fields provided for update.',
  });

const saleItemInputSchema = z.object({
  serviceId: z.string().trim().min(1, 'Please select a service.'),
  unitPrice: z
    .number({ error: 'Unit price must be a valid number.' })
    .finite()
    .min(0, 'Unit price cannot be negative.')
    .max(100_000_000),
  quantity: z
    .number({ error: 'Quantity must be a whole number.' })
    .int('Quantity must be a whole number.')
    .min(1, 'Quantity must be at least 1.')
    .max(100_000, 'Quantity exceeds allowed limit.'),
});

const salePayloadSchema = z.object({
  saleDate: z
    .string()
    .trim()
    .refine(isValidIsoDate, 'Please choose a valid sale date (YYYY-MM-DD).'),
  status: z.enum(['Completed', 'Pending', 'Cancelled']),
  discountAmount: z
    .number({ error: 'Discount must be a valid number.' })
    .finite()
    .min(0, 'Discount cannot be negative.')
    .max(100_000_000)
    .default(0),
  notes: z.string().trim().max(600, 'Notes cannot exceed 600 characters.').optional().default(''),
  items: z
    .array(saleItemInputSchema)
    .min(1, 'Each sale must include at least one design service.')
    .max(50, 'A single sale cannot contain more than 50 line items.'),
  clientRequestId: z.string().trim().max(100).optional(),
});

function parseFiltersFromQuery(query: Request['query']): SaleFilters {
  const validPresets: DatePreset[] = ['all', 'today', 'week', 'month', 'year', 'custom'];
  const rawPreset = typeof query.preset === 'string' ? query.preset : 'all';
  const preset: DatePreset = validPresets.includes(rawPreset as DatePreset)
    ? (rawPreset as DatePreset)
    : 'all';

  const from = typeof query.from === 'string' && isValidIsoDate(query.from) ? query.from : undefined;
  const to = typeof query.to === 'string' && isValidIsoDate(query.to) ? query.to : undefined;
  const serviceId =
    typeof query.serviceId === 'string' && query.serviceId.trim() ? query.serviceId.trim() : 'all';

  const validStatuses = ['all', 'Completed', 'Pending', 'Cancelled'];
  const rawStatus = typeof query.status === 'string' ? query.status : 'all';
  const status = (validStatuses.includes(rawStatus) ? rawStatus : 'all') as SaleStatus | 'all';
  const search = typeof query.search === 'string' ? query.search.slice(0, 120) : '';

  return { preset, from, to, serviceId, status, search };
}

function formatSaleNumber(seq: number, saleDate: string): string {
  const year = saleDate.slice(0, 4);
  return `SAK-${year}-${String(seq).padStart(4, '0')}`;
}

function firstZodMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Invalid request data.';
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  // Basic security headers (compatible with iframe preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // ---------------------------------------------------------------------------
  // Public Auth Status & Sign-In Routes
  // ---------------------------------------------------------------------------
  app.get('/api/auth/status', (_req, res) => {
    res.json({
      ...getAuthState(),
      timezone: APP_TIMEZONE,
      today: getKarachiToday(),
    });
  });

  app.post('/api/auth/setup', async (req, res) => {
    if (getEnvOwnerCredentials()) {
      res.status(409).json({
        error: 'Owner credentials are already configured via environment variables.',
      });
      return;
    }

    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: firstZodMessage(parsed.error) });
      return;
    }

    try {
      const email = parsed.data.email.toLowerCase();
      const passwordHash = await hashPassword(parsed.data.password);

      await sakuraStore.mutate((db) => {
        if (db.owner) {
          throw new Error('ALREADY_CLAIMED');
        }
        db.owner = {
          email,
          passwordHash,
          createdAt: getKarachiTimestamp(),
        };
      });

      const token = createSession(email);
      res.status(201).json({
        token,
        user: { email, role: 'owner' as const },
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'ALREADY_CLAIMED') {
        res.status(409).json({ error: 'The owner account has already been configured.' });
        return;
      }
      console.error('Owner setup failed:', error);
      res.status(500).json({ error: 'Unable to complete owner setup. Please try again.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Too many sign-in attempts. Please wait a few minutes and try again.',
      });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: firstZodMessage(parsed.error) });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const password = parsed.data.password;

    const envCreds = getEnvOwnerCredentials();
    if (envCreds) {
      const emailMatches = safeEqualText(email, envCreds.email);
      const passMatches = safeEqualText(password, envCreds.password);
      if (!emailMatches || !passMatches) {
        res.status(401).json({ error: 'Invalid owner email or password.' });
        return;
      }
      clearRateLimit(clientIp);
      const token = createSession(envCreds.email);
      res.json({ token, user: { email: envCreds.email, role: 'owner' as const } });
      return;
    }

    const db = sakuraStore.getSnapshot();
    if (!db.owner) {
      res.status(409).json({
        error: 'No owner account exists yet. Please complete first-run setup.',
      });
      return;
    }

    const emailMatches = safeEqualText(email, db.owner.email);
    const passMatches = await verifyPassword(password, db.owner.passwordHash);
    if (!emailMatches || !passMatches) {
      res.status(401).json({ error: 'Invalid owner email or password.' });
      return;
    }

    clearRateLimit(clientIp);
    const token = createSession(db.owner.email);
    res.json({ token, user: { email: db.owner.email, role: 'owner' as const } });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.authToken) {
      sessions.delete(req.authToken);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({
      user: { email: req.ownerEmail, role: 'owner' as const },
      timezone: APP_TIMEZONE,
      today: getKarachiToday(),
    });
  });

  // ---------------------------------------------------------------------------
  // Protected Services Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/services', requireAuth, (_req, res) => {
    const db = sakuraStore.getSnapshot();
    const sorted = [...db.services].sort((a, b) => a.name.localeCompare(b.name));
    res.json({ services: sorted });
  });

  app.post('/api/services', requireAuth, async (req, res) => {
    const parsed = serviceCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: firstZodMessage(parsed.error) });
      return;
    }

    try {
      const now = getKarachiTimestamp();
      const created = await sakuraStore.mutate((db) => {
        const duplicate = db.services.find(
          (s) => s.name.toLowerCase() === parsed.data.name.toLowerCase(),
        );
        if (duplicate) {
          throw new Error('DUPLICATE_SERVICE');
        }
        const service: Service = {
          id: crypto.randomUUID(),
          name: parsed.data.name,
          description: parsed.data.description,
          currentPrice: roundPkr(parsed.data.currentPrice),
          isActive: parsed.data.isActive,
          createdAt: now,
          updatedAt: now,
        };
        db.services.push(service);
        return service;
      });
      res.status(201).json({ service: created });
    } catch (error) {
      if (error instanceof Error && error.message === 'DUPLICATE_SERVICE') {
        res.status(409).json({ error: 'A design service with that name already exists.' });
        return;
      }
      console.error('Failed to create service:', error);
      res.status(500).json({ error: 'Unable to save service. Please try again.' });
    }
  });

  app.put('/api/services/:id', requireAuth, async (req, res) => {
    const serviceId = String(req.params.id ?? '').trim();
    const parsed = serviceUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: firstZodMessage(parsed.error) });
      return;
    }

    try {
      const updated = await sakuraStore.mutate((db) => {
        const idx = db.services.findIndex((s) => s.id === serviceId);
        if (idx === -1) {
          throw new Error('NOT_FOUND');
        }
        if (parsed.data.name !== undefined) {
          const duplicate = db.services.find(
            (s) =>
              s.id !== serviceId &&
              s.name.toLowerCase() === parsed.data.name!.toLowerCase(),
          );
          if (duplicate) {
            throw new Error('DUPLICATE_SERVICE');
          }
        }
        const existing = db.services[idx];
        const next: Service = {
          ...existing,
          name: parsed.data.name ?? existing.name,
          description: parsed.data.description ?? existing.description,
          currentPrice:
            parsed.data.currentPrice !== undefined
              ? roundPkr(parsed.data.currentPrice)
              : existing.currentPrice,
          isActive: parsed.data.isActive ?? existing.isActive,
          updatedAt: getKarachiTimestamp(),
        };
        // Note: historical saleItems snapshots are intentionally untouched.
        db.services[idx] = next;
        return next;
      });
      res.json({ service: updated });
    } catch (error) {
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Service not found.' });
        return;
      }
      if (error instanceof Error && error.message === 'DUPLICATE_SERVICE') {
        res.status(409).json({ error: 'Another service already uses that name.' });
        return;
      }
      console.error('Failed to update service:', error);
      res.status(500).json({ error: 'Unable to update service. Please try again.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Protected Sales Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/sales', requireAuth, (req, res) => {
    const db = sakuraStore.getSnapshot();
    const hydrated = sakuraStore.hydrateSales(db);
    const filters = parseFiltersFromQuery(req.query);
    const filtered = filterSales(hydrated, filters).sort(
      (a, b) => b.saleDate.localeCompare(a.saleDate) || b.createdAt.localeCompare(a.createdAt),
    );
    res.json({ sales: filtered });
  });

  app.post('/api/sales', requireAuth, async (req, res) => {
    const parsed = salePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: firstZodMessage(parsed.error) });
      return;
    }

    try {
      const result = await sakuraStore.mutate((db) => {
        // Prevent accidental duplicate submissions via idempotency token
        if (parsed.data.clientRequestId) {
          const existing = db.sales.find(
            (s) => s.clientRequestId === parsed.data.clientRequestId,
          );
          if (existing) {
            const items = db.saleItems.filter((i) => i.saleId === existing.id);
            return { sale: { ...existing, items } as Sale, duplicate: true };
          }
        }

        const serviceById = new Map(db.services.map((s) => [s.id, s]));
        for (const line of parsed.data.items) {
          const svc = serviceById.get(line.serviceId);
          if (!svc) {
            throw new Error('SERVICE_NOT_FOUND');
          }
          if (!svc.isActive) {
            throw new Error(`INACTIVE_SERVICE:${svc.name}`);
          }
        }

        const totals = calculateSaleTotals(
          parsed.data.items.map((item) => ({
            unitPrice: item.unitPrice,
            quantity: item.quantity,
          })),
          parsed.data.discountAmount,
        );

        const now = getKarachiTimestamp();
        const saleId = crypto.randomUUID();
        const seq = db.nextSaleSequence;
        db.nextSaleSequence += 1;

        const saleRecord: Omit<Sale, 'items'> = {
          id: saleId,
          saleNumber: formatSaleNumber(seq, parsed.data.saleDate),
          saleDate: parsed.data.saleDate,
          status: parsed.data.status,
          subtotalAmount: totals.subtotalAmount,
          discountAmount: totals.discountAmount,
          totalAmount: totals.totalAmount,
          notes: parsed.data.notes,
          clientRequestId: parsed.data.clientRequestId,
          createdAt: now,
          updatedAt: now,
        };

        const items: SaleItem[] = parsed.data.items.map((line, index) => {
          const svc = serviceById.get(line.serviceId)!;
          return {
            id: crypto.randomUUID(),
            saleId,
            serviceId: svc.id,
            serviceNameSnapshot: svc.name,
            unitPrice: roundPkr(line.unitPrice),
            quantity: line.quantity,
            lineTotal: totals.lineTotals[index],
          };
        });

        db.sales.push(saleRecord);
        db.saleItems.push(...items);
        return { sale: { ...saleRecord, items } as Sale, duplicate: false };
      });

      res.status(result.duplicate ? 200 : 201).json({
        sale: result.sale,
        duplicatePrevented: result.duplicate,
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'SERVICE_NOT_FOUND') {
        res.status(400).json({ error: 'One or more selected services no longer exist.' });
        return;
      }
      if (error instanceof Error && error.message.startsWith('INACTIVE_SERVICE:')) {
        const name = error.message.slice('INACTIVE_SERVICE:'.length);
        res.status(400).json({
          error: `"${name}" is inactive and cannot be added to a new sale.`,
        });
        return;
      }
      if (error instanceof Error && error.message.includes('Discount')) {
        res.status(400).json({ error: error.message });
        return;
      }
      console.error('Failed to record sale:', error);
      res.status(500).json({ error: 'Unable to record sale. Please try again.' });
    }
  });

  app.put('/api/sales/:id', requireAuth, async (req, res) => {
    const saleId = String(req.params.id ?? '').trim();
    const parsed = salePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: firstZodMessage(parsed.error) });
      return;
    }

    try {
      const updated = await sakuraStore.mutate((db) => {
        const idx = db.sales.findIndex((s) => s.id === saleId);
        if (idx === -1) {
          throw new Error('NOT_FOUND');
        }

        const existingSale = db.sales[idx];
        const existingItemsByService = new Map<string, SaleItem>();
        for (const oldItem of db.saleItems) {
          if (oldItem.saleId === saleId) {
            existingItemsByService.set(oldItem.serviceId, oldItem);
          }
        }
        const serviceById = new Map(db.services.map((s) => [s.id, s]));

        for (const line of parsed.data.items) {
          const svc = serviceById.get(line.serviceId);
          const wasOnSale = existingItemsByService.has(line.serviceId);
          if (!svc && !wasOnSale) {
            throw new Error('SERVICE_NOT_FOUND');
          }
          if (svc && !svc.isActive && !wasOnSale) {
            throw new Error(`INACTIVE_SERVICE:${svc.name}`);
          }
        }

        const totals = calculateSaleTotals(
          parsed.data.items.map((item) => ({
            unitPrice: item.unitPrice,
            quantity: item.quantity,
          })),
          parsed.data.discountAmount,
        );

        const updatedSale: Omit<Sale, 'items'> = {
          ...existingSale,
          saleDate: parsed.data.saleDate,
          status: parsed.data.status,
          subtotalAmount: totals.subtotalAmount,
          discountAmount: totals.discountAmount,
          totalAmount: totals.totalAmount,
          notes: parsed.data.notes,
          updatedAt: getKarachiTimestamp(),
        };

        const newItems: SaleItem[] = parsed.data.items.map((line, index) => {
          const oldItem = existingItemsByService.get(line.serviceId);
          const svc = serviceById.get(line.serviceId);
          // Preserve historical snapshot name if line existed on this sale
          const snapshotName = oldItem ? oldItem.serviceNameSnapshot : svc!.name;
          return {
            id: crypto.randomUUID(),
            saleId,
            serviceId: line.serviceId,
            serviceNameSnapshot: snapshotName,
            unitPrice: roundPkr(line.unitPrice),
            quantity: line.quantity,
            lineTotal: totals.lineTotals[index],
          };
        });

        db.sales[idx] = updatedSale;
        db.saleItems = db.saleItems.filter((i) => i.saleId !== saleId);
        db.saleItems.push(...newItems);

        return { ...updatedSale, items: newItems } as Sale;
      });

      res.json({ sale: updated });
    } catch (error) {
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Sale record not found.' });
        return;
      }
      if (error instanceof Error && error.message === 'SERVICE_NOT_FOUND') {
        res.status(400).json({ error: 'One or more selected services do not exist.' });
        return;
      }
      if (error instanceof Error && error.message.startsWith('INACTIVE_SERVICE:')) {
        const name = error.message.slice('INACTIVE_SERVICE:'.length);
        res.status(400).json({
          error: `"${name}" is inactive and cannot be newly added to this sale.`,
        });
        return;
      }
      if (error instanceof Error && error.message.includes('Discount')) {
        res.status(400).json({ error: error.message });
        return;
      }
      console.error('Failed to update sale:', error);
      res.status(500).json({ error: 'Unable to update sale. Please try again.' });
    }
  });

  app.delete('/api/sales/:id', requireAuth, async (req, res) => {
    const saleId = String(req.params.id ?? '').trim();
    try {
      await sakuraStore.mutate((db) => {
        const idx = db.sales.findIndex((s) => s.id === saleId);
        if (idx === -1) {
          throw new Error('NOT_FOUND');
        }
        db.sales.splice(idx, 1);
        db.saleItems = db.saleItems.filter((i) => i.saleId !== saleId);
      });
      res.json({ ok: true });
    } catch (error) {
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Sale record not found.' });
        return;
      }
      console.error('Failed to delete sale:', error);
      res.status(500).json({ error: 'Unable to delete sale. Please try again.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Protected Analytics, Export & Backup Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/analytics', requireAuth, (req, res) => {
    const db = sakuraStore.getSnapshot();
    const hydrated = sakuraStore.hydrateSales(db);
    const filters = parseFiltersFromQuery(req.query);
    const analytics = buildAnalytics(hydrated, db.services, filters);
    res.json(analytics);
  });

  app.get('/api/sales/export', requireAuth, (req, res) => {
    const db = sakuraStore.getSnapshot();
    const hydrated = sakuraStore.hydrateSales(db);
    const filters = parseFiltersFromQuery(req.query);
    const filtered = filterSales(hydrated, filters);
    const csv = buildSalesCsv(filtered);
    const stamp = getKarachiToday();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="sakura-sales-${stamp}.csv"`);
    res.send(`\uFEFF${csv}`);
  });

  app.get('/api/reports/export', requireAuth, (req, res) => {
    const db = sakuraStore.getSnapshot();
    const hydrated = sakuraStore.hydrateSales(db);
    const filters = parseFiltersFromQuery(req.query);
    const analytics = buildAnalytics(hydrated, db.services, filters);
    const csv = buildReportCsv(analytics);
    const stamp = getKarachiToday();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="sakura-report-${stamp}.csv"`);
    res.send(`\uFEFF${csv}`);
  });

  app.get('/api/backup', requireAuth, (_req, res) => {
    const db = sakuraStore.getSnapshot();
    const stamp = getKarachiToday();
    const safeBackup = {
      exportedAt: getKarachiTimestamp(),
      timezone: APP_TIMEZONE,
      business: 'Sakura Design Agency',
      services: db.services,
      sales: db.sales,
      saleItems: db.saleItems,
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="sakura-backup-${stamp}.json"`);
    res.send(JSON.stringify(safeBackup, null, 2));
  });

  // Unknown API routes return JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // ---------------------------------------------------------------------------
  // Frontend Serving (Vite in dev, dist/ in production)
  // ---------------------------------------------------------------------------
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: __dirname,
      configFile: path.resolve(__dirname, 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sakura Design Agency running on http://localhost:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
