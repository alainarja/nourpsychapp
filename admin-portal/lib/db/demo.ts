// Name of the demo database (see lib/db/client.ts). Kept free of imports so email and code
// helpers can check it without pulling in the connection code.
import type { Db } from 'mongodb';

export const DEMO_DB_NAME = `${process.env.MONGODB_DB ?? 'shiftandthrive'}_demo`;

// True for the demo database: email is never sent from it and sign-in codes are always the dev code.
export const isDemoDb = (db: Db) => db.databaseName === DEMO_DB_NAME;
