-- Схема базы. Выполняется при каждом старте сервера.
-- Все CREATE с IF NOT EXISTS, поэтому повторный запуск безопасен.

CREATE TABLE IF NOT EXISTS boards (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  created_at  INTEGER NOT NULL          -- миллисекунды, как Date.now()
);

-- Колонки в Firestore лежали массивом внутри доски. В базе держим таблицей:
-- иначе переименование одной колонки перезаписывало бы всю доску целиком.
-- Клиенту при этом всё равно отдаём привычный массив board.cols.
CREATE TABLE IF NOT EXISTS columns (
  id        TEXT PRIMARY KEY,
  board_id  TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  label     TEXT NOT NULL,
  scheme    INTEGER NOT NULL DEFAULT 0, -- это поле "s" в старом формате
  position  INTEGER NOT NULL            -- порядок колонок слева направо
);
CREATE INDEX IF NOT EXISTS idx_columns_board ON columns(board_id, position);

CREATE TABLE IF NOT EXISTS cards (
  id          TEXT PRIMARY KEY,
  board_id    TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  column_id   TEXT NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  color       TEXT,                     -- NULL = цвет по умолчанию
  owner_id    TEXT,
  created_at  INTEGER NOT NULL,         -- он же порядок сортировки
  modified_at INTEGER NOT NULL
);
-- board_id дублирует связь через column_id намеренно: почти все запросы —
-- "дай все карточки доски", без этого поля был бы лишний JOIN.
CREATE INDEX IF NOT EXISTS idx_cards_board  ON cards(board_id);
CREATE INDEX IF NOT EXISTS idx_cards_column ON cards(column_id, created_at);

CREATE TABLE IF NOT EXISTS comments (
  id          TEXT PRIMARY KEY,
  card_id     TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  owner_id    TEXT,
  created_at  INTEGER NOT NULL,
  modified_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_card ON comments(card_id, created_at);

-- Одна строка = один человек поставил одну реакцию на одну карточку.
-- Первичный ключ сам не даст поставить одну реакцию дважды.
CREATE TABLE IF NOT EXISTS reactions (
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  emoji   TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (card_id, emoji, user_id)
);

-- Замена коллекции global: таймер и баг-ноут. Значение — строка JSON.
CREATE TABLE IF NOT EXISTS globals (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
