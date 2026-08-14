const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('../config');

// Папка для файла базы может не существовать — создаём.
fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

const db = new Database(config.dbPath);

// WAL — режим, при котором чтение не блокируется записью. Обязателен.
db.pragma('journal_mode = WAL');
// Включаем каскадное удаление (в SQLite по умолчанию ВЫКЛЮЧЕНО).
db.pragma('foreign_keys = ON');
// Если база занята другим запросом — ждём до 5 секунд, а не падаем сразу.
db.pragma('busy_timeout = 5000');
// Компромисс скорость/надёжность, для WAL это безопасно.
db.pragma('synchronous = NORMAL');

// Создаём таблицы, если их ещё нет.
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

console.log('База данных: ' + config.dbPath);

module.exports = { db };
