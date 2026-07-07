import "./style.css";

const W = 1280, H = 720, CX = 640, CY = 360, CORE = 30, MU = 4_500_000;
const TAU = Math.PI * 2;
const colors = {
  bg: "#060910", ship: "#6cf0ff", flame: "#ffd166", bullet: "#f2f5f7",
  rock: "#9aa7bd", core: "#ffd27a", halo: "#ff7b3d", saucer: "#ff5c8a",
  text: "#e6edf3", sub: "#8a94a6", faint: "#4a5567"
};
type State = "title" | "help" | "play" | "pause" | "gameover";
type Size = "large" | "medium" | "small";
type BulletOwner = "ship" | "saucer";
type Body = { x: number; y: number; vx: number; vy: number; r: number };
type Ship = Body & { a: number; thrust: boolean };
type Rock = Body & { size: Size; angle: number; spin: number; pts: number[] };
type Bullet = Body & { age: number; life: number; owner: BulletOwner; prev: { x: number; y: number }[] };
type Saucer = Body & { age: number; fire: number; weave: number; dist: number };

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const ctx = canvas.getContext("2d")!;
const keys = new Set<string>();
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const wrap = (v: number, m: number) => ((v % m) + m) % m;
const ang = (deg: number) => deg * Math.PI / 180;
const len = (x: number, y: number) => Math.hypot(x, y);
const unit = (a: number) => ({ x: Math.cos(a), y: Math.sin(a) });
const wdelta = (a: number, b: number, m: number) => {
  let d = a - b;
  if (d > m / 2) d -= m;
  if (d < -m / 2) d += m;
  return d;
};
const wdist = (a: Body, b: Body) => len(wdelta(a.x, b.x, W), wdelta(a.y, b.y, H));
const rockSpec = {
  large: { r: 46, min: 60, max: 110, score: 20 },
  medium: { r: 26, min: 90, max: 150, score: 50 },
  small: { r: 14, min: 130, max: 210, score: 100 }
} satisfies Record<Size, { r: number; min: number; max: number; score: number }>;

const game = {
  state: "title" as State,
  menu: 0,
  wave: 1,
  score: 0,
  lives: 3,
  extraAt: 10000,
  banner: 0,
  fireCd: 0,
  invuln: 0,
  respawn: 0,
  saucerCd: 18,
  flash: "",
  flashT: 0,
  ship: { x: 640, y: 560, vx: 0, vy: 0, r: 14, a: ang(270), thrust: false } as Ship,
  rocks: [] as Rock[],
  bullets: [] as Bullet[],
  saucerBullets: [] as Bullet[],
  saucer: null as Saucer | null,
  ghostRocks: [] as Rock[]
};

function polyPoints(r: number) {
  const n = Math.floor(rand(8, 12));
  return Array.from({ length: n }, (_, i) => (0.76 + Math.random() * 0.34) * r * (i % 3 === 0 ? 1.08 : 1));
}

function makeRock(size: Size, x: number, y: number, speedScale = 1, inward?: { x: number; y: number }): Rock {
  const s = rockSpec[size], a = inward ? Math.atan2(inward.y, inward.x) : rand(0, TAU), sp = rand(s.min, s.max) * speedScale;
  return { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: s.r, size, angle: rand(0, TAU), spin: rand(-1.1, 1.1), pts: polyPoints(s.r) };
}

function resetShip(inv = 2.5) {
  Object.assign(game.ship, { x: 640, y: 560, vx: 0, vy: 0, a: ang(270), thrust: false });
  game.invuln = inv;
}

function spawnWave() {
  game.rocks.length = 0;
  const scale = 1 + Math.min((game.wave - 1) * 0.04, 0.4);
  for (let i = 0; i < 3 + game.wave; i++) {
    let x = 0, y = 0, tries = 0;
    do { x = rand(70, W - 70); y = rand(70, H - 70); tries++; }
    while ((len(x - game.ship.x, y - game.ship.y) < 300 || len(x - CX, y - CY) < 200) && tries < 100);
    game.rocks.push(makeRock("large", x, y, scale));
  }
  game.banner = 1.5;
}

function startGame() {
  game.state = "play"; game.wave = 1; game.score = 0; game.lives = 3; game.extraAt = 10000;
  game.bullets.length = 0; game.saucerBullets.length = 0; game.saucer = null; game.saucerCd = 18; game.fireCd = 0; game.flash = "";
  resetShip(2.5); spawnWave();
}

function gravity(b: Body, dt: number) {
  const dx = CX - b.x, dy = CY - b.y, d = Math.max(0.001, len(dx, dy)), eff = Math.max(d, 90), a = MU / (eff * eff);
  b.vx += dx / d * a * dt; b.vy += dy / d * a * dt;
}

function fire(owner: BulletOwner, x: number, y: number, a: number, base: Body, speed: number, life: number) {
  const u = unit(a);
  const b: Bullet = { x, y, vx: base.vx + u.x * speed, vy: base.vy + u.y * speed, r: 3, age: 0, life, owner, prev: [] };
  (owner === "ship" ? game.bullets : game.saucerBullets).push(b);
}

function shipFire() {
  if (game.fireCd > 0 || game.bullets.length >= 4) return;
  const u = unit(game.ship.a);
  fire("ship", game.ship.x + u.x * 25, game.ship.y + u.y * 25, game.ship.a, game.ship, 520, 1.5);
  game.fireCd = 0.18;
}

function recycleRock(i: number) {
  const old = game.rocks[i], side = Math.floor(rand(0, 4));
  let x = 0, y = 0, inward = { x: 0, y: 0 };
  if (side === 0) { x = -old.r - 8; y = rand(0, H); inward = { x: 1, y: rand(-0.35, 0.35) }; }
  if (side === 1) { x = W + old.r + 8; y = rand(0, H); inward = { x: -1, y: rand(-0.35, 0.35) }; }
  if (side === 2) { x = rand(0, W); y = -old.r - 8; inward = { x: rand(-0.35, 0.35), y: 1 }; }
  if (side === 3) { x = rand(0, W); y = H + old.r + 8; inward = { x: rand(-0.35, 0.35), y: -1 }; }
  game.rocks[i] = makeRock(old.size, wrap(x, W), wrap(y, H), 1 + Math.min((game.wave - 1) * 0.04, 0.4), inward);
}

function addScore(n: number) {
  game.score += n;
  if (game.score >= game.extraAt) {
    game.lives++; game.extraAt += 10000; game.flash = "EXTRA SHIP"; game.flashT = 1.2;
  }
}

function splitRock(ri: number, bullet: Bullet) {
  const r = game.rocks[ri];
  game.rocks.splice(ri, 1);
  addScore(rockSpec[r.size].score);
  const next: Size | null = r.size === "large" ? "medium" : r.size === "medium" ? "small" : null;
  if (!next) return;
  const bl = Math.max(1, len(bullet.vx, bullet.vy)), px = -bullet.vy / bl, py = bullet.vx / bl;
  for (const dir of [-1, 1]) {
    const nr = makeRock(next, r.x, r.y);
    nr.vx = r.vx + px * 90 * dir; nr.vy = r.vy + py * 90 * dir;
    game.rocks.push(nr);
  }
}

function killShip() {
  if (game.invuln > 0 || game.respawn > 0) return;
  game.lives--;
  if (game.lives <= 0) {
    game.state = "gameover"; game.menu = 0;
  } else {
    game.respawn = 0.75; game.bullets.length = 0; game.saucerBullets.length = 0;
  }
}

function spawnSaucer() {
  const left = Math.random() < 0.5;
  game.saucer = { x: left ? 0 : W, y: rand(80, H - 80), vx: left ? 140 : -140, vy: rand(-55, 55), r: 18, age: 0, fire: 0.8, weave: 0.7, dist: 0 };
}

function step(dt: number) {
  if (game.state !== "play") return;
  game.fireCd = Math.max(0, game.fireCd - dt);
  game.invuln = Math.max(0, game.invuln - dt);
  game.banner = Math.max(0, game.banner - dt);
  game.flashT = Math.max(0, game.flashT - dt);
  if (game.respawn > 0) { game.respawn -= dt; if (game.respawn <= 0) resetShip(2.5); }
  const sh = game.ship;
  sh.thrust = (keys.has("ArrowUp") || keys.has("KeyW")) && game.respawn <= 0;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) sh.a -= ang(300) * dt;
  if (keys.has("ArrowRight") || keys.has("KeyD")) sh.a += ang(300) * dt;
  if (sh.thrust) { const u = unit(sh.a); sh.vx += u.x * 480 * dt; sh.vy += u.y * 480 * dt; }
  const sp = len(sh.vx, sh.vy);
  if (sp > 680) { sh.vx = sh.vx / sp * 680; sh.vy = sh.vy / sp * 680; }
  const drag = Math.pow(0.5, dt / 3);
  sh.vx *= drag; sh.vy *= drag; sh.x = wrap(sh.x + sh.vx * dt, W); sh.y = wrap(sh.y + sh.vy * dt, H);
  const sd = len(sh.x - CX, sh.y - CY);
  if (sd < CORE + sh.r) {
    const nx = (sh.x - CX) / (sd || 1), ny = (sh.y - CY) / (sd || 1), dot = sh.vx * nx + sh.vy * ny;
    sh.x = CX + nx * (CORE + sh.r); sh.y = CY + ny * (CORE + sh.r);
    if (dot < 0) { sh.vx -= dot * nx; sh.vy -= dot * ny; }
  }
  for (const r of game.rocks) { gravity(r, dt); r.x = wrap(r.x + r.vx * dt, W); r.y = wrap(r.y + r.vy * dt, H); r.angle += r.spin * dt; }
  for (const arr of [game.bullets, game.saucerBullets]) for (const b of arr) {
    b.prev.push({ x: b.x, y: b.y }); if (b.prev.length > 34) b.prev.shift();
    gravity(b, dt); b.x = wrap(b.x + b.vx * dt, W); b.y = wrap(b.y + b.vy * dt, H); b.age += dt;
  }
  game.bullets = game.bullets.filter(b => b.age < b.life && len(b.x - CX, b.y - CY) > CORE + b.r);
  game.saucerBullets = game.saucerBullets.filter(b => b.age < b.life && len(b.x - CX, b.y - CY) > CORE + b.r);
  for (let i = game.rocks.length - 1; i >= 0; i--) if (len(game.rocks[i].x - CX, game.rocks[i].y - CY) < CORE + game.rocks[i].r) recycleRock(i);
  for (let bi = game.bullets.length - 1; bi >= 0; bi--) {
    const b = game.bullets[bi]; let used = false;
    for (let ri = game.rocks.length - 1; ri >= 0; ri--) if (wdist(b, game.rocks[ri]) < b.r + game.rocks[ri].r) { splitRock(ri, b); used = true; break; }
    if (!used && game.saucer && wdist(b, game.saucer) < b.r + game.saucer.r) { addScore(200); game.saucer = null; used = true; }
    if (used) game.bullets.splice(bi, 1);
  }
  if (game.respawn <= 0 && game.invuln <= 0) {
    for (const r of game.rocks) if (wdist(sh, r) < sh.r + r.r) killShip();
    if (game.saucer && wdist(sh, game.saucer) < sh.r + game.saucer.r) killShip();
    for (const b of game.saucerBullets) if (wdist(sh, b) < sh.r + b.r) killShip();
  }
  if (!game.saucer) { game.saucerCd -= dt; if (game.saucerCd <= 0) { spawnSaucer(); game.saucerCd = rand(25, 35); } }
  if (game.saucer) {
    const s = game.saucer; s.age += dt; s.dist += Math.abs(s.vx) * dt; s.weave -= dt; s.fire -= dt;
    if (s.weave <= 0) { s.vy = rand(-90, 90); s.weave = rand(0.7, 1.2); }
    if (len(s.x - CX, s.y - CY) < 105) s.vy += (s.y < CY ? -1 : 1) * 220 * dt;
    s.x = wrap(s.x + s.vx * dt, W); s.y = wrap(s.y + s.vy * dt, H);
    if (s.fire <= 0) { fire("saucer", s.x, s.y, Math.atan2(sh.y - s.y, sh.x - s.x) + ang(rand(-10, 10)), s, 300, 1.4); s.fire = 1.6; }
    if (s.age > 12 || s.dist > W * 1.5) game.saucer = null;
  }
  if (game.rocks.length === 0 && game.banner <= 0) { game.wave++; spawnWave(); }
}

function withWrap(x: number, y: number, r: number, draw: (ox: number, oy: number) => void) {
  for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) if (x + ox > -r && x + ox < W + r && y + oy > -r && y + oy < H + r) draw(x + ox, y + oy);
}
function glow(color: string, blur: number) { ctx.shadowColor = color; ctx.shadowBlur = blur; }
function text(t: string, x: number, y: number, size: number, color = colors.text, align: CanvasTextAlign = "center", weight = "600") {
  ctx.save(); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.font = `${weight} ${size}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`; ctx.fillText(t, x, y); ctx.restore();
}
function strokeRock(r: Rock, alpha = 1) {
  withWrap(r.x, r.y, r.r + 8, (x, y) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(r.angle); ctx.globalAlpha = alpha; ctx.strokeStyle = colors.rock; ctx.lineWidth = 2.5; glow(colors.rock, 10 * alpha);
    ctx.beginPath(); r.pts.forEach((p, i) => { const a = i / r.pts.length * TAU, px = Math.cos(a) * p, py = Math.sin(a) * p; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }); ctx.closePath(); ctx.stroke(); ctx.restore();
  });
}
function drawShip(x = game.ship.x, y = game.ship.y, a = game.ship.a, alpha = 1, tiny = false) {
  const scale = tiny ? 0.58 : 1;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.globalAlpha = alpha; ctx.strokeStyle = colors.ship; ctx.lineWidth = tiny ? 3 : 3; glow(colors.ship, tiny ? 0 : 14);
  ctx.beginPath(); ctx.moveTo(18 * scale, 0); ctx.lineTo(-16 * scale, -13 * scale); ctx.lineTo(-9 * scale, 0); ctx.lineTo(-16 * scale, 13 * scale); ctx.closePath(); ctx.stroke();
  if (game.ship.thrust && !tiny) { ctx.strokeStyle = colors.flame; glow(colors.flame, 14); ctx.beginPath(); ctx.moveTo(-11, -7); ctx.lineTo(-27 - Math.random() * 8, 0); ctx.lineTo(-11, 7); ctx.stroke(); }
  ctx.restore();
}
function drawStar() {
  const g = ctx.createRadialGradient(CX, CY, 10, CX, CY, 124);
  g.addColorStop(0, "rgba(255,210,122,.95)"); g.addColorStop(.32, "rgba(255,123,61,.46)"); g.addColorStop(1, "rgba(255,123,61,0)");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(CX, CY, 125, 0, TAU); ctx.fill();
  glow(colors.core, 26); ctx.fillStyle = colors.core; ctx.beginPath(); ctx.arc(CX, CY, CORE, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
}
function drawSaucer(s: Saucer, alpha = 1) {
  withWrap(s.x, s.y, 32, (x, y) => { ctx.save(); ctx.translate(x, y); ctx.globalAlpha = alpha; ctx.strokeStyle = colors.saucer; ctx.lineWidth = 2.5; glow(colors.saucer, 14); ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-9, -10); ctx.lineTo(9, -10); ctx.lineTo(22, 0); ctx.lineTo(10, 9); ctx.lineTo(-10, 9); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-9, -10); ctx.quadraticCurveTo(0, -18, 9, -10); ctx.stroke(); ctx.restore(); });
}
function drawField(dim = false) {
  ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, W, H); drawStar();
  const rocks = game.state === "title" || game.state === "help" ? game.ghostRocks : game.rocks;
  for (const r of rocks) strokeRock(r, dim ? 0.28 : 1);
  for (const b of [...game.bullets, ...game.saucerBullets]) {
    if (b.prev.length > 2) { ctx.strokeStyle = b.owner === "ship" ? "rgba(242,245,247,.45)" : "rgba(255,92,138,.45)"; ctx.lineWidth = 4; ctx.beginPath(); b.prev.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); }
    glow(b.owner === "ship" ? colors.bullet : colors.saucer, 12); ctx.fillStyle = b.owner === "ship" ? colors.bullet : colors.saucer; ctx.beginPath(); ctx.arc(b.x, b.y, 3, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
  }
  if (game.saucer) drawSaucer(game.saucer, dim ? 0.35 : 1);
  if (game.state === "title" || game.state === "help") drawShip(300, 470, ang(238), 0.35);
  else if (game.respawn <= 0 && !(game.invuln > 0 && Math.floor(performance.now() / 110) % 2 === 0)) drawShip(game.ship.x, game.ship.y, game.ship.a, dim ? 0.28 : 1);
}
function drawHud() {
  text(String(game.score).padStart(5, "0"), 40, 52, 46, colors.text, "left", "700");
  for (let i = 0; i < Math.max(0, game.lives - 1); i++) drawShip(60 + i * 42, 118, ang(270), 1, true);
  if (game.banner > 0) text(`WAVE ${game.wave}`, CX, 110, 32, colors.text);
  if (game.flashT > 0) text(game.flash, CX, 650, 22, colors.ship);
}
function menu(items: string[], y: number) {
  items.forEach((it, i) => {
    const sel = i === game.menu, yy = y + i * 58;
    text(sel ? `▸  ${it}  ◂` : it.split("").join(" "), CX, yy, 31, sel ? colors.text : colors.sub, "center", "500");
  });
}
function drawTitle() {
  drawField(true);
  ctx.save(); glow(colors.ship, 24); text("SHATTER", CX, 256, 112, colors.ship, "center", "900"); ctx.restore();
  text("G R A V I T Y   W E L L   S H O O T E R", CX, 374, 22, colors.sub);
  menu(["PLAY", "HOW TO PLAY"], 468);
  text("▲  ▼  M O V E      E N T E R  S E L E C T", CX, 678, 16, colors.faint);
}
function drawHelp() {
  drawField(true); text("HOW TO PLAY", CX, 150, 48, colors.ship, "center", "800");
  [
    "TURN WITH A/D OR ARROWS. THRUST WITH W OR UP.",
    "SPACE FIRES FOUR GRAVITY-CURVED SHOTS AT A TIME.",
    "LARGE ROCKS SPLIT INTO MEDIUM, THEN SMALL.",
    "THE STAR PULLS ROCKS AND BULLETS, BUT NOT YOUR SHIP.",
    "ITS CORE IS SOLID: YOU SLIDE AROUND IT INSTEAD OF DYING.",
    "CLEAR EVERY FRAGMENT TO START A FASTER, DENSER WAVE."
  ].forEach((l, i) => text(l, CX, 240 + i * 42, 20, i === 3 ? colors.core : colors.text));
  text("ESC BACK", CX, 620, 18, colors.faint);
}
function drawPause() {
  drawField(true); ctx.fillStyle = "rgba(6,9,16,.55)"; ctx.fillRect(0, 0, W, H); text("PAUSED", CX, 238, 58, colors.ship, "center", "800"); menu(["RESUME", "RESTART", "QUIT TO MENU"], 334);
}
function drawGameOver() {
  drawField(true); ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(14,21,36,.92)"; ctx.strokeStyle = "rgba(108,240,255,.16)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(350, 144, 580, 432, 14); ctx.fill(); ctx.stroke();
  text("S H A T T E R", CX, 214, 18, colors.sub); text("G A M E   O V E R", CX, 270, 54, colors.ship, "center", "900");
  text(`S C O R E  ${String(game.score).padStart(5, "0")}`, CX, 346, 42, colors.text, "center", "500"); text(`W A V E  ${game.wave}`, CX, 386, 20, colors.sub);
  menu(["PLAY AGAIN", "MENU"], 454);
}
function render() {
  if (game.state === "title") drawTitle();
  if (game.state === "help") drawHelp();
  if (game.state === "play") { drawField(); drawHud(); }
  if (game.state === "pause") drawPause();
  if (game.state === "gameover") drawGameOver();
}

function activate() {
  if (game.state === "title") game.menu === 0 ? startGame() : (game.state = "help", game.menu = 0);
  else if (game.state === "pause") { if (game.menu === 0) game.state = "play"; if (game.menu === 1) startGame(); if (game.menu === 2) { game.state = "title"; game.menu = 0; } }
  else if (game.state === "gameover") game.menu === 0 ? startGame() : (game.state = "title", game.menu = 0);
}
addEventListener("keydown", e => {
  keys.add(e.code);
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  if (game.state === "play") { if (e.code === "Space") shipFire(); if (e.code === "Escape" || e.code === "KeyP") { game.state = "pause"; game.menu = 0; } return; }
  if (e.code === "Escape") { if (game.state === "help") game.state = "title"; else if (game.state === "pause") game.state = "play"; }
  if (e.code === "ArrowDown" || e.code === "KeyS") game.menu = (game.menu + 1) % (game.state === "pause" ? 3 : 2);
  if (e.code === "ArrowUp" || e.code === "KeyW") game.menu = (game.menu + (game.state === "pause" ? 2 : 1)) % (game.state === "pause" ? 3 : 2);
  if (e.code === "Enter" || e.code === "Space") activate();
});
addEventListener("keyup", e => keys.delete(e.code));

function proof(kind: string | null) {
  if (!kind) return;
  if (kind === "gameover") { startGame(); game.score = 24350; game.wave = 6; game.lives = 0; game.state = "gameover"; return; }
  if (kind === "gameplay" || kind === "gravity") {
    startGame(); game.score = 24350; game.wave = 6; game.invuln = 0; game.banner = 0;
    Object.assign(game.ship, { x: 435, y: 500, vx: 0, vy: 0, a: ang(300), thrust: true });
    game.rocks = [makeRock("large", 252, 210), makeRock("small", 775, 150), makeRock("medium", 1082, 248), makeRock("small", 198, 560), makeRock("large", 938, 545)];
    game.rocks.forEach((r, i) => { r.vx = [36, -64, 50, 75, -70][i]; r.vy = [30, 42, -25, -45, -36][i]; });
    game.saucer = { x: 1088, y: 150, vx: -140, vy: 0, r: 18, age: 2, fire: 9, weave: 9, dist: 0 };
    fire("ship", 720, 250, ang(198), { x: 0, y: 0, vx: -175, vy: 80, r: 1 }, 0, 5);
  }
}
for (let i = 0; i < 4; i++) game.ghostRocks.push(makeRock(pick(["large", "medium", "small"]), [170, 1110, 210, 1080][i], [150, 180, 590, 602][i], 0.25));
proof(new URLSearchParams(location.search).get("proof"));

let last = performance.now(), acc = 0; const dt = 1 / 120;
function loop(now: number) {
  acc += Math.min(0.08, (now - last) / 1000); last = now;
  while (acc >= dt) { step(dt); acc -= dt; }
  render(); requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
(window as unknown as { shatter: unknown }).shatter = { startGame, proof, game, step };
