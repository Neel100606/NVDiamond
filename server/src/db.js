import pg from 'pg';

// Connection string. Defaults to the Docker container from docker-compose.yml.
export const DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgres://nvdiamond:nvdiamond_dev@localhost:5432/nvdiamond';

// Return DATE columns as plain "YYYY-MM-DD" strings instead of JS Dates,
// so a date does not shift by the timezone offset.
pg.types.setTypeParser(1082, (value) => value);

// Hosted databases (such as Neon) need SSL. Set DATABASE_SSL=true on the host.
export const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
});

// Run a function inside a transaction. Rolls back on any error.
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
