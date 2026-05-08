const { Pool } = require("pg");

function sslOption() {
  if (process.env.DB_SSL === "true" || process.env.PGSSLMODE === "require") {
    return { rejectUnauthorized: false };
  }
  if (
    process.env.DATABASE_URL &&
    !/localhost|127\.0\.0\.1/i.test(process.env.DATABASE_URL)
  ) {
    return { rejectUnauthorized: false };
  }
  return false;
}

const databaseUrl = process.env.DATABASE_URL;

const pool = databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      ssl: sslOption(),
    })
  : new Pool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 5432),
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ssl:
        process.env.DB_SSL === "true"
          ? { rejectUnauthorized: false }
          : false,
    });

module.exports = pool;
