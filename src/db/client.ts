import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL environment variable is not set');
}

// Optional pool tuning. Defaults match pg's defaults except
// connectionTimeoutMillis, which pg leaves at 0 (wait forever) and we cap so a
// dead database fails requests fast instead of hanging them indefinitely.
const poolMax = Math.max(
  1,
  parseInt(process.env.PGPOOL_MAX_CONNECTIONS ?? '', 10) || 10
);
const connectionTimeoutMs = Math.max(
  0,
  parseInt(process.env.PGPOOL_CONNECTION_TIMEOUT_MS ?? '', 10) || 10000
);
const idleTimeoutMs = Math.max(
  0,
  parseInt(process.env.PGPOOL_IDLE_TIMEOUT_MS ?? '', 10) || 10000
);
const schema = process.env.DB_SCHEMA || 'public';

// The resolved, clamped pool settings used by this process's client. Exported
// additively so diagnostics and smoke tests can assert the effective values
// without re-deriving the env parsing above.
export const DB_POOL_CONFIG = {
  poolMax,
  connectionTimeoutMs,
  idleTimeoutMs,
  schema,
} as const;

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// The adapter is passed a pg pool config, so it owns the pool lifecycle and
// closes it on prisma.$disconnect(). The driver adapter only learns the schema
// from PrismaPgOptions.schema; a ?schema= query param in DATABASE_URL is ignored.
function createPrismaClient(): PrismaClient {
  const adapter = new PrismaPg(
    {
      connectionString,
      max: poolMax,
      connectionTimeoutMillis: connectionTimeoutMs,
      idleTimeoutMillis: idleTimeoutMs,
      application_name: 'notestobook',
    },
    {
      schema,
      onPoolError: (error) => {
        console.error('PostgreSQL pool error', { error: error.message });
      },
    }
  );
  return new PrismaClient({ adapter });
}

// One shared client per process. The globalThis cache survives Next.js dev
// hot-reloads so repeated module evaluations reuse the same pool instead of
// opening a new one.
export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
