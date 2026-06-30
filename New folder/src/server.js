const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const { startBot, stopBot, getBotStatus, toggleBehavior, sendChatMessage, isBotRunning } = require('./bot');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const CONFIG_PATH = path.join(__dirname, '..', 'config.json');

app.use(express.static(path.join(__dirname, '..', 'public')));
app.use(express.json());

// Load saved configuration on startup
let botConfig = {
  host: '',
  port: 25565,
  username: 'MinecraftBot',
  version: '1.21.11',
  authType: 'offline',
  autoAuth: true,
  password: 'BotPassword123',
  behaviors: {
    fightMobs: false,
    randomMove: false,
    autoEat: true
  },
  autoStart: false
};

if (fs.existsSync(CONFIG_PATH)) {
  try {
    const rawData = fs.readFileSync(CONFIG_PATH, 'utf8');
    botConfig = { ...botConfig, ...JSON.parse(rawData) };
    console.log('[Server] Configuration loaded from config.json');
  } catch (err) {
    console.error('[Server] Error reading config.json:', err);
  }
}

// Save configuration helper
function saveConfig() {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(botConfig, null, 2), 'utf8');
    console.log('[Server] Configuration saved.');
  } catch (err) {
    console.error('[Server] Error saving config.json:', err);
  }
}

// Socket.io Real-time communications
io.on('connection', (socket) => {
  console.log(`[Socket] Client connected: ${socket.id}`);

  // Send current configuration and bot status immediately to new client
  socket.emit('init', {
    config: botConfig,
    status: getBotStatus()
  });

  // Client commands
  socket.on('start-bot', (newConfig) => {
    console.log('[Socket] Start bot command received');
    botConfig = { ...botConfig, ...newConfig, autoStart: true };
    saveConfig();

    startBot(botConfig, io, (logMsg) => {
      io.emit('log', logMsg);
    }, (chatMsg) => {
      io.emit('chat', chatMsg);
    }, (statusUpdate) => {
      io.emit('status-update', statusUpdate);
    });
  });

  socket.on('stop-bot', () => {
    console.log('[Socket] Stop bot command received');
    botConfig.autoStart = false;
    saveConfig();
    stopBot();
  });

  socket.on('toggle-behavior', ({ behavior, value }) => {
    console.log(`[Socket] Toggle behavior: ${behavior} = ${value}`);
    if (botConfig.behaviors[behavior] !== undefined) {
      botConfig.behaviors[behavior] = value;
      saveConfig();
      toggleBehavior(behavior, value);
    }
  });

  socket.on('send-chat', (message) => {
    sendChatMessage(message);
  });

  socket.on('disconnect', () => {
    console.log(`[Socket] Client disconnected: ${socket.id}`);
  });
});

// Auto-start bot on server start if autoStart is true
server.listen(PORT, () => {
  console.log(`[Server] Dashboard running on port ${PORT}`);
  
  if (botConfig.autoStart && botConfig.host) {
    console.log('[Server] Auto-starting bot as per config...');
    startBot(botConfig, io, (logMsg) => {
      io.emit('log', logMsg);
    }, (chatMsg) => {
      io.emit('chat', chatMsg);
    }, (statusUpdate) => {
      io.emit('status-update', statusUpdate);
    });
  }
});
