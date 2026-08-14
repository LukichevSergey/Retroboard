// Имя комнаты для доски. Вынесено отдельно, чтобы не разъехалось.
function roomOf(boardId) {
  return 'board:' + boardId;
}
module.exports = { roomOf };
