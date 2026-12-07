import 'dotenv/config';
import pg from 'pg';

// NUMERIC -> number, DATE -> 'YYYY-MM-DD' (evita fuso horário)
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, (v) => Number(v));

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
