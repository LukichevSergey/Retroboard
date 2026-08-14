// Все настройки в одном месте. Читаются из переменных окружения,
// если их нет — берутся значения по умолчанию.
require('dotenv').config();
const path = require('path');

// Корень проекта — папка на уровень выше, там лежит index.html
const ROOT = path.resolve(__dirname, '..');

module.exports = {
  port: Number(process.env.PORT) || 3000,
  dbPath: process.env.DB_PATH || path.join(ROOT, 'data', 'retro.db'),
  staticDir: process.env.STATIC_DIR || ROOT,
  // Если пусто — удалять доски может кто угодно (как сейчас).
  // На рабочем сервере задать обязательно.
  adminToken: process.env.ADMIN_TOKEN || '',
  maxTextLength: 5000,
};
