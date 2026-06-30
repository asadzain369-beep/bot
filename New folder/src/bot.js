const mineflayer = require('mineflayer');
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder');
const GoalXZ = goals.GoalXZ;
const GoalFollow = goals.GoalFollow;

let bot = null;
let reconnectTimeout = null;
let botConfigRef = null;
let ioRef = null;
let isConnected = false;

// Callbacks
let onLogCallback = null;
let onChatCallback = null;
let onStatusCallback = null;

// Bot behavior states
let fightInterval = null;
let randomMoveInterval = null;
let effectsInterval = null;
let authCheckTimeout = null;

// Auth states
let authAttempted = false;

const HOSTILE_MOBS = new Set([
  'zombie', 'skeleton', 'spider', 'creeper', 'slime', 'enderman', 'witch', 
  'phantom', 'blaze', 'ghast', 'wither_skeleton', 'hoglin', 'piglin_brute', 
  'zombified_piglin', 'drowned', 'husk', 'stray', 'cave_spider', 'silverfish', 
  'magma_cube', 'ravager', 'pillager', 'evoker', 'vindicator', 'guardian', 
  'elder_guardian', 'shulker', 'endermite', 'zombie_villager'
]);

function log(message) {
  console.log(`[Bot] ${message}`);
  if (onLogCallback) {
    onLogCallback({ timestamp: new Date().toLocaleTimeString(), text: message });
  }
}

function updateStatus() {
  if (!onStatusCallback) return;

  if (!bot || !isConnected) {
    onStatusCallback({
      online: false,
      connecting: reconnectTimeout !== null,
      username: botConfigRef ? botConfigRef.username : 'Offline',
      health: 0,
      food: 0,
      coordinates: { x: 0, y: 0, z: 0 },
      effects: [],
      currentTask: 'Disconnected'
    });
    return;
  }

  // Get active effects list
  const activeEffects = [];
  if (bot.effects) {
    for (const [id, effect] of Object.entries(bot.effects)) {
      // Map effect ID to friendly name if possible (or just clean up)
      const name = effect.name ? effect.name.replace('minecraft:', '').replace('_', ' ') : `Effect #${id}`;
      const capitalized = name.charAt(0).toUpperCase() + name.slice(1);
      activeEffects.push({
        name: capitalized,
        amplifier: effect.amplifier,
        duration: Math.round(effect.duration / 20) // Convert ticks to seconds
      });
    }
  }

  // Determine current task description
  let currentTask = 'Idle';
  if (botConfigRef.behaviors.fightMobs && botConfigRef.behaviors.randomMove) {
    currentTask = 'Patrolling & Hunting';
  } else if (botConfigRef.behaviors.fightMobs) {
    currentTask = 'Defending (Hunting Mobs)';
  } else if (botConfigRef.behaviors.randomMove) {
    currentTask = 'Exploring (Random Walking)';
  }

  onStatusCallback({
    online: true,
    connecting: false,
    username: bot.username || botConfigRef.username,
    health: bot.health ? Math.round(bot.health) : 20,
    food: bot.food ? Math.round(bot.food) : 20,
    coordinates: bot.entity?.position ? {
      x: Math.round(bot.entity.position.x),
      y: Math.round(bot.entity.position.y),
      z: Math.round(bot.entity.position.z)
    } : { x: 0, y: 0, z: 0 },
    effects: activeEffects,
    currentTask: currentTask
  });
}

function startBot(config, io, onLog, onChat, onStatus) {
  botConfigRef = config;
  ioRef = io;
  onLogCallback = onLog;
  onChatCallback = onChat;
  onStatusCallback = onStatus;

  // Clear existing reconnect timers
  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }

  // If bot is already running, disconnect first
  if (bot) {
    stopBot();
  }

  connectBot();
}

function connectBot() {
  if (!botConfigRef) return;

  log(`Connecting to ${botConfigRef.host}:${botConfigRef.port || 25565} as "${botConfigRef.username}" (Version: ${botConfigRef.version || 'auto'})...`);
  
  const options = {
    host: botConfigRef.host,
    port: parseInt(botConfigRef.port) || 25565,
    username: botConfigRef.username,
    version: botConfigRef.version || false,
    auth: botConfigRef.authType === 'microsoft' ? 'microsoft' : 'offline'
  };

  try {
    bot = mineflayer.createBot(options);
    isConnected = false;
    authAttempted = false;
    updateStatus();
    
    // Load plugins
    bot.loadPlugin(pathfinder);

    setupEventHandlers();
  } catch (err) {
    log(`Initialization error: ${err.message}`);
    scheduleReconnect();
  }
}

function setupEventHandlers() {
  bot.once('spawn', () => {
    isConnected = true;
    log(`Spawned in-game at: [${Math.round(bot.entity.position.x)}, ${Math.round(bot.entity.position.y)}, ${Math.round(bot.entity.position.z)}]`);
    updateStatus();

    // Configure pathfinder movements
    const defaultMovements = new Movements(bot);
    defaultMovements.canDig = false; // Prevent bot from breaking random blocks
    bot.pathfinder.setMovements(defaultMovements);

    // Proactive Auto-Login/Register trigger
    if (botConfigRef.autoAuth && botConfigRef.password) {
      authCheckTimeout = setTimeout(() => {
        if (!authAttempted) {
          log('Proactively sending login command...');
          bot.chat(`/login ${botConfigRef.password}`);
          authAttempted = true;
        }
      }, 1500); // Wait 1.5s after spawn to run login proactively
    }

    // Start behaviors loops
    startBehaviors();
  });

  bot.on('message', (message) => {
    const rawText = message.toString().trim();
    if (rawText === '') return;

    // Send chat logs to the UI
    if (onChatCallback) {
      onChatCallback({
        timestamp: new Date().toLocaleTimeString(),
        text: rawText
      });
    }

    // Check for Login/Register commands request in chat
    if (botConfigRef.autoAuth && botConfigRef.password && !authAttempted) {
      const lowerText = rawText.toLowerCase();
      if (lowerText.includes('/register') || (lowerText.includes('register') && (lowerText.includes('password') || lowerText.includes('confirm')))) {
        log('Auth pattern matched: Registering...');
        bot.chat(`/register ${botConfigRef.password} ${botConfigRef.password}`);
        authAttempted = true;
      } else if (lowerText.includes('/login') || (lowerText.includes('login') && lowerText.includes('password'))) {
        log('Auth pattern matched: Logging in...');
        bot.chat(`/login ${botConfigRef.password}`);
        authAttempted = true;
      }
    }
  });

  bot.on('death', () => {
    log('The bot has died. Respawning in 2 seconds...');
    bot.pathfinder.setGoal(null); // Clear goal
    setTimeout(() => {
      if (bot && bot.isAlive === false) {
        bot.respawn();
      }
    }, 2000);
  });

  bot.on('health', () => {
    updateStatus();
    // Auto-eat if enabled
    if (botConfigRef.behaviors.autoEat && bot.food < 15) {
      autoEatItem();
    }
  });

  bot.on('kicked', (reason) => {
    log(`Kicked from server. Reason: ${reason}`);
    handleDisconnect();
  });

  bot.on('end', () => {
    log('Connection ended.');
    handleDisconnect();
  });

  bot.on('error', (err) => {
    log(`Socket error: ${err.message}`);
    // Will be followed by 'end' or we reconnect
  });
}

function handleDisconnect() {
  isConnected = false;
  authAttempted = false;
  cleanupBehaviors();
  updateStatus();

  // If user wants bot to run, trigger automatic reconnection
  if (botConfigRef && botConfigRef.autoStart) {
    scheduleReconnect();
  }
}

function scheduleReconnect() {
  if (reconnectTimeout) return; // Already scheduling

  log('Connection lost or failed. Attempting to reconnect in 10 seconds...');
  reconnectTimeout = setTimeout(() => {
    reconnectTimeout = null;
    connectBot();
  }, 10000); // 10 seconds delay
}

function stopBot() {
  log('Stopping bot and removing auto-start...');
  if (botConfigRef) {
    botConfigRef.autoStart = false;
  }
  
  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }

  cleanupBehaviors();

  if (bot) {
    bot.quit();
    bot = null;
  }
  
  isConnected = false;
  authAttempted = false;
  updateStatus();
}

function startBehaviors() {
  cleanupBehaviors();

  // 1. PVP/Mob Combat Interval
  fightInterval = setInterval(() => {
    if (!isConnected || !botConfigRef.behaviors.fightMobs) return;
    performCombatBehavior();
  }, 1500);

  // 2. Random Movement Interval
  randomMoveInterval = setInterval(() => {
    if (!isConnected || !botConfigRef.behaviors.randomMove) return;
    // Only move if we are not currently fighting
    if (botConfigRef.behaviors.fightMobs && findNearestHostileMob(10)) return;
    performRandomMovement();
  }, 12000); // Check/move every 12 seconds

  // 3. Regular Potion Effects and Coord update poll
  effectsInterval = setInterval(() => {
    if (isConnected) {
      updateStatus();
    }
  }, 3000);
}

function cleanupBehaviors() {
  if (fightInterval) clearInterval(fightInterval);
  if (randomMoveInterval) clearInterval(randomMoveInterval);
  if (effectsInterval) clearInterval(effectsInterval);
  if (authCheckTimeout) clearTimeout(authCheckTimeout);
  
  fightInterval = null;
  randomMoveInterval = null;
  effectsInterval = null;
  authCheckTimeout = null;
}

function toggleBehavior(behavior, value) {
  if (botConfigRef && botConfigRef.behaviors) {
    botConfigRef.behaviors[behavior] = value;
    log(`Behavior updated: ${behavior} = ${value}`);
    
    // Clear pathfinding goal if walking is turned off
    if (behavior === 'randomMove' && !value && bot && bot.pathfinder) {
      bot.pathfinder.setGoal(null);
    }
    updateStatus();
  }
}

function sendChatMessage(message) {
  if (!bot || !isConnected) {
    log('Cannot send message: Bot is not connected.');
    return;
  }
  bot.chat(message);
  log(`Sent Chat: ${message}`);
}

// --- BEHAVIOR IMPLEMENTATIONS ---

// 1. Auto-Combat Logic
function performCombatBehavior() {
  const target = findNearestHostileMob(16); // 16 block search radius
  if (!target) {
    // If we had a follow goal, clear it once no targets are left
    const currentGoal = bot.pathfinder.goal;
    if (currentGoal && currentGoal instanceof GoalFollow) {
      bot.pathfinder.setGoal(null);
    }
    return;
  }

  // Equip best weapon
  equipBestWeapon();

  // Attack the mob
  const distance = bot.entity.position.distanceTo(target.position);
  bot.lookAt(target.position.offset(0, target.height / 2, 0));

  if (distance <= 3.8) {
    // Stop pathfinding when in direct range to avoid glitching
    if (bot.pathfinder.goal) {
      bot.pathfinder.setGoal(null);
    }
    bot.swingHand('mainhand');
    bot.attack(target);
  } else {
    // Walk to the target mob
    bot.pathfinder.setGoal(new GoalFollow(target, 2.5), true);
  }
}

function findNearestHostileMob(radius) {
  if (!bot || !bot.entities) return null;

  let nearestMob = null;
  let minDistance = radius;

  for (const entityId in bot.entities) {
    const entity = bot.entities[entityId];
    if (!entity || entity === bot.entity || entity.type !== 'mob') continue;

    const name = entity.name ? entity.name.toLowerCase() : '';
    if (HOSTILE_MOBS.has(name)) {
      const dist = bot.entity.position.distanceTo(entity.position);
      if (dist < minDistance) {
        minDistance = dist;
        nearestMob = entity;
      }
    }
  }
  return nearestMob;
}

function equipBestWeapon() {
  if (!bot) return;
  const items = bot.inventory.items();
  
  // Find weapons
  let bestWeapon = null;
  let bestValue = 0;

  const weaponValues = {
    'netherite_sword': 10,
    'diamond_sword': 9,
    'iron_sword': 8,
    'stone_sword': 7,
    'golden_sword': 6,
    'wooden_sword': 5,
    'netherite_axe': 6,
    'diamond_axe': 5,
    'iron_axe': 4,
    'stone_axe': 3,
    'golden_axe': 2,
    'wooden_axe': 1
  };

  for (const item of items) {
    const val = weaponValues[item.name];
    if (val && val > bestValue) {
      bestValue = val;
      bestWeapon = item;
    }
  }

  if (bestWeapon) {
    bot.equip(bestWeapon, 'hand', (err) => {
      if (err) {
        // Suppress equip errors if inventory is busy
      }
    });
  }
}

// 2. Random Movement / Exploratory tasks
function performRandomMovement() {
  if (!bot || !bot.pathfinder) return;

  // Pick a random location within 8 blocks
  const rx = (Math.random() - 0.5) * 16;
  const rz = (Math.random() - 0.5) * 16;
  
  const targetX = Math.round(bot.entity.position.x + rx);
  const targetZ = Math.round(bot.entity.position.z + rz);

  // Jump randomly to show active player behavior
  if (Math.random() > 0.6) {
    bot.setControlState('jump', true);
    setTimeout(() => {
      if (bot) bot.setControlState('jump', false);
    }, 500);
  }

  log(`Random Movement: Walking to [${targetX}, ~, ${targetZ}]`);
  bot.pathfinder.setGoal(new GoalXZ(targetX, targetZ));
}

// 3. Auto-Eat
function autoEatItem() {
  if (!bot) return;

  const items = bot.inventory.items();
  const foodItems = new Set([
    'cooked_beef', 'cooked_porkchop', 'cooked_mutton', 'cooked_chicken', 
    'cooked_salmon', 'cooked_cod', 'bread', 'golden_carrot', 'baked_potato', 
    'apple', 'melon_slice', 'sweet_berries', 'glow_berries', 'carrot'
  ]);

  const foodToEat = items.find(item => foodItems.has(item.name));
  
  if (foodToEat) {
    log(`Hunger low (${bot.food}/20). Eating ${foodToEat.name.replace('_', ' ')}...`);
    bot.equip(foodToEat, 'hand', (err) => {
      if (err) return;
      bot.consume((err) => {
        if (err) {
          log(`Failed to eat: ${err.message}`);
        } else {
          log(`Successfully ate food.`);
        }
      });
    });
  }
}

function getBotStatus() {
  return {
    online: bot !== null && isConnected,
    connecting: reconnectTimeout !== null,
    username: botConfigRef ? botConfigRef.username : 'Offline',
    health: bot && isConnected && bot.health ? Math.round(bot.health) : 0,
    food: bot && isConnected && bot.food ? Math.round(bot.food) : 0,
    coordinates: bot && isConnected && bot.entity?.position ? {
      x: Math.round(bot.entity.position.x),
      y: Math.round(bot.entity.position.y),
      z: Math.round(bot.entity.position.z)
    } : { x: 0, y: 0, z: 0 },
    effects: bot && isConnected && bot.effects ? Object.values(bot.effects).map(e => ({
      name: e.name ? e.name.replace('minecraft:', '').replace('_', ' ') : 'Effect',
      amplifier: e.amplifier,
      duration: Math.round(e.duration / 20)
    })) : [],
    currentTask: (bot !== null && isConnected) ? 'Idle' : 'Disconnected'
  };
}

module.exports = {
  startBot,
  stopBot,
  getBotStatus,
  toggleBehavior,
  sendChatMessage,
  isBotRunning: () => bot !== null && isConnected
};
