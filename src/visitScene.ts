import { bearToScene, colors, drawBearScene, ink, type Character, type Workstation } from './bearScene';
import { drawHighFiveSprite, switchSpritesReady } from './characterSwitch';
import { clamp, mix, oval, smoothStep } from './drawUtils';
import { deskIdleExitPoseAt, deskIdlePoseAt, type BearIdlePose } from './idleActions';
import type { VisitMotion } from './friendTypes';

const neutralRub = { x: 0, y: 0, amount: 0 };
const anchor = bearToScene.transformPoint({ x: 120, y: 150 });

const ease = (time: number, from: number, to: number) => smoothStep((time - from) / (to - from));
const pulse = (time: number, start: number, rise: number, fall: number, stop: number) =>
  ease(time, start, rise) * (1 - ease(time, fall, stop));

function shade(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, alpha: number) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = '#654537';
  oval(ctx, x, y, width, 7);
  ctx.restore();
}

function drawPet(ctx: CanvasRenderingContext2D, workstation: Workstation, character: Character,
  x: number, y: number, towardRight: boolean, tilt: number, scale: number, pose: BearIdlePose | null,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt * (towardRight ? 1 : -1));
  ctx.scale(towardRight ? -scale : scale, scale);
  // The normal seated scene hides the feet behind the keyboard.
  ctx.fillStyle = colors[character].fur;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 6;
  for (const foot of [-51, 48]) {
    oval(ctx, foot, 103, 29, 18);
    ctx.stroke();
  }
  ctx.translate(-anchor.x, -anchor.y);
  drawBearScene(ctx, null, null, workstation, character, 'left', neutralRub, null, undefined, 0, pose, true);
  ctx.restore();
}

// Extend a rounded paw from the inner shoulder, in front of the two bodies.
function paw(ctx: CanvasRenderingContext2D, character: Character, x: number, y: number,
  direction: number, targetX: number, targetY: number, reach: number,
) {
  if (reach <= 0) return;
  const startX = x + direction * 21;
  const startY = y + 48;
  ctx.save();
  ctx.globalAlpha *= smoothStep(reach * 4);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.quadraticCurveTo(startX + direction * 20, startY + 13, mix(startX + direction * 13, targetX, reach),
    mix(startY + 12, targetY, reach));
  ctx.strokeStyle = ink;
  ctx.lineWidth = 27;
  ctx.stroke();
  ctx.strokeStyle = colors[character].fur;
  ctx.lineWidth = 20;
  ctx.stroke();
  ctx.restore();
}

function spark(ctx: CanvasRenderingContext2D, x: number, y: number, amount: number) {
  if (amount <= 0) return;
  ctx.save();
  ctx.globalAlpha *= amount;
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fff7e4';
  ctx.lineCap = 'round';
  for (const [dx, dy] of [[-22, -15], [0, -27], [22, -15]]) {
    ctx.beginPath();
    ctx.moveTo(x + dx * 0.55, y + dy * 0.55);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  }
  ctx.fillStyle = '#f3aa47';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = Math.PI * i / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? 13 : 4;
    const px = x + r * Math.cos(angle);
    const py = y + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#a75c31';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function teaPose(t: number, reduced: boolean, character: Character): BearIdlePose | null {
  const sipping = 1150 + clamp((t - 0.46) / 0.35) * 1450;
  const elapsed = t < 0.23 ? t / 0.23 * 1150 : sipping;
  const base = deskIdlePoseAt('boba', elapsed, reduced, character);
  if (base?.kind !== 'boba') return null;
  if (!reduced && t >= 0.82) {
    const exit = deskIdleExitPoseAt({ ...base, pose: { ...base.pose, textAlpha: 0 } }, (t - 0.82) / 0.18 * 800);
    return exit?.kind === 'boba' ? exit : null;
  }
  const toast = reduced ? 0 : pulse(t, 0.24, 0.33, 0.36, 0.47);
  return {
    kind: 'boba',
    pose: { ...base.pose, toast, textAlpha: 0, mouthLatch: base.pose.mouthLatch * (1 - toast),
      suck: base.pose.suck * (1 - toast) },
  };
}

export function drawVisitInteraction(ctx: CanvasRenderingContext2D, workstation: Workstation, motion: VisitMotion,
  guest: Character, host: Character, t: number, reduced: boolean,
) {
  const mixedHighFive = motion === 'highFive' && guest !== host && switchSpritesReady();
  if (reduced) t = motion === 'milkTea' ? 0.64 : 0.53;
  const hug = motion === 'hug' ? pulse(t, 0.03, 0.34, 0.7, 0.98) : 0;
  const lift = motion === 'highFive' ? pulse(t, 0.1, 0.41, 0.62, 0.9) : 0;
  const gap = motion === 'milkTea' ? 106 : mix(128, 73, hug) - 21 * lift;
  const y = 309 - 13 * lift;
  const scale = 0.64;
  const left = 300 - gap;
  const right = 300 + gap;
  const spriteBlend = mixedHighFive ? pulse(t, 0, 0.14, 0.88, 1) : 0;
  const toast = motion === 'milkTea';
  if (spriteBlend < 1) {
    ctx.save();
    ctx.globalAlpha *= 1 - spriteBlend;
    shade(ctx, left, 393, 57, 0.12);
    shade(ctx, right, 393, 57, 0.12);
    drawPet(ctx, workstation, guest, left, y, true, 0.13 * hug, scale, toast ? teaPose(t, reduced, guest) : null);
    drawPet(ctx, workstation, host, right, y, false, 0.13 * hug, scale, toast ? teaPose(t, reduced, host) : null);
    if (motion === 'highFive' && !mixedHighFive) {
      paw(ctx, guest, left, y, 1, 290, y + 14, lift);
      paw(ctx, host, right, y, -1, 310, y + 14, lift);
    }
    if (motion === 'hug') {
      const open = pulse(t, 0.04, 0.25, 0.77, 0.98);
      paw(ctx, guest, left, y, 1, right - 14, y + 54, open);
      paw(ctx, host, right, y, -1, left + 18, y + 67, open * 0.90);
    }
    ctx.restore();
  }
  if (spriteBlend > 0) {
    const mirror = guest === '布布';
    shade(ctx, 214, 392, 58, 0.12 * spriteBlend);
    shade(ctx, 384, 392, 58, 0.12 * spriteBlend);
    drawHighFiveSprite(ctx, clamp((t - 0.13) / 0.75), mirror ? 489 : 105, 29, 1.6, spriteBlend, mirror);
  }
  if (motion === 'highFive') {
    const contactX = mixedHighFive ? guest === '布布' ? 322 : 278 : 300;
    spark(ctx, contactX, mixedHighFive ? 311 : y + 5, pulse(t, 0.34, 0.50, 0.63, 0.85));
  }
  if (toast) spark(ctx, 300, 296, pulse(t, 0.29, 0.34, 0.37, 0.48));
  if (hug > 0.65) {
    ctx.save();
    ctx.globalAlpha *= smoothStep((hug - 0.65) / 0.35);
    ctx.font = '30px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('💗', 300, 124);
    ctx.restore();
  }
}
