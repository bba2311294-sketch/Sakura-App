import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Sale, SaleItem, Service } from '../src/types/domain.ts';

export interface OwnerRecord {
  email: string;
  passwordHash: string; // scrypt salt:hex
  createdAt: string;
}

export interface PersistedDatabase {
  version: number;
  owner: OwnerRecord | null;
  services: Service[];
  sales: Array<Omit<Sale, 'items'>>;
  saleItems: SaleItem[];
  nextSaleSequence: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'sakura-store.json');

function createEmptyDb(): PersistedDatabase {
  return {
    version: 1,
    owner: null,
    services: [],
    sales: [],
    saleItems: [],
    nextSaleSequence: 1,
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) {
      resolve(false);
      return;
    }
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        resolve(false);
        return;
      }
      const keyBuf = Buffer.from(keyHex, 'hex');
      if (keyBuf.length !== derivedKey.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(keyBuf, derivedKey));
    });
  });
}

export function safeEqualText(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

class SakuraStore {
  private cache: PersistedDatabase | null = null;
  private writeChain: Promise<void> = Promise.resolve();

  private loadFromDisk(): PersistedDatabase {
    ensureDataDir();
    if (!fs.existsSync(DB_FILE)) {
      const empty = createEmptyDb();
      this.writeAtomicSync(empty);
      return empty;
    }
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
      return {
        version: 1,
        owner: parsed.owner ?? null,
        services: Array.isArray(parsed.services) ? parsed.services : [],
        sales: Array.isArray(parsed.sales) ? parsed.sales : [],
        saleItems: Array.isArray(parsed.saleItems) ? parsed.saleItems : [],
        nextSaleSequence:
          typeof parsed.nextSaleSequence === 'number' && parsed.nextSaleSequence >= 1
            ? Math.floor(parsed.nextSaleSequence)
            : 1,
      };
    } catch (error) {
      console.error('Failed to read store file; backing up corrupted file:', error);
      const backupPath = `${DB_FILE}.corrupt.${Date.now()}`;
      try {
        fs.copyFileSync(DB_FILE, backupPath);
      } catch {
        // Ignore backup error
      }
      const fresh = createEmptyDb();
      this.writeAtomicSync(fresh);
      return fresh;
    }
  }

  private writeAtomicSync(db: PersistedDatabase): void {
    ensureDataDir();
    const tmpFile = `${DB_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), { encoding: 'utf-8', mode: 0o600 });
    fs.renameSync(tmpFile, DB_FILE);
  }

  public getSnapshot(): PersistedDatabase {
    if (!this.cache) {
      this.cache = this.loadFromDisk();
    }
    return structuredClone(this.cache);
  }

  public async mutate<T>(mutator: (db: PersistedDatabase) => T | Promise<T>): Promise<T> {
    let result!: T;
    let thrownError: unknown = null;
    let hasError = false;

    const run = async () => {
      if (!this.cache) {
        this.cache = this.loadFromDisk();
      }
      const working = structuredClone(this.cache);
      try {
        result = await mutator(working);
        this.writeAtomicSync(working);
        this.cache = working;
      } catch (err) {
        hasError = true;
        thrownError = err;
      }
    };

    const next = this.writeChain.then(run, run);
    this.writeChain = next.catch(() => {});
    await next;

    if (hasError) {
      throw thrownError;
    }
    return result;
  }

  public hydrateSales(db: PersistedDatabase): Sale[] {
    const itemsBySale = new Map<string, SaleItem[]>();
    for (const item of db.saleItems) {
      const list = itemsBySale.get(item.saleId);
      if (list) {
        list.push(item);
      } else {
        itemsBySale.set(item.saleId, [item]);
      }
    }
    return db.sales.map((sale) => ({
      ...sale,
      items: itemsBySale.get(sale.id) ?? [],
    }));
  }
}

export const sakuraStore = new SakuraStore();
