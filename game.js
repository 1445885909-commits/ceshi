(() => {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const W = canvas.width;
  const H = canvas.height;

  // ---- 游戏常量 ----
  const GRAVITY = 0.6;
  const MOVE_SPEED = 4;
  const JUMP_FORCE = -13;
  const TILE = 40;
  const PLAYER_W = 32;
  const PLAYER_H = 40;
  const ENEMY_W = 36;
  const ENEMY_H = 34;
  const TOTAL_TIME = 300;
  const FRAME_MS = 1000 / 60;

  // ---- DOM 引用 ----
  const scoreEl = document.getElementById('score');
  const coinsEl = document.getElementById('coins');
  const livesEl = document.getElementById('lives');
  const timeEl = document.getElementById('time');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayMessage = document.getElementById('overlay-message');
  const restartBtn = document.getElementById('restart-btn');

  // ---- 游戏状态 ----
  const keys = {};
  let paused = false;
  let gameOver = false;
  let levelTime = TOTAL_TIME;

  // ---- 玩家 ----
  const player = {
    x: 60,
    y: 200,
    w: PLAYER_W,
    h: PLAYER_H,
    vx: 0,
    vy: 0,
    onGround: false,
    facing: 1, // 1 右, -1 左
    frame: 0,
    animTimer: 0,
    invincible: 0,
    dead: false,
  };

  // ---- 关卡数据 ----
  const platforms = [];
  const coins = [];
  const enemies = [];
  let flag = null;
  let levelCleared = false;

  // 摄像机偏移
  let cameraX = 0;
  const LEVEL_WIDTH = 120 * TILE;

  // ---- 键盘 ----
  document.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Space' || e.code === 'ArrowUp') e.preventDefault();
    if (e.code === 'KeyP') togglePause();
  });

  document.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  restartBtn.addEventListener('click', resetGame);

  // ---- 关卡构建 ----
  function buildLevel() {
    platforms.length = 0;
    coins.length = 0;
    enemies.length = 0;
    flag = null;
    levelCleared = false;
    levelTime = TOTAL_TIME;

    // 地面：整条水平地面
    for (let i = 0; i < LEVEL_WIDTH / TILE; i++) {
      platforms.push({
        x: i * TILE,
        y: H - TILE,
        w: TILE,
        h: TILE,
        type: 'ground',
      });
    }

    // 砖块与平台
    const bricks = [
      // 经典开场砖块
      [6, 3, 2, '?'], [9, 3, 2, 'brick'], [12, 3, 2, '?'],
      // 高台
      [16, 4, 3, 'brick'], [16, 3, 3, 'ground'],
      // 第二组
      [22, 3, 2, '?'], [25, 3, 2, 'brick'], [28, 3, 2, '?'],
      // 阶梯
      [33, 2, 2, 'ground'], [35, 1, 2, 'ground'],
      // 间隙前平台
      [40, 3, 4, 'ground'],
      // 中部砖块
      [46, 3, 2, '?'], [49, 3, 2, 'brick'], [52, 3, 2, '?'],
      [55, 3, 2, 'brick'],
      // 间隙后平台
      [62, 3, 3, 'ground'],
      [70, 3, 2, '?'], [73, 3, 2, 'brick'],
      // 最后阶梯
      [80, 2, 2, 'ground'], [82, 1, 2, 'ground'], [84, 0, 2, 'ground'],
      // 旗杆旁高台
      [88, 3, 2, 'ground'],
    ];

    for (const [bx, by, len, type] of bricks) {
      for (let k = 0; k < len; k++) {
        platforms.push({
          x: bx * TILE + k * TILE,
          y: H - (by + 1) * TILE,
          w: TILE,
          h: TILE,
          type,
        });
      }
    }

    // 金币
    const coinSpots = [
      [7, 2], [10, 2], [13, 2], [17, 2], [23, 2], [26, 2], [29, 2],
      [41, 2], [44, 2], [47, 2], [50, 2], [53, 2], [56, 2], [71, 2],
      [74, 2], [85, 0], [86, 0], [89, 2], [95, 1], [100, 1],
    ];
    for (const [cx, cy] of coinSpots) {
      coins.push({
        x: cx * TILE + TILE / 2 - 8,
        y: H - (cy + 1) * TILE - TILE / 2 - 8,
        w: 16,
        h: 16,
        taken: false,
        anim: Math.random() * Math.PI * 2,
      });
    }

    // 敌人（小蘑菇怪）
    const enemySpots = [14, 20, 27, 38, 50, 58, 68, 76];
    for (const ex of enemySpots) {
      enemies.push({
        x: ex * TILE,
        y: H - TILE - ENEMY_H,
        w: ENEMY_W,
        h: ENEMY_H,
        vx: -1.2,
        dir: -1,
        alive: true,
        squishTimer: 0,
        frame: 0,
        animTimer: 0,
      });
    }

    // 旗帜（终点）
    flag = {
      x: (90 + 4) * TILE,
      y: H - 5 * TILE,
      w: 8,
      h: 4 * TILE,
    };
  }

  // ---- 碰撞检测 ----
  function collides(a, b) {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }

  function resolveCollisions(entity) {
    entity.onGround = false;
    for (const plat of platforms) {
      if (!collides(entity, plat)) continue;

      // 从上方落下
      const prevBottom = entity.y + entity.h - entity.vy;
      if (entity.vy > 0 && prevBottom <= plat.y + 6) {
        entity.y = plat.y - entity.h;
        entity.vy = 0;
        entity.onGround = true;
        if (plat.type === '?') {
          plat.type = 'used';
          spawnCoinBurst(plat.x + TILE / 2, plat.y);
          addScore(100);
        }
        continue;
      }

      // 从下方顶砖块
      if (entity.vy < 0 && entity.y + entity.h - entity.vy >= plat.y + plat.h - 6) {
        entity.y = plat.y + plat.h;
        entity.vy = 0;
        if (plat.type === '?') {
          plat.type = 'used';
          spawnCoinBurst(plat.x + TILE / 2, plat.y);
          addScore(100);
        } else if (plat.type === 'brick') {
          plat.type = 'used';
          addScore(50);
        }
        continue;
      }

      // 侧面碰撞
      const prevLeft = entity.x + entity.w - entity.vx;
      const prevRight = entity.x - entity.vx;
      if (entity.vx > 0 && prevRight >= plat.x + plat.w) {
        entity.x = plat.x - entity.w;
        entity.vx = 0;
      } else if (entity.vx < 0 && prevLeft <= plat.x) {
        entity.x = plat.x + plat.w;
        entity.vx = 0;
      } else {
        // 兜底：推出来
        const overlapX = Math.min(entity.x + entity.w - plat.x, plat.x + plat.w - entity.x);
        const overlapY = Math.min(entity.y + entity.h - plat.y, plat.y + plat.h - entity.y);
        if (overlapX < overlapY) {
          if (entity.x < plat.x) entity.x = plat.x - entity.w;
          else entity.x = plat.x + plat.w;
        } else {
          if (entity.y < plat.y) entity.y = plat.y - entity.h;
          else entity.y = plat.y + plat.h;
          entity.vy = 0;
        }
      }
    }
  }

  // 顶砖块的金币爆发效果
  const coinBursts = [];
  function spawnCoinBurst(x, y) {
    coinBursts.push({ x, y, vy: -10, life: 40 });
  }

  // ---- 分数 ----
  let score = 0;
  let coinCount = 0;
  let lives = 3;

  function addScore(n) {
    score += n;
    scoreEl.textContent = score;
  }

  function addCoin() {
    coinCount++;
    coinsEl.textContent = coinCount;
    addScore(200);
  }

  // ---- 玩家死亡 ----
  function killPlayer() {
    if (player.invincible > 0) return;
    if (player.dead) return;

    lives--;
    livesEl.textContent = lives;

    if (lives <= 0) {
      showOverlay('游戏结束', `最终得分: ${score}`);
      gameOver = true;
      return;
    }

    player.dead = true;
    player.vy = -10;
    setTimeout(() => {
      player.x = 60;
      player.y = 200;
      player.vx = 0;
      player.vy = 0;
      player.dead = false;
      player.invincible = 120;
    }, 700);
  }

  // ---- 胜利 ----
  function clearLevel() {
    if (levelCleared) return;
    levelCleared = true;
    addScore(1000);
    showOverlay('恭喜通关！', `最终得分: ${score} · 金币: ${coinCount}`);
    gameOver = true;
  }

  function showOverlay(title, message) {
    overlayTitle.textContent = title;
    overlayMessage.textContent = message;
    overlay.classList.remove('hidden');
  }

  function togglePause() {
    if (gameOver) return;
    paused = !paused;
  }

  // ---- 重置 ----
  function resetGame() {
    score = 0;
    coinCount = 0;
    lives = 3;
    scoreEl.textContent = '0';
    coinsEl.textContent = '0';
    livesEl.textContent = '3';
    timeEl.textContent = String(TOTAL_TIME);
    overlay.classList.add('hidden');
    gameOver = false;
    paused = false;
    levelCleared = false;
    cameraX = 0;
    coinBursts.length = 0;

    player.x = 60;
    player.y = 200;
    player.vx = 0;
    player.vy = 0;
    player.dead = false;
    player.invincible = 60;

    buildLevel();
  }

  // ---- 更新 ----
  let timerAccumulator = 0;

  function update() {
    if (paused || gameOver) return;

    // 时间倒计时
    timerAccumulator++;
    if (timerAccumulator >= 60) {
      timerAccumulator = 0;
      levelTime--;
      timeEl.textContent = Math.max(0, levelTime);
      if (levelTime <= 0) {
        killPlayer();
        levelTime = TOTAL_TIME;
      }
    }

    // ---- 玩家输入 ----
    if (!player.dead) {
      const left = keys['ArrowLeft'] || keys['KeyA'];
      const right = keys['ArrowRight'] || keys['KeyD'];
      const jump = keys['Space'] || keys['ArrowUp'] || keys['KeyW'];

      if (left && !right) {
        player.vx = -MOVE_SPEED;
        player.facing = -1;
      } else if (right && !left) {
        player.vx = MOVE_SPEED;
        player.facing = 1;
      } else {
        player.vx = 0;
      }

      if (jump && player.onGround) {
        player.vy = JUMP_FORCE;
        player.onGround = false;
      }

      // 动画帧
      if (Math.abs(player.vx) > 0) {
        player.animTimer++;
        if (player.animTimer >= 8) {
          player.animTimer = 0;
          player.frame = (player.frame + 1) % 2;
        }
      } else {
        player.frame = 0;
        player.animTimer = 0;
      }
    } else {
      player.vx = 0;
    }

    // 物理
    player.vy += GRAVITY;
    player.vy = Math.min(player.vy, 15);
    player.x += player.vx;
    player.y += player.vy;

    // 掉入深渊
    if (player.y > H + 50) {
      killPlayer();
      if (player.dead) {
        player.y = H + 40; // 防止反复触发
      } else {
        player.x = 60;
        player.y = 200;
      }
    }

    resolveCollisions(player);

    // 无敌时间递减
    if (player.invincible > 0) player.invincible--;

    // 边界限制
    player.x = Math.max(0, Math.min(player.x, LEVEL_WIDTH - player.w));

    // ---- 敌人 ----
    for (const e of enemies) {
      if (!e.alive) {
        if (e.squishTimer > 0) e.squishTimer--;
        continue;
      }

      e.vy += GRAVITY;
      e.x += e.vx;
      e.y += e.vy;
      let onGround = false;

      for (const plat of platforms) {
        if (!collides(e, plat)) continue;
        const prevBottom = e.y + e.h - e.vy;
        if (e.vy >= 0 && prevBottom <= plat.y + 6) {
          e.y = plat.y - e.h;
          e.vy = 0;
          onGround = true;
        } else {
          // 撞到侧面则反向
          e.x -= e.vx;
          e.vx = -e.vx;
          e.dir = -e.dir;
        }
      }

      // 悬崖检测：前方没有地面就掉头
      if (onGround) {
        const aheadX = e.x + (e.vx > 0 ? e.w + 2 : -2);
        let hasGround = false;
        for (const plat of platforms) {
          if (aheadX >= plat.x && aheadX <= plat.x + plat.w &&
              e.y + e.h <= plat.y + 8 && e.y + e.h >= plat.y - 4) {
            hasGround = true;
            break;
          }
        }
        if (!hasGround) {
          e.vx = -e.vx;
          e.dir = -e.dir;
        }
      }

      // 动画
      e.animTimer++;
      if (e.animTimer >= 12) {
        e.animTimer = 0;
        e.frame = (e.frame + 1) % 2;
      }

      // 与玩家碰撞
      if (!player.dead && player.invincible <= 0 && collides(player, e)) {
        // 从上方踩死敌人
        if (player.vy > 0 && player.y + player.h - player.vy <= e.y + 12) {
          e.alive = false;
          e.squishTimer = 20;
          player.vy = -8;
          addScore(100);
        } else {
          killPlayer();
        }
      }
    }

    // 清理死亡敌人
    for (let i = enemies.length - 1; i >= 0; i--) {
      if (!enemies[i].alive && enemies[i].squishTimer <= 0) {
        enemies.splice(i, 1);
      }
    }

    // ---- 金币 ----
    for (const c of coins) {
      if (c.taken) continue;
      c.anim += 0.08;
      if (collides(player, c)) {
        c.taken = true;
        addCoin();
      }
    }

    // ---- 金币爆发 ----
    for (let i = coinBursts.length - 1; i >= 0; i--) {
      const b = coinBursts[i];
      b.vy += 0.5;
      b.y += b.vy;
      b.life--;
      if (b.life <= 0) coinBursts.splice(i, 1);
    }

    // ---- 旗帜 ----
    if (flag && !player.dead && collides(player, flag)) {
      clearLevel();
    }

    // ---- 摄像机 ----
    const targetCam = Math.max(0, Math.min(player.x - W * 0.4, LEVEL_WIDTH - W));
    cameraX += (targetCam - cameraX) * 0.12;
  }

  // ---- 渲染 ----
  function drawMario(x, y, facing, frame, dead) {
    ctx.save();
    ctx.translate(x + PLAYER_W / 2, y + PLAYER_H / 2);
    ctx.scale(facing, 1);

    // 身体
    ctx.fillStyle = '#e52521';
    ctx.fillRect(-11, -4, 22, 16);
    // 裤子
    ctx.fillStyle = '#2b58c4';
    ctx.fillRect(-11, 12, 22, 8);
    // 头
    ctx.fillStyle = '#ffcba4';
    ctx.beginPath();
    ctx.arc(0, -6, 9, 0, Math.PI * 2);
    ctx.fill();
    // 帽子
    ctx.fillStyle = '#e52521';
    ctx.beginPath();
    ctx.arc(0, -9, 9, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-9, -10, 18, 3);
    // 帽檐
    ctx.fillStyle = '#e52521';
    ctx.fillRect(2, -9, 12, 3);
    // M 标记
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 6px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('M', 7, -6.5);
    // 眼睛
    ctx.fillStyle = '#000';
    ctx.fillRect(2, -9, 3, 4);
    // 胡子
    ctx.fillStyle = '#6b3d1f';
    ctx.fillRect(2, -2, 6, 2);
    // 腿摆动
    if (!dead) {
      const legOffset = frame === 1 ? 3 : -3;
      ctx.fillStyle = '#2b58c4';
      ctx.fillRect(2, 18, 8, 4);
      ctx.fillRect(-2 + legOffset, 18, 8, 4);
      // 鞋子
      ctx.fillStyle = '#6b3d1f';
      ctx.fillRect(0, 21, 10, 3);
      ctx.fillRect(-4 + legOffset, 21, 10, 3);
    }

    ctx.restore();
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x + ENEMY_W / 2, e.y + ENEMY_H);
    ctx.scale(e.dir, 1);

    // 身体
    ctx.fillStyle = '#a0522d';
    ctx.beginPath();
    ctx.ellipse(0, -14, 16, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    // 脚
    ctx.fillStyle = '#5a3317';
    ctx.fillRect(-10, -2, 10, 3);
    ctx.fillRect(2, -2, 10, 3);
    // 眼睛
    ctx.fillStyle = '#fff';
    ctx.fillRect(-12, -20, 8, 8);
    ctx.fillRect(5, -20, 8, 8);
    ctx.fillStyle = '#000';
    const offset = e.frame === 1 ? 1 : 0;
    ctx.fillRect(-9 + offset, -18, 3, 4);
    ctx.fillRect(8 - offset, -18, 3, 4);
    // 眉毛
    ctx.strokeStyle = '#3a1a05';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, -23);
    ctx.lineTo(-4, -21);
    ctx.moveTo(12, -23);
    ctx.lineTo(4, -21);
    ctx.stroke();

    ctx.restore();
  }

  function drawSquishedEnemy(e) {
    ctx.fillStyle = '#a0522d';
    ctx.fillRect(e.x, e.y + e.h * 0.6, e.w, e.h * 0.4);
  }

  function drawCoin(c) {
    const scaleX = Math.cos(c.anim);
    ctx.save();
    ctx.translate(c.x + 8, c.y + 8);
    ctx.scale(scaleX, 1);
    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b8860b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function drawBrick(plat) {
    if (plat.type === 'used') {
      ctx.fillStyle = '#888';
      ctx.fillRect(plat.x, plat.y, TILE, TILE);
      return;
    }
    if (plat.type === '?') {
      ctx.fillStyle = '#c67b28';
      ctx.fillRect(plat.x, plat.y, TILE, TILE);
      ctx.strokeStyle = '#8b4513';
      ctx.lineWidth = 2;
      ctx.strokeRect(plat.x, plat.y, TILE, TILE);
      ctx.fillStyle = '#ffd700';
      ctx.fillRect(plat.x + TILE / 2 - 7, plat.y + TILE / 2 - 7, 14, 14);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', plat.x + TILE / 2, plat.y + TILE / 2 + 1);
      return;
    }
    // 普通砖块
    ctx.fillStyle = '#c67b28';
    ctx.fillRect(plat.x, plat.y, TILE, TILE);
    ctx.strokeStyle = '#8b4513';
    ctx.lineWidth = 2;
    ctx.strokeRect(plat.x, plat.y, TILE, TILE);
    ctx.strokeStyle = '#8b4513';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plat.x, plat.y + TILE / 2);
    ctx.lineTo(plat.x + TILE, plat.y + TILE / 2);
    ctx.moveTo(plat.x + TILE / 2, plat.y);
    ctx.lineTo(plat.x + TILE / 2, plat.y + TILE);
    ctx.stroke();
  }

  function drawGround(plat) {
    ctx.fillStyle = '#7a4a1d';
    ctx.fillRect(plat.x, plat.y, TILE, TILE);
    ctx.fillStyle = '#8bc34a';
    ctx.fillRect(plat.x, plat.y, TILE, 6);
    ctx.fillStyle = '#5a3a14';
    ctx.fillRect(plat.x, plat.y + 6, TILE, 2);
    // 草块纹理
    ctx.fillStyle = '#8bc34a';
    ctx.fillRect(plat.x + 4, plat.y + 2, 6, 4);
    ctx.fillRect(plat.x + 22, plat.y + 3, 6, 4);
    ctx.fillStyle = '#6d9534';
    ctx.fillRect(plat.x + 12, plat.y + 1, 8, 4);
  }

  function drawCloud(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.arc(24, -8, 26, 0, Math.PI * 2);
    ctx.arc(52, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBackground() {
    // 天空渐变
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#5c94fc');
    sky.addColorStop(1, '#a0d0ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // 云朵（视差效果）
    const scrollFactor = 0.3;
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 180 + 40 - cameraX * scrollFactor) % (W + 200) + W + 200) % (W + 200) - 100;
      drawCloud(cx, 50 + (i % 3) * 40, 1);
    }

    // 山丘（视差）
    ctx.fillStyle = 'rgba(46,125,50,0.5)';
    for (let i = 0; i < 8; i++) {
      const hx = ((i * 130 + 20 - cameraX * 0.5) % (W + 300) + W + 300) % (W + 300) - 150;
      ctx.beginPath();
      ctx.arc(hx, H, 60, Math.PI, 0);
      ctx.fill();
    }
  }

  function drawFlag() {
    if (!flag) return;
    // 旗杆
    ctx.fillStyle = '#bbb';
    ctx.fillRect(flag.x + 2, flag.y, 4, flag.h);
    // 旗杆顶球
    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.arc(flag.x + 4, flag.y + 4, 8, 0, Math.PI * 2);
    ctx.fill();
    // 旗帜
    ctx.fillStyle = '#2e7d32';
    ctx.beginPath();
    ctx.moveTo(flag.x + 6, flag.y + 8);
    ctx.lineTo(flag.x + 34, flag.y + 18);
    ctx.lineTo(flag.x + 6, flag.y + 28);
    ctx.closePath();
    ctx.fill();
    // 旗帜图标
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(flag.x + 17, flag.y + 18, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();

    ctx.save();
    ctx.translate(-cameraX, 0);

    // 地面
    for (const plat of platforms) {
      if (plat.type === 'ground') drawGround(plat);
      else drawBrick(plat);
    }

    // 金币
    for (const c of coins) {
      if (!c.taken) drawCoin(c);
    }

    // 金币爆发
    for (const b of coinBursts) {
      ctx.fillStyle = '#ffd700';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 旗帜
    drawFlag();

    // 敌人
    for (const e of enemies) {
      if (!e.alive) {
        if (e.squishTimer > 0) drawSquishedEnemy(e);
        continue;
      }
      drawEnemy(e);
    }

    // 玩家
    if (!player.dead) {
      if (player.invincible > 0 && Math.floor(player.invincible / 6) % 2 === 0) {
        // 无敌状态闪烁
      } else {
        drawMario(player.x, player.y, player.facing, player.frame, false);
      }
    } else {
      drawMario(player.x, player.y, 1, 0, true);
    }

    ctx.restore();
  }

  // ---- 主循环 ----
  let lastTime = 0;
  let acc = 0;

  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const delta = timestamp - lastTime;
    lastTime = timestamp;

    acc += delta;
    if (acc > 250) acc = 250; // 防止切后台后突然跳帧

    while (acc >= FRAME_MS) {
      update();
      acc -= FRAME_MS;
    }

    render();
    requestAnimationFrame(loop);
  }

  // ---- 启动 ----
  resetGame();
  requestAnimationFrame(loop);
})();
