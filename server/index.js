const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const config = require('./config');
require('./db/connection');
const registerSockets = require('./sockets');

const app = express();

// Проверка "жив ли сервер". Её используют Docker и мониторинг.
app.get('/healthz', (req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});

// Отдаём сайт. ВАЖНО: только index.html, css/ и js/ — по отдельности.
// Нельзя раздавать весь корень проекта целиком: тогда наружу утекут
// папка server/ (исходники), data/retro.db (вся база!) и файл .env с токеном.
app.get(['/', '/index.html'], (req, res) => {
  res.sendFile(path.join(config.staticDir, 'index.html'));
});
app.use('/css', express.static(path.join(config.staticDir, 'css')));
app.use('/js', express.static(path.join(config.staticDir, 'js')));

const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1e6, // 1 МБ, больше нам не нужно — защита от мусора
});

registerSockets(io);

server.listen(config.port, () => {
  console.log('RetroBoard слушает порт ' + config.port);
});

// Аккуратное завершение по команде системы или Ctrl+C
function shutdown() {
  console.log('Останавливаюсь...');
  io.close();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
