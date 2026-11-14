import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(__dirname, 'schema.sql');

/** 全局唯一的数据库连接（SQLite 单写多读，进程内共享） */
let db = null;

export function openDb(dbPath = config.dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const instance = new DatabaseSync(dbPath);
  instance.exec(fs.readFileSync(schemaPath, 'utf8'));
  return instance;
}

export function getDb() {
  if (!db) db = openDb();
  return db;
}

/** 测试或重置场景下注入独立连接 */
export function setDb(instance) {
  if (db && db !== instance) {
    try { db.close(); } catch { /* ignore */ }
  }
  db = instance;
  return db;
}

export function closeDb() {
  if (db) {
    try { db.close(); } catch { /* ignore */ }
    db = null;
  }
}

/** ---------------------------------------------------------------- 小工具 */

export const now = () => new Date().toISOString();

export function parseJson(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function toJson(value) {
  return JSON.stringify(value ?? null);
}

/** 把 sqlite 返回的行对象转换为普通对象（去掉 null 原型） */
export function plain(row) {
  return row ? { ...row } : row;
}

export function plainAll(rows) {
  return rows.map((r) => ({ ...r }));
}

/** 事务封装：node:sqlite 无内置事务 API，使用显式 BEGIN/COMMIT */
export function transaction(fn, instance = getDb()) {
  instance.exec('BEGIN');
  try {
    const result = fn(instance);
    instance.exec('COMMIT');
    return result;
  } catch (err) {
    try { instance.exec('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  }
}
