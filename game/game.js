const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d");
const els = {
  hp: document.querySelector("#hp"),
  hunger: document.querySelector("#hunger"),
  gold: document.querySelector("#gold"),
  shards: document.querySelector("#shards"),
  phase: document.querySelector("#phase"),
  slots: document.querySelector("#elementSlots"),
  combo: document.querySelector("#combo"),
  relics: document.querySelector("#relics"),
  log: document.querySelector("#log"),
  choice: document.querySelector("#choiceLayer"),
  start: document.querySelector("#startBtn"),
  pause: document.querySelector("#pauseBtn"),
  continue: document.querySelector("#continueBtn"),
  sound: document.querySelector("#soundBtn"),
  help: document.querySelector("#helpBtn"),
  reset: document.querySelector("#resetBtn"),
  touchPad: document.querySelector("#touchPad"),
};

const COLS = 30;
const ROWS = 20;
const CELL = 32;
const MAP_SCALE = 1;
const WORLD_WIDTH = COLS * CELL;
const WORLD_HEIGHT = ROWS * CELL;
const elements = {
  fire: { icon: "火", color: "#ff5b47", name: "烈焰", damage: 2 },
  ice: { icon: "冰", color: "#68cfff", name: "寒冰", damage: 1 },
  thunder: { icon: "雷", color: "#f7dc5e", name: "雷霆", damage: 1 },
  poison: { icon: "毒", color: "#7ee06f", name: "毒雾", damage: 1 },
  void: { icon: "渊", color: "#b887ff", name: "虚空", damage: 2 },
};

const nodeMeta = {
  battle: { icon: "战", name: "普通节点" },
  elite: { icon: "精", name: "精英巢穴" },
  shop: { icon: "店", name: "商店" },
  rest: { icon: "息", name: "休息点" },
  event: { icon: "?", name: "事件" },
  boss: { icon: "王", name: "Boss" },
};

const relicPool = [
  { id: "boss-heart", icon: "心", name: "Boss心脏", desc: "死亡机会 +1", cost: 6, apply: s => { s.maxHp += 1; s.hp += 1; } },
  { id: "long-stomach", icon: "胃", name: "长胃囊", desc: "反杀时间 +1.5 秒", cost: 8, apply: s => { s.powerBonus += 1.5; } },
  { id: "gold-tooth", icon: "牙", name: "金牙", desc: "金豆概率提高", cost: 10, apply: s => { s.goldBeanBonus += .06; } },
  { id: "cold-pan", icon: "锅", name: "冷锅", desc: "幽灵速度 -8%", cost: 12, apply: s => { s.ghostSlow += .08; } },
  { id: "executioner", icon: "刀", name: "处决餐刀", desc: "处决奖励 +5 金", cost: 14, apply: s => { s.executeBonus += 5; } },
  { id: "ember-salt", icon: "盐", name: "余烬盐", desc: "烈焰球范围扩大", cost: 16, apply: s => { s.powerBonus += .5; } },
  { id: "mirror-bowl", icon: "碗", name: "镜面碗", desc: "开局金币 +8", cost: 18, apply: s => { s.gold += 8; } },
  { id: "abyss-spoon", icon: "勺", name: "深渊汤勺", desc: "每局死亡机会 +1", cost: 20, apply: s => { s.maxHp += 1; s.hp += 1; } },
  { id: "storm-cloche", icon: "罩", name: "雷暴餐罩", desc: "反杀时间 +1 秒", cost: 22, apply: s => { s.powerBonus += 1; } },
  { id: "black-menu", icon: "册", name: "黑菜单", desc: "处决奖励 +10 金", cost: 24, apply: s => { s.executeBonus += 10; } },
];

const meta = loadMeta();
const starterElements = ["fire", "ice", "thunder"];

let state;
let keys = new Set();
let touchDir = null;
let lastTime = 0;
let lastHud = 0;
let lastSave = 0;
let paused = false;
let audio;

function newRun() {
  els.choice.classList.add("hidden");
  unlockRelicsFromShards();
  state = {
    floor: 0,
    node: "battle",
    hp: 3 + (meta.upgrades.includes("thick-skin") ? 1 : 0),
    maxHp: 3 + (meta.upgrades.includes("thick-skin") ? 1 : 0),
    invulnerable: 1.5,
    hunger: 5,
    gold: 0,
    shards: meta.shards,
    runShards: 0,
    interestBoost: 0,
    power: 0,
    powerBonus: meta.upgrades.includes("spark-stomach") ? 1 : 0,
    ghostSlow: 0,
    goldBeanBonus: 0,
    executeBonus: 0,
    activeElements: starterElements.map(type => ({ type, charged: false })),
    relics: [],
    route: buildRoute(),
    routeIndex: 0,
    comboText: "",
    messageTimer: 0,
    particles: [],
    shake: 0,
    boss: null,
    won: false,
  };
  startNode("battle");
  log("轮回开始。吃完豆子，别被深渊厨师们追上。");
  saveRun();
}

function startNode(type) {
  state.node = type;
  state.route[state.routeIndex] = type;
  els.choice.classList.add("hidden");
  if (type === "shop") return openShop();
  if (type === "rest") return openRest();
  if (type === "event") return openEvent();
  newLevel(type === "boss");
}

function newLevel(isBoss = false) {
  state.floor += 1;
  const grid = Array.from({ length: ROWS }, (_, y) =>
    Array.from({ length: COLS }, (_, x) => (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1 ? 1 : 0))
  );
  for (let y = 2; y < ROWS - 2; y += 2) {
    for (let x = 2; x < COLS - 2; x += 2) {
      if (Math.random() < .58) grid[y][x] = 1;
      if (Math.random() < .24) grid[y][x + 1] = 1;
      if (Math.random() < .24) grid[y + 1][x] = 1;
    }
  }
  grid[1][1] = grid[1][2] = grid[2][1] = 0;
  repairGrid(grid);
  state.grid = grid;
  state.beans = [];
  state.orbs = [];
  state.ghosts = [];
  state.boss = null;
  state.player = { x: 1.5, y: 1.5, dirX: 1, dirY: 0, moveClock: 0 };
  state.invulnerable = Math.max(state.invulnerable || 0, 1);
  state.power = 0;
  state.activeElements = starterElements.map(type => ({ type, charged: false }));
  spawnParticles(1.5, 1.5, "#f8c65c", 18);

  for (let y = 1; y < ROWS - 1; y++) {
    for (let x = 1; x < COLS - 1; x++) {
      if (!grid[y][x] && !(x < 3 && y < 3) && (!isBoss || Math.random() < .42)) {
        state.beans.push({ x, y, gold: Math.random() < .08 + state.goldBeanBonus ? 5 : 1 });
      }
    }
  }

  const open = openCells().sort((a, b) => distanceFromStart(b) - distanceFromStart(a));
  const orbCount = isBoss ? 3 : Math.min(3, 1 + Math.floor(state.floor / 2));
  Object.keys(elements).sort(() => Math.random() - .5).slice(0, orbCount).forEach((type, i) => {
    const cell = open[i * Math.max(7, Math.floor(open.length / 5)) + 6] || open[i + 10] || open[0];
    state.orbs.push({ x: cell.x, y: cell.y, type });
  });

  if (isBoss) {
    const cell = open[0];
    state.boss = {
      x: cell.x + .5,
      y: cell.y + .5,
      hp: 28,
      maxHp: 28,
      speed: 1.75 * (1 + state.interestBoost - state.ghostSlow),
      hitCooldown: 0,
      regen: 0,
      elite: true,
      boss: true,
    };
    state.ghosts.push(state.boss);
  }

  const ghostCount = isBoss ? 4 : Math.min(7, 2 + Math.floor(state.floor * .7) + (state.node === "elite" ? 2 : 0));
  for (let i = 0; i < ghostCount; i++) {
    const cell = open[i * 5 + 3] || open[i + 1] || open[0];
    const elite = state.node === "elite" && i < 2;
    state.ghosts.push({
      x: cell.x + .5,
      y: cell.y + .5,
      hp: elite ? 5 : 3,
      maxHp: elite ? 5 : 3,
      speed: (elite ? 2.4 : 2) * (1 + state.interestBoost - state.ghostSlow),
      hitCooldown: 0,
      regen: 0,
      pathClock: Math.random() * .2,
      targetDir: { x: 0, y: 0 },
      elite,
    });
  }
}

function openCells() {
  const cells = [];
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if (!state.grid[y][x]) cells.push({ x, y });
  return cells;
}

function repairGrid(grid) {
  let reachable = reachableCells(grid);
  for (let y = 1; y < ROWS - 1; y++) {
    for (let x = 1; x < COLS - 1; x++) {
      if (!grid[y][x] && !reachable.has(`${x},${y}`)) {
        let cx = x;
        let cy = y;
        while (!reachable.has(`${cx},${cy}`)) {
          grid[cy][cx] = 0;
          if (Math.abs(cx - 1) > Math.abs(cy - 1)) cx += cx > 1 ? -1 : 1;
          else cy += cy > 1 ? -1 : 1;
        }
        reachable = reachableCells(grid);
      }
    }
  }
}

function reachableCells(grid) {
  const seen = new Set(["1,1"]);
  const queue = [{ x: 1, y: 1 }];
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    for (const dir of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
      const nx = cell.x + dir.x;
      const ny = cell.y + dir.y;
      const key = `${nx},${ny}`;
      if (grid[ny]?.[nx] || seen.has(key)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return seen;
}

function distanceFromStart(cell) {
  return Math.hypot(cell.x - 1, cell.y - 1);
}

function update(dt) {
  if (paused || state.won || els.choice.classList.contains("hidden") === false) return;
  const p = state.player;
  const input = { x: 0, y: 0 };
  if (keys.has("ArrowLeft") || keys.has("a")) input.x = -1;
  if (keys.has("ArrowRight") || keys.has("d")) input.x = 1;
  if (keys.has("ArrowUp") || keys.has("w")) input.y = -1;
  if (keys.has("ArrowDown") || keys.has("s")) input.y = 1;
  if (touchDir) {
    input.x = touchDir.x;
    input.y = touchDir.y;
  }
  if (input.x && input.y) input.y = 0;
  if (input.x || input.y) {
    p.dirX = input.x;
    p.dirY = input.y;
    moveEntity(p, input.x, input.y, 5.4 * dt);
  }

  state.power = Math.max(0, state.power - dt);
  state.invulnerable = Math.max(0, (state.invulnerable || 0) - dt);
  if (state.hunger <= 0) {
    state.hungerTick = (state.hungerTick || 0) + dt;
    if (state.hungerTick > 2) {
      state.hungerTick = 0;
      loseChance("饥饿正在啃你的生命，死亡机会 -1。");
    }
  }
  state.messageTimer = Math.max(0, state.messageTimer - dt);
  state.shake = Math.max(0, state.shake - dt * 14);
  updateParticles(dt);
  updateGhosts(dt);
  collect();
  checkCollisions();
  if (state.beans.length === 0 && state.node !== "boss") clearLevel();
  if (performance.now() - lastSave > 2500) {
    saveRun();
    lastSave = performance.now();
  }
}

function moveEntity(e, dx, dy, amount) {
  const nx = e.x + dx * amount;
  const ny = e.y + dy * amount;
  if (!wallAt(nx, e.y)) e.x = nx;
  if (!wallAt(e.x, ny)) e.y = ny;
}

function wallAt(x, y) {
  return state.grid[Math.floor(y)]?.[Math.floor(x)] === 1;
}

function updateGhosts(dt) {
  for (const g of state.ghosts) {
    g.hitCooldown = Math.max(0, g.hitCooldown - dt);
    g.regen += dt;
    if (g.regen > 5 && g.hp < g.maxHp) {
      g.hp += 1;
      g.regen = 0;
    }
    g.pathClock -= dt;
    if (g.pathClock <= 0) {
      g.pathClock = g.boss ? .18 : .28;
      g.targetDir = directionToPlayer(g);
    }
    const speed = g.speed * (g.hp <= 1 ? 1.4 : 1) * dt;
    const first = [g.targetDir.x, g.targetDir.y];
    const dx = state.player.x - g.x;
    const dy = state.player.y - g.y;
    const second = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
    if (!tryGhostMove(g, first, speed)) tryGhostMove(g, second, speed);
  }
}

function directionToPlayer(g) {
  const start = { x: Math.floor(g.x), y: Math.floor(g.y) };
  const target = { x: Math.floor(state.player.x), y: Math.floor(state.player.y) };
  const queue = [{ ...start, first: null }];
  const seen = new Set([`${start.x},${start.y}`]);
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    if (cell.x === target.x && cell.y === target.y) return cell.first || { x: 0, y: 0 };
    for (const dir of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
      const nx = cell.x + dir.x;
      const ny = cell.y + dir.y;
      const key = `${nx},${ny}`;
      if (seen.has(key) || state.grid[ny]?.[nx]) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny, first: cell.first || dir });
      if (queue.length > 180) break;
    }
  }
  const dx = state.player.x - g.x;
  const dy = state.player.y - g.y;
  return Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
}

function tryGhostMove(g, dir, speed) {
  if (!dir[0] && !dir[1]) return false;
  const nx = g.x + dir[0] * speed;
  const ny = g.y + dir[1] * speed;
  if (wallAt(nx, ny)) return false;
  g.x = nx;
  g.y = ny;
  return true;
}

function collect() {
  const px = Math.floor(state.player.x);
  const py = Math.floor(state.player.y);
  const beanIndex = state.beans.findIndex(b => b.x === px && b.y === py);
  if (beanIndex >= 0) {
    const [bean] = state.beans.splice(beanIndex, 1);
    state.gold += bean.gold;
    state.hunger = Math.min(5, state.hunger + .015);
    if (bean.gold > 1) {
      spawnParticles(px + .5, py + .5, "#f8c65c", 8);
      playTone(660, .04, "triangle", .05);
    }
  }
  const orbIndex = state.orbs.findIndex(o => o.x === px && o.y === py);
  if (orbIndex >= 0) {
    const [orb] = state.orbs.splice(orbIndex, 1);
    takeOrb(orb.type);
  }
}

function takeOrb(type) {
  normalizeElements();
  const previous = state.activeElements.find(slot => slot.charged)?.type;
  const openSlot = state.activeElements.find(slot => !slot.charged) || state.activeElements[0];
  openSlot.type = type;
  openSlot.charged = true;
  const el = elements[type];
  spawnParticles(state.player.x, state.player.y, el.color, 28);
  state.shake = 7;
  playTone(220 + Math.random() * 160, .18, "sawtooth", .08);
  for (const g of state.ghosts) {
    const dist = Math.hypot(g.x - state.player.x, g.y - state.player.y);
    if (dist < (type === "thunder" ? 5 : 3.2)) damageGhost(g, el.damage, el.name);
  }
  if (previous && previous !== type) {
    state.comboText = `${elements[previous].name}+${el.name}=融合反杀`;
    for (const g of state.ghosts) if (Math.hypot(g.x - state.player.x, g.y - state.player.y) < 4.5) damageGhost(g, 1, "融合");
  } else {
    state.comboText = `${el.name}已充能`;
  }
  if (state.activeElements.every(slot => slot.charged)) {
    state.power = 6 + state.powerBonus;
    state.comboText = `胃囊充满，${state.comboText.includes("+") ? state.comboText : "反杀模式"}开启`;
    state.activeElements.forEach(slot => { slot.charged = false; });
    spawnParticles(state.player.x, state.player.y, "#ffe36d", 42);
  }
  log(`吞下${el.name}球，元素胃囊充能。`);
}

function damageGhost(g, amount) {
  g.hp = Math.max(0, g.hp - amount);
  g.regen = 0;
  spawnParticles(g.x, g.y, g.hp <= 1 ? "#ec4f4f" : "#ffe2a1", 10);
}

function checkCollisions() {
  for (let i = state.ghosts.length - 1; i >= 0; i--) {
    const g = state.ghosts[i];
    if (Math.hypot(g.x - state.player.x, g.y - state.player.y) > .58) continue;
    if (g.hp <= 1) {
      state.gold += 10 + state.executeBonus;
      const shards = g.boss ? 8 : g.elite ? 3 : 1;
      state.shards += shards;
      meta.shards = state.shards;
      state.runShards += shards;
      unlockRelicsFromShards();
      state.ghosts.splice(i, 1);
      flash("处决成功，金币翻倍。");
      state.shake = g.boss ? 14 : 8;
      playTone(g.boss ? 95 : 140, .18, "square", .08);
      if (g.boss) winRun();
    } else if (state.power > 0) {
      damageGhost(g, 1);
      flash("反杀命中。");
    } else if (g.hitCooldown <= 0 && state.invulnerable <= 0) {
      loseChance();
      g.hitCooldown = 1.2;
    }
  }
}

function loseChance(reason = "被幽灵碰到，死亡机会 -1。") {
  state.hp -= 1;
  flash(`${reason}剩余 ${Math.max(0, state.hp)} 次。`);
  playTone(90, .12, "sawtooth", .07);
  spawnParticles(state.player.x, state.player.y, "#ec4f4f", 30);
  if (state.hp <= 0) {
    state.shake = 0;
    return gameOver();
  }
  state.shake = 2.5;
  state.player.x = 1.5;
  state.player.y = 1.5;
  state.invulnerable = 2.2;
  for (const g of state.ghosts) g.hitCooldown = 1.5;
  saveRun();
}

function clearLevel() {
  const interest = Math.ceil(state.gold * .1);
  state.gold += interest;
  state.interestBoost += .05;
  state.hunger = Math.max(0, state.hunger - 1);
  if (state.node === "elite") addRandomRelic("精英宝箱");
  saveRun();
  chooseRoute(`第 ${state.floor} 层清空，利息 +${interest}`);
}

function chooseRoute(title) {
  state.routeIndex += 1;
  if (state.routeIndex >= state.route.length - 1) {
    showChoices(title, [{ title: "Boss", text: "进入深渊主厨的餐厅", run: () => startNode("boss") }]);
    return;
  }
  const options = nextRouteOptions();
  showChoices(title, options.map(type => ({
    title: nodeMeta[type].name,
    text: nodeDescription(type),
    run: () => enterNode(type),
  })));
}

function enterNode(type) {
  state.hunger = Math.max(0, state.hunger - 1);
  if (state.hunger <= 0) {
    state.hp -= 1;
    log("空腹前进，死亡机会 -1。");
    if (state.hp <= 0) return gameOver();
  }
  startNode(type);
  saveRun();
}

function nextRouteOptions() {
  if (state.routeIndex === 2) return ["shop", "event", "elite"];
  if (state.routeIndex === 4) return ["rest", "shop", "elite"];
  const pool = ["battle", "battle", "event", "elite", "shop", "rest"];
  shuffle(pool);
  return pool.slice(0, 3);
}

function openShop() {
  const stock = [
    { title: "压缩饼干 8金", text: "饥饿 +3", cost: 8, buy: () => { state.hunger = Math.min(5, state.hunger + 3); } },
    { title: "止痛汤 12金", text: "恢复 1 次死亡机会", cost: 12, buy: () => { state.hp = Math.min(state.maxHp, state.hp + 1); } },
    { title: "元素腌料 18金", text: "反杀时间 +1 秒", cost: 18, buy: () => { state.powerBonus += 1; } },
    { title: "金牙套 16金", text: "金豆概率提高", cost: 16, buy: () => { state.goldBeanBonus += .05; } },
  ];
  const choices = stock.map(item => ({
    title: item.title,
    text: item.text,
    run: () => {
      if (state.gold < item.cost) return log("金币不够，商店的灯暗了一点。");
      state.gold -= item.cost;
      item.buy();
      log(`购买：${item.title}`);
      playTone(520, .08, "triangle", .06);
      saveRun();
      openShop();
    },
  }));
  choices.push({ title: "离开商店", text: "继续规划下一步", run: () => chooseRoute("商店门铃在身后响了一下。") });
  showChoices("深渊商店", choices);
}

function openRest() {
  showChoices("休息点", [
    { title: "进食", text: "恢复 2 次死亡机会和 2 饥饿", run: () => { state.hp = Math.min(state.maxHp, state.hp + 2); state.hunger = Math.min(5, state.hunger + 2); chooseRoute("短暂休息后，胃重新开始发光。"); } },
    { title: "打磨餐具", text: "处决奖励 +5 金", run: () => { state.executeBonus += 5; chooseRoute("餐刀锋利得有些危险。"); } },
    { title: "忍饥赶路", text: "获得 10 金", run: () => { state.gold += 10; chooseRoute("你把晚餐换成了金币。"); } },
  ]);
}

function openEvent() {
  const events = [
    {
      title: "会说话的锅",
      choices: [
        { title: "喝下汤底", text: "死亡机会 +1，失去 10 金", run: () => { state.gold = Math.max(0, state.gold - 10); state.maxHp += 1; state.hp += 1; } },
        { title: "卖掉锅盖", text: "获得 18 金，饥饿 -1", run: () => { state.gold += 18; state.hunger = Math.max(0, state.hunger - 1); } },
      ],
    },
    {
      title: "碎片烤炉",
      choices: [
        { title: "投入碎片", text: "消耗 3 碎片换随机遗物", run: () => { if (state.shards >= 3) { state.shards -= 3; addRandomRelic("烤炉"); } else log("碎片不够，炉火没有回应。"); } },
        { title: "偷走炭火", text: "下一次反杀时间 +2 秒", run: () => { state.powerBonus += 2; } },
      ],
    },
  ];
  const event = events[Math.floor(Math.random() * events.length)];
  showChoices(event.title, event.choices.map(choice => ({
    ...choice,
    run: () => { choice.run(); chooseRoute(`${event.title}结束。`); },
  })));
}

function addRandomRelic(source) {
  const owned = new Set(state.relics.map(r => r.id));
  const relic = relicPool.find(r => !owned.has(r.id)) || relicPool[Math.floor(Math.random() * relicPool.length)];
  state.relics.push(relic);
  relic.apply(state);
  log(`${source}获得遗物：${relic.name}（${relic.desc}）`);
  playTone(780, .12, "triangle", .07);
  spawnParticles(state.player?.x || 15, state.player?.y || 10, "#b887ff", 24);
}

function winRun() {
  state.won = true;
  addRandomRelic("Boss心脏");
  meta.shards = state.shards;
  saveMeta();
  clearRunSave();
  showKitchen("Boss 被吞下，深渊菜单翻到下一页。");
}

function showKitchen(title = "深渊厨房") {
  const upgrades = [
    { id: "thick-skin", title: "厚皮餐袍 10碎片", text: "每局死亡机会 +1", cost: 10 },
    { id: "spark-stomach", title: "火花胃囊 8碎片", text: "每局反杀时间 +1 秒", cost: 8 },
  ];
  const choices = upgrades.map(up => ({
    title: up.title,
    text: meta.upgrades.includes(up.id) ? "已解锁" : up.text,
    run: () => {
      if (meta.upgrades.includes(up.id)) return;
      if (meta.shards < up.cost) return log("碎片不够，厨房还不开火。");
      meta.shards -= up.cost;
      meta.upgrades.push(up.id);
      saveMeta();
      log(`局外升级解锁：${up.title}`);
      showKitchen(title);
    },
  }));
  choices.push({ title: "开始下一局", text: `可用碎片 ${meta.shards}`, run: newRun });
  showChoices(title, choices);
}

function showChoices(title, choices) {
  saveRun();
  els.choice.innerHTML = `<h2>${title}</h2><div class="choices"></div>`;
  const wrap = els.choice.querySelector(".choices");
  choices.forEach(choice => {
    const btn = document.createElement("button");
    if (choices.length === 1) btn.className = "wide";
    btn.innerHTML = `<b>${choice.title}</b><small>${choice.text}</small>`;
    btn.addEventListener("click", choice.run);
    wrap.appendChild(btn);
  });
  els.choice.classList.remove("hidden");
}

function showHome() {
  saveRun();
  els.choice.innerHTML = `
    <h2>轮回吞噬者：深渊菜单</h2>
    <p class="hero-copy">吃豆攒金币，吞元素反杀，走路线进商店，最后把深渊主厨端上桌。</p>
    <div class="choices"></div>
  `;
  const wrap = els.choice.querySelector(".choices");
  [
    { title: "开始轮回", text: "从第一层重新开局", run: newRun },
    { title: "继续存档", text: "读取当前轮回", run: () => loadRun() || newRun() },
    { title: "玩法教程", text: "30 秒看懂核心规则", run: showTutorial },
  ].forEach(choice => {
    const btn = document.createElement("button");
    btn.innerHTML = `<b>${choice.title}</b><small>${choice.text}</small>`;
    btn.addEventListener("click", choice.run);
    wrap.appendChild(btn);
  });
  els.choice.classList.remove("hidden");
}

function gameOver() {
  meta.shards = state.shards;
  saveMeta();
  clearRunSave();
  showKitchen(`本轮回结束，本局碎片 +${state.runShards}`);
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const offsetX = (canvas.width - WORLD_WIDTH * MAP_SCALE) / 2;
  const offsetY = (canvas.height - WORLD_HEIGHT * MAP_SCALE) / 2;
  drawBackdrop();
  drawAbyssTable(offsetX, offsetY, WORLD_WIDTH * MAP_SCALE, WORLD_HEIGHT * MAP_SCALE);
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(MAP_SCALE, MAP_SCALE);
  if (state.shake > 0) {
    ctx.translate((Math.random() - .5) * state.shake, (Math.random() - .5) * state.shake);
  }
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (state.grid[y][x]) drawWall(x, y);
      else drawFloorCell(x, y);
    }
  }
  for (const b of state.beans) drawBean(b);
  for (const o of state.orbs) drawOrb(o);
  for (const g of state.ghosts) drawGhost(g);
  drawParticles();
  drawPlayer();
  drawWorldFrame();
  ctx.restore();
  drawVignette();
  if (performance.now() - lastHud > 120) {
    updateHud();
    lastHud = performance.now();
  }
}

function drawBackdrop() {
  const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  bg.addColorStop(0, "#121018");
  bg.addColorStop(.52, "#171018");
  bg.addColorStop(1, "#09090d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = .12;
  ctx.strokeStyle = "#f8c65c";
  ctx.lineWidth = 1;
  for (let x = 0; x < canvas.width; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 80, canvas.height);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawAbyssTable(x, y, w, h) {
  ctx.save();
  const cx = x + w / 2;
  const cy = y + h / 2;
  const glow = ctx.createRadialGradient(cx, cy, Math.min(w, h) * .35, cx, cy, Math.max(canvas.width, canvas.height) * .68);
  glow.addColorStop(0, "rgba(97, 201, 255, .2)");
  glow.addColorStop(.45, "rgba(248, 198, 92, .08)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.globalAlpha = .34;
  ctx.strokeStyle = "rgba(248, 198, 92, .2)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    roundRect(x - 28 - i * 18, y - 22 - i * 14, w + 56 + i * 36, h + 44 + i * 28, 16 + i * 5);
    ctx.stroke();
  }

  ctx.globalAlpha = .18;
  ctx.fillStyle = "#fff1d8";
  const crumbs = [
    [x - 34, y + 42, 3], [x + w + 44, y + 88, 2], [x + 22, y + h + 42, 2],
    [x + w - 12, y - 38, 3], [x + w * .18, y - 50, 2], [x + w * .82, y + h + 36, 2],
  ];
  for (const [px, py, r] of crumbs) {
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFloorCell(x, y) {
  const px = x * CELL;
  const py = y * CELL;
  ctx.fillStyle = (x + y) % 2 ? "#15131a" : "#18141b";
  ctx.fillRect(px, py, CELL, CELL);
  ctx.fillStyle = "rgba(255, 241, 216, .025)";
  ctx.fillRect(px + 7, py + 7, 2, 2);
  ctx.fillRect(px + 23, py + 18, 2, 2);
}

function drawWall(x, y) {
  const px = x * CELL;
  const py = y * CELL;
  const grd = ctx.createLinearGradient(px, py, px, py + CELL);
  grd.addColorStop(0, "#6c3525");
  grd.addColorStop(.55, "#3c201b");
  grd.addColorStop(1, "#241413");
  ctx.fillStyle = grd;
  roundRect(px + 2, py + 2, CELL - 4, CELL - 4, 7);
  ctx.fill();
  ctx.strokeStyle = "rgba(248,198,92,.22)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 215, 143, .18)";
  ctx.fillRect(px + 6, py + 5, CELL - 12, 2);
  ctx.fillStyle = "rgba(0,0,0,.25)";
  ctx.fillRect(px + 6, py + CELL - 7, CELL - 12, 2);
}

function drawBean(bean) {
  const x = (bean.x + .5) * CELL;
  const y = (bean.y + .5) * CELL;
  ctx.save();
  if (bean.gold > 1) {
    ctx.shadowBlur = 14;
    ctx.shadowColor = "#f8c65c";
    ctx.fillStyle = "#f8c65c";
    ctx.beginPath();
    ctx.moveTo(x, y - 8);
    ctx.lineTo(x + 7, y);
    ctx.lineTo(x, y + 8);
    ctx.lineTo(x - 7, y);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.shadowBlur = 7;
    ctx.shadowColor = "#fff1d8";
    ctx.fillStyle = "#fff1d8";
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawOrb(orb) {
  const el = elements[orb.type];
  const x = (orb.x + .5) * CELL;
  const y = (orb.y + .5) * CELL;
  const pulse = 1 + Math.sin(performance.now() / 130) * .12;
  ctx.save();
  ctx.shadowBlur = 28;
  ctx.shadowColor = el.color;
  const halo = ctx.createRadialGradient(x, y, 2, x, y, 22);
  halo.addColorStop(0, el.color);
  halo.addColorStop(.45, el.color);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, 22 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#fff1d8";
  ctx.beginPath();
  ctx.arc(x, y, 10 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = el.color;
  ctx.beginPath();
  ctx.arc(x, y, 7 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#090a0f";
  ctx.font = "bold 11px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(el.icon, x, y + 1);
  ctx.restore();
}

function drawPlayer() {
  const p = state.player;
  const x = p.x * CELL;
  const y = p.y * CELL;
  const angle = Math.atan2(p.dirY, p.dirX);
  const mouth = .34 + Math.abs(Math.sin(performance.now() / 85)) * .28;
  ctx.save();
  if (state.power > 0) {
    const aura = ctx.createRadialGradient(x, y, 8, x, y, 42);
    aura.addColorStop(0, "rgba(255,227,109,.34)");
    aura.addColorStop(1, "rgba(255,227,109,0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(x, y, 42 + Math.sin(performance.now() / 90) * 5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (state.invulnerable > 0 && Math.floor(performance.now() / 120) % 2 === 0) ctx.globalAlpha = .5;
  ctx.shadowBlur = state.power > 0 ? 26 : 10;
  ctx.shadowColor = state.power > 0 ? "#ffe36d" : "#fff1d8";
  ctx.fillStyle = state.power > 0 ? "#ffe36d" : "#fff1d8";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, 14, angle + mouth, angle + Math.PI * 2 - mouth);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  const eyeX = x + Math.cos(angle) * 3 + Math.cos(angle - Math.PI / 2) * 6;
  const eyeY = y + Math.sin(angle) * 3 + Math.sin(angle - Math.PI / 2) * 6;
  const pupilX = eyeX + Math.cos(angle) * 1.7;
  const pupilY = eyeY + Math.sin(angle) * 1.7;
  ctx.fillStyle = "#fffdf4";
  ctx.beginPath();
  ctx.arc(eyeX, eyeY, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a1112";
  ctx.beginPath();
  ctx.arc(pupilX, pupilY, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGhost(g) {
  const x = g.x * CELL;
  const y = g.y * CELL;
  const radius = g.boss ? 22 : g.elite ? 15 : 13;
  const color = g.hp <= 1 ? "#ec4f4f" : g.elite ? "#b887ff" : "#61c9ff";
  const bob = Math.sin(performance.now() / 180 + g.x) * 2;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.shadowBlur = g.hp <= 1 ? 24 : 14;
  ctx.shadowColor = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -3, radius, Math.PI, 0);
  ctx.lineTo(radius, radius - 4);
  for (let i = 0; i < 4; i++) {
    const sx = radius - i * (radius * 2 / 3);
    ctx.quadraticCurveTo(sx - radius / 3, radius + 4, sx - radius * 2 / 3, radius - 4);
  }
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#fff1d8";
  ctx.beginPath();
  ctx.arc(-radius * .35, -2, 3.2, 0, Math.PI * 2);
  ctx.arc(radius * .28, -2, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#151018";
  ctx.beginPath();
  ctx.arc(-radius * .28, -1, 1.5, 0, Math.PI * 2);
  ctx.arc(radius * .35, -1, 1.5, 0, Math.PI * 2);
  ctx.fill();
  if (g.boss) {
    ctx.fillStyle = "#f8c65c";
    ctx.font = "bold 11px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("主厨", 0, 6);
  }
  const w = g.boss ? 46 : 24;
  const barX = -w / 2;
  const barY = -radius - 12;
  ctx.fillStyle = "#311";
  ctx.fillRect(barX, barY, w, 4);
  ctx.fillStyle = g.hp <= 1 ? "#ec4f4f" : g.hp < g.maxHp ? "#f8c65c" : "#77d977";
  ctx.fillRect(barX, barY, w * (g.hp / g.maxHp), 4);
  ctx.restore();
}

function drawWorldFrame() {
  ctx.save();
  const pulse = state.power > 0 ? .36 + Math.sin(performance.now() / 100) * .12 : .18;
  ctx.strokeStyle = `rgba(248, 198, 92, ${pulse})`;
  ctx.lineWidth = 4;
  roundRect(3, 3, WORLD_WIDTH - 6, WORLD_HEIGHT - 6, 14);
  ctx.stroke();
  ctx.strokeStyle = "rgba(97, 201, 255, .12)";
  ctx.lineWidth = 10;
  roundRect(9, 9, WORLD_WIDTH - 18, WORLD_HEIGHT - 18, 12);
  ctx.stroke();
  ctx.restore();
}

function circle(x, y, r) {
  ctx.beginPath();
  ctx.arc(x * CELL, y * CELL, r, 0, Math.PI * 2);
  ctx.fill();
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function updateHud() {
  normalizeElements();
  unlockRelicsFromShards();
  const targetRelic = nextRelicTarget();
  els.hp.textContent = `机会 ${state.hp}/${state.maxHp}`;
  els.hunger.textContent = `饥饿 ${"█".repeat(Math.ceil(state.hunger)).padEnd(5, "░")}`;
  els.gold.textContent = `金币 ${state.gold}`;
  els.shards.textContent = targetRelic ? `碎片 ${state.shards}/${targetRelic.cost}` : `碎片 ${state.shards}`;
  els.phase.textContent = `第 ${Math.max(1, state.floor)} 层 / ${nodeMeta[state.node]?.name || state.node}`;
  els.slots.innerHTML = "";
  for (let i = 0; i < 3; i++) {
    const slot = document.createElement("div");
    slot.className = "slot";
    const elementSlot = state.activeElements[i];
    if (elementSlot) {
      slot.textContent = elements[elementSlot.type].icon;
      slot.style.color = elementSlot.charged ? elements[elementSlot.type].color : "#6d6259";
      slot.style.opacity = elementSlot.charged ? "1" : ".55";
      slot.style.boxShadow = elementSlot.charged ? `0 0 18px ${elements[elementSlot.type].color}` : "";
    }
    els.slots.appendChild(slot);
  }
  const remaining = state.node === "boss" ? `Boss HP ${state.boss?.hp || 0}/${state.boss?.maxHp || 28}` : `剩余豆子 ${state.beans.length}`;
  const chargedCount = state.activeElements.filter(slot => slot.charged).length;
  els.combo.textContent = state.power > 0 ? `${state.comboText || "反杀模式"}：${state.power.toFixed(1)} 秒｜${remaining}` : `目标：${remaining}。元素 ${chargedCount}/3，集齐后进入反杀。`;
  els.relics.innerHTML = renderRelicCollection(targetRelic);
  els.continue.disabled = !localStorage.getItem("abyss-menu-run");
  els.sound.textContent = meta.sound ? "音效 开" : "音效 关";
}

function flash(text) {
  state.comboText = text;
  state.messageTimer = .8;
}

function log(text) {
  const p = document.createElement("p");
  p.textContent = text;
  els.log.prepend(p);
}

function spawnParticles(x, y, color, count) {
  if (!state?.particles) return;
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x,
      y,
      vx: (Math.random() - .5) * 4,
      vy: (Math.random() - .5) * 4,
      life: .35 + Math.random() * .45,
      maxLife: .8,
      color,
    });
  }
}

function updateParticles(dt) {
  state.particles = state.particles.filter(p => {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    return p.life > 0;
  });
}

function drawParticles() {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    circle(p.x, p.y, 3);
  }
  ctx.globalAlpha = 1;
}

function drawVignette() {
  const gradient = ctx.createRadialGradient(480, 320, 100, 480, 320, 560);
  gradient.addColorStop(0, "rgba(0,0,0,0)");
  gradient.addColorStop(1, "rgba(0,0,0,.44)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (state.messageTimer > 0) {
    ctx.globalAlpha = Math.min(1, state.messageTimer * 1.8);
    ctx.fillStyle = "rgba(0,0,0,.46)";
    roundRect(260, 34, 440, 46, 9);
    ctx.fill();
    ctx.strokeStyle = "rgba(248,198,92,.28)";
    ctx.stroke();
    ctx.fillStyle = "#fff1d8";
    ctx.font = "bold 18px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.comboText, 480, 57);
    ctx.globalAlpha = 1;
  }
}

function loop(ts) {
  const dt = Math.min(.05, (ts - lastTime) / 1000 || 0);
  lastTime = ts;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

function buildRoute() {
  return ["battle", "battle", "event", "battle", "shop", "rest", "boss"];
}

function nodeDescription(type) {
  return {
    battle: "标准迷宫，稳定金币",
    elite: "高压战斗，胜利得遗物",
    shop: "购买装备、消耗品和升级",
    rest: "恢复或强化处决收益",
    event: "随机收益和代价",
    boss: "击败深渊主厨",
  }[type] || "";
}

function loadMeta() {
  try {
    return { shards: 0, upgrades: [], unlockedRelics: [], sound: true, seenTutorial: false, ...(JSON.parse(localStorage.getItem("abyss-menu-meta")) || {}) };
  } catch {
    return { shards: 0, upgrades: [], unlockedRelics: [], sound: true, seenTutorial: false };
  }
}

function saveMeta() {
  localStorage.setItem("abyss-menu-meta", JSON.stringify(meta));
}

function saveRun() {
  if (!state || state.won) return;
  const run = {
    state: {
      ...state,
      particles: [],
      grid: state.grid,
      beans: state.beans,
      orbs: state.orbs,
      ghosts: state.ghosts,
      relics: state.relics.map(r => r.id),
    },
    savedAt: Date.now(),
  };
  localStorage.setItem("abyss-menu-run", JSON.stringify(run));
}

function loadRun() {
  const raw = localStorage.getItem("abyss-menu-run");
  if (!raw) return false;
  try {
    const saved = JSON.parse(raw).state;
    saved.relics = saved.relics.map(id => relicPool.find(r => r.id === id)).filter(Boolean);
    saved.particles = [];
    state = saved;
    normalizeElements();
    els.choice.classList.add("hidden");
    log("存档已继续。");
    return true;
  } catch {
    clearRunSave();
    return false;
  }
}

function clearRunSave() {
  localStorage.removeItem("abyss-menu-run");
}

function nextRelicTarget() {
  const unlocked = new Set(meta.unlockedRelics || []);
  return relicPool.find(relic => !unlocked.has(relic.id));
}

function unlockRelicsFromShards() {
  meta.unlockedRelics ||= [];
  let changed = false;
  let target = nextRelicTarget();
  const bank = () => state?.shards ?? meta.shards;
  while (target && bank() >= target.cost) {
    if (state) state.shards -= target.cost;
    else meta.shards -= target.cost;
    if (state) meta.shards = state.shards;
    meta.unlockedRelics.push(target.id);
    log(`碎片凝成遗物：${target.name}（${target.desc}）`);
    changed = true;
    target = nextRelicTarget();
  }
  if (changed) saveMeta();
}

function renderRelicCollection(targetRelic) {
  const runOwned = new Set(state.relics.map(r => r.id));
  const unlocked = new Set(meta.unlockedRelics || []);
  const currentShards = state?.shards ?? meta.shards;
  const cards = relicPool.map(relic => {
    const owned = runOwned.has(relic.id);
    const open = unlocked.has(relic.id);
    const target = targetRelic?.id === relic.id;
    const cls = ["relic-card", owned ? "owned" : "", open ? "unlocked" : "", target ? "target" : ""].filter(Boolean).join(" ");
    const status = owned ? "持" : open ? "开" : target ? `${currentShards}/${relic.cost}` : `${relic.cost}`;
    return `<div class="${cls}" title="${relic.name}：${relic.desc}"><span>${relic.icon}</span><b>${relic.name}</b><small>${status}</small></div>`;
  }).join("");
  const progress = targetRelic ? Math.min(100, Math.round(currentShards / targetRelic.cost * 100)) : 100;
  const targetLine = targetRelic
    ? `<div class="relic-target"><span class="relic-target-icon" title="${targetRelic.name}：${targetRelic.desc}">${targetRelic.icon}</span><div class="relic-progress" title="${targetRelic.name}"><span style="--progress:${progress}%"></span></div><span class="relic-progress-text">${currentShards}/${targetRelic.cost}</span></div>`
    : `<div class="relic-target"><span class="relic-target-icon">满</span><div class="relic-progress"><span style="--progress:100%"></span></div><span class="relic-progress-text">完成</span></div>`;
  return `<div class="relic-heading" title="宝物收集框"><span>宝</span><small>${targetRelic ? targetRelic.name : "全解锁"}</small></div>${targetLine}<div class="relic-grid">${cards}</div>`;
}

function normalizeElements() {
  if (!state.activeElements || state.activeElements.length === 0) {
    state.activeElements = starterElements.map(type => ({ type, charged: false }));
    return;
  }
  state.activeElements = state.activeElements.slice(0, 3).map((slot, index) => {
    if (typeof slot === "string") return { type: slot, charged: true };
    return {
      type: slot?.type && elements[slot.type] ? slot.type : starterElements[index],
      charged: Boolean(slot?.charged),
    };
  });
  while (state.activeElements.length < 3) {
    state.activeElements.push({ type: starterElements[state.activeElements.length], charged: false });
  }
}

function showTutorial() {
  showChoices("新手教程", [
    { title: "1. 清空迷宫", text: "吃完豆子进入路线选择。金豆更值钱。", run: () => els.choice.classList.add("hidden") },
    { title: "2. 元素反杀", text: "开局有三格胃囊，收集元素充满后自动反杀。", run: () => els.choice.classList.add("hidden") },
    { title: "3. 规划路线", text: "精英拿遗物，商店买平安，饥饿会扣机会。", run: () => els.choice.classList.add("hidden") },
  ]);
}

function toggleSound() {
  meta.sound = !meta.sound;
  saveMeta();
  updateHud();
}

function playTone(freq, duration, type, gain) {
  if (!meta.sound) return;
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!AudioEngine) return;
  audio ||= new AudioEngine();
  if (!audio.createOscillator) return;
  const osc = audio.createOscillator();
  const amp = audio.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(gain, audio.currentTime);
  amp.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration);
  osc.connect(amp).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + duration);
}

window.addEventListener("keydown", e => {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
  keys.add(e.key);
});
window.addEventListener("keyup", e => keys.delete(e.key));
els.start.addEventListener("click", newRun);
els.pause.addEventListener("click", () => {
  paused = !paused;
  els.pause.textContent = paused ? "继续" : "暂停";
});
els.continue.addEventListener("click", loadRun);
els.sound.addEventListener("click", toggleSound);
els.help.addEventListener("click", showTutorial);
els.reset.addEventListener("click", () => {
  localStorage.removeItem("abyss-menu-meta");
  clearRunSave();
  meta.shards = 0;
  meta.upgrades = [];
  meta.unlockedRelics = [];
  meta.sound = true;
  saveMeta();
  newRun();
});
els.touchPad.addEventListener("pointerdown", e => {
  const dir = e.target.dataset.dir;
  if (!dir) return;
  touchDir = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }[dir];
});
window.addEventListener("pointerup", () => { touchDir = null; });

newRun();
meta.seenTutorial = true;
saveMeta();
showHome();
requestAnimationFrame(loop);
