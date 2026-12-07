const WIDTH = 480;
const HEIGHT = 800;
const RADIUS = 32;
const PLAYER_SCREEN_X = 90;
const GROUND_Y = 644;
const CEILING_Y = -10;

// The Android version used Box2D with 32 pixels per meter and an upward Y axis.
const FORWARD_SPEED = 6 * 32;
const FLAP_SPEED = -12 * 32;
const GRAVITY = 25 * 32;
const STEP = 1 / 60;
const RETRY_DELAY = 0.2;

const PILLAR_WIDTH = 96;
const PILLAR_HEIGHT = 384;
const HALF_GAP = 88;
const PILLAR_SPACING = 300;
const MIN_GAP_Y = 250;
const MAX_GAP_Y = 450;
const CLOUDS = [[100, 300], [300, 100], [500, 200], [800, 70]];
const CLOUD_REPEAT = 1000;
const SCORE_KEY = 'flying-mr-dandelion.hiscore';

const canvas = document.querySelector('#playfield');
const context = canvas.getContext('2d');
const scoreDisplay = document.querySelector('#score');
const prompt = document.querySelector('#prompt');
const control = document.querySelector('#control');

const artwork = {};
const sounds = {};
let audio;
let best = readBest();
let score;
let state;
let retryTime;
let player;
let pillars;
let nextPillarX;
let nextGapY;
let gapStep;

function readBest() {
  try {
    const saved = Number(localStorage.getItem(SCORE_KEY));
    return Number.isSafeInteger(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
}

function unlockAudio() {
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (!Audio) return;

  try {
    if (!audio) {
      audio = new Audio();
      for (const name of ['fly', 'fail']) {
        sounds[name] = fetch(`assets/sfx/${name}.wav`)
          .then(response => response.arrayBuffer())
          .then(bytes => audio.decodeAudioData(bytes))
          .catch(() => null);
      }
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  } catch {
    // Audio may be unavailable in an embedded browser.
  }
}

function playSound(name) {
  sounds[name]?.then(buffer => {
    if (!buffer || audio.state !== 'running') return;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start();
  });
}

function addPillar() {
  pillars.push({ x: nextPillarX, gapY: nextGapY, passed: false });
  nextPillarX += PILLAR_SPACING;
  nextGapY += gapStep;
  if (nextGapY === MIN_GAP_Y || nextGapY === MAX_GAP_Y) gapStep = -gapStep;
}

function reset() {
  player = { x: 200, y: 400, vy: 0 };
  pillars = [];
  nextPillarX = 650;
  nextGapY = MAX_GAP_Y;
  gapStep = -50;
  for (let i = 0; i < 3; i++) addPillar();

  state = 'ready';
  score = 0;
  scoreDisplay.textContent = `HISCORE: ${best}`;
  prompt.textContent = 'TAP TO PLAY';
}

function act() {
  if (control.disabled || document.hidden) return;
  unlockAudio();

  switch (state) {
    case 'ready':
      state = 'playing';
      scoreDisplay.textContent = score;
      prompt.textContent = '';
      break;
    case 'playing':
      player.vy = FLAP_SPEED;
      playSound('fly');
      break;
    case 'paused':
      state = 'playing';
      prompt.textContent = '';
      break;
    case 'finished':
      reset();
      break;
  }
}

function crash() {
  state = 'crashed';
  retryTime = RETRY_DELAY;
  player.vy = 0;
  if (score > best) {
    best = score;
    try {
      localStorage.setItem(SCORE_KEY, String(best));
    } catch {
      // Keep the best score in memory when browser storage is unavailable.
    }
  }
  playSound('fail');
}

function touchesPillar(left, top) {
  const nearestX = Math.max(left, Math.min(player.x, left + PILLAR_WIDTH));
  const nearestY = Math.max(top, Math.min(player.y, top + PILLAR_HEIGHT));
  return (player.x - nearestX) ** 2 + (player.y - nearestY) ** 2 <= RADIUS ** 2;
}

function update(dt) {
  if (state === 'ready' || state === 'paused') return;

  const playing = state === 'playing';
  if (playing) player.x += FORWARD_SPEED * dt;
  player.vy += GRAVITY * dt;
  player.y += player.vy * dt;

  if (player.y <= CEILING_Y + RADIUS) {
    player.y = CEILING_Y + RADIUS;
    player.vy = 0;
  }
  if (player.y >= GROUND_Y - RADIUS) {
    player.y = GROUND_Y - RADIUS;
    player.vy = 0;
    if (playing) crash();
  }

  if (state === 'crashed') {
    retryTime -= dt;
    if (retryTime <= 0) {
      state = 'finished';
      prompt.textContent = 'TAP TO RETRY';
    }
  }
  if (state !== 'playing') return;

  for (const pillar of pillars) {
    const left = pillar.x - PILLAR_WIDTH / 2;
    if (touchesPillar(left, pillar.gapY - HALF_GAP - PILLAR_HEIGHT)
        || touchesPillar(left, pillar.gapY + HALF_GAP)) {
      crash();
      return;
    }
    // The original scores when the whole dandelion leaves the 1px sensor.
    if (!pillar.passed && player.x - RADIUS > pillar.x + 0.5) {
      pillar.passed = true;
      score++;
      scoreDisplay.textContent = score;
      addPillar();
    }
  }

  if (pillars[0].x + PILLAR_WIDTH / 2 < player.x - PLAYER_SCREEN_X) {
    pillars.shift();
  }
}

function draw() {
  const cameraX = player.x - PLAYER_SCREEN_X;
  context.clearRect(0, 0, WIDTH, HEIGHT);

  const cloudWidth = artwork.cloud.width;
  const cloudHeight = artwork.cloud.height;
  const cloudOffset = ((cameraX + WIDTH / 2) * 0.2) % CLOUD_REPEAT;
  for (let x = -cloudOffset; x < WIDTH + cloudWidth / 2; x += CLOUD_REPEAT) {
    for (const [cloudX, cloudY] of CLOUDS) {
      context.drawImage(artwork.cloud, x + cloudX - cloudWidth / 2, cloudY - cloudHeight / 2);
    }
  }

  for (const pillar of pillars) {
    const left = pillar.x - cameraX - PILLAR_WIDTH / 2;
    if (left + PILLAR_WIDTH < 0 || left > WIDTH) continue;

    context.save();
    context.translate(left, pillar.gapY - HALF_GAP);
    context.scale(1, -1);
    context.drawImage(artwork.pillar, 0, 0, PILLAR_WIDTH, PILLAR_HEIGHT);
    context.restore();
    context.drawImage(artwork.pillar, left, pillar.gapY + HALF_GAP, PILLAR_WIDTH, PILLAR_HEIGHT);
  }

  const groundWidth = artwork.ground.width;
  for (let x = -(cameraX % groundWidth); x < WIDTH; x += groundWidth) {
    context.drawImage(artwork.ground, x, GROUND_Y);
  }

  const size = RADIUS * 2;
  const frame = player.vy > 0.32 ? 1 : 0;
  context.drawImage(artwork.dandelion, frame * size, 0, size, size,
    PLAYER_SCREEN_X - RADIUS, player.y - RADIUS, size, size);
}

function resize() {
  const bounds = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(bounds.width * window.devicePixelRatio));
  canvas.height = Math.max(1, Math.round(bounds.height * window.devicePixelRatio));
  context.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
  draw();
}

let lastFrame;
let lag = 0;

function frame(now) {
  if (lastFrame !== undefined && !document.hidden) {
    lag += Math.min((now - lastFrame) / 1000, 0.1);
    while (lag >= STEP) {
      update(STEP);
      lag -= STEP;
    }
    draw();
  }
  lastFrame = now;
  requestAnimationFrame(frame);
}

async function load() {
  await Promise.all(['cloud', 'dandelion', 'ground', 'pillar'].map(async name => {
    const image = new Image();
    image.src = `assets/gfx/${name}.png`;
    await image.decode();
    artwork[name] = image;
  }));

  reset();
  control.disabled = false;
  control.addEventListener('click', act);
  document.addEventListener('keydown', event => {
    if (event.code !== 'Space' && event.code !== 'ArrowUp') return;
    if (event.target instanceof HTMLAnchorElement || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!event.repeat) act();
  });
  document.addEventListener('visibilitychange', () => {
    lastFrame = undefined;
    lag = 0;
    if (document.hidden && state === 'playing') {
      state = 'paused';
      prompt.textContent = 'TAP TO RESUME';
    }
  });

  resize();
  new ResizeObserver(resize).observe(canvas);
  requestAnimationFrame(frame);
}

load().catch(error => {
  prompt.textContent = 'COULD NOT LOAD GAME';
  console.error(error);
});
