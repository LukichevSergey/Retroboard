const config = require('./config');

// Если условие ложно — выбрасываем понятную ошибку.
// Её текст уйдёт клиенту в ответе {ok:false, error}.
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function checkText(value, name, max) {
  assert(typeof value === 'string', name + ': ожидалась строка');
  assert(value.trim().length > 0, name + ': пустой текст');
  assert(value.length <= (max || config.maxTextLength), name + ': слишком длинный текст');
}

function checkId(value, name) {
  assert(typeof value === 'string' && value.length > 0 && value.length <= 100,
    name + ': некорректный id');
}

function isAdmin(adminToken) {
  // Если токен на сервере не задан — админские действия разрешены всем
  // (то же поведение, что сейчас). На рабочем сервере токен задать обязательно.
  if (!config.adminToken) return true;
  return adminToken === config.adminToken;
}

// Владелец элемента или админ.
function checkOwner(ownerId, userId, adminToken, action) {
  if (config.adminToken && isAdmin(adminToken)) return;
  assert(!ownerId || ownerId === userId, 'Нельзя ' + action + ' чужой элемент');
}

module.exports = { assert, checkText, checkId, isAdmin, checkOwner };
