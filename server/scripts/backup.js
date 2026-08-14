// Правильный способ копировать SQLite. Обычный cp во время работы
// может дать битый файл, потому что часть данных лежит в WAL.
const fs = require('fs');
const path = require('path');
const { db } = require('../db/connection');
const config = require('../config');

const KEEP = 30; // сколько копий хранить

const dir = path.join(path.dirname(config.dbPath), 'backups');
fs.mkdirSync(dir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
const target = path.join(dir, 'retro-' + stamp + '.db');

db.backup(target)
  .then(() => {
    console.log('Копия создана: ' + target);
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.db')).sort();
    while (files.length > KEEP) {
      const old = files.shift();
      fs.unlinkSync(path.join(dir, old));
      console.log('Удалена старая копия: ' + old);
    }
    process.exit(0);
  })
  .catch(err => {
    console.error('Копия НЕ создана:', err.message);
    process.exit(1);
  });
