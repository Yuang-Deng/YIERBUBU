import {
  bearToScene, colors, drawCompanion, drawCompanionCatPaw, ink,
  type Character, type CompanionPose,
} from './bearScene';
import { clamp, mix, oval, smoothStep } from './drawUtils';
import type { VisitMotion } from './friendTypes';

export const visitTransitionMs = 720;
const anchor = bearToScene.transformPoint({ x: 120, y: 150 });
const seatY = 319;
const seatScale = 0.70;
const guestX = 185;
const hostX = 415;
const ease = (t: number, from: number, to: number) => smoothStep((t - from) / (to - from));
const pulse = (t: number, start: number, rise: number, fall: number, stop: number) =>
  ease(t, start, rise) * (1 - ease(t, fall, stop));

function drawDesk(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#dba978';
  ctx.beginPath();
  ctx.roundRect(63, 415, 22, 61, 8);
  ctx.roundRect(515, 415, 22, 61, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e6b886';
  ctx.beginPath();
  ctx.roundRect(32, 374, 536, 70, 20);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f8dfb2';
  ctx.beginPath();
  ctx.moveTo(67, 360);
  ctx.lineTo(533, 360);
  ctx.quadraticCurveTo(546, 360, 551, 372);
  ctx.lineTo(566, 408);
  ctx.quadraticCurveTo(571, 425, 552, 427);
  ctx.lineTo(48, 427);
  ctx.quadraticCurveTo(29, 425, 34, 408);
  ctx.lineTo(49, 372);
  ctx.quadraticCurveTo(54, 360, 67, 360);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawCup(ctx: CanvasRenderingContext2D, x: number, y: number, tint: string, lift: number, character: Character) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 3;
  ctx.strokeStyle = ink;
  ctx.lineCap = 'round';
  ctx.fillStyle = tint;
  ctx.beginPath();
  ctx.ellipse(24, 9, 9, 10, 0, 0, Math.PI * 2);
  ctx.stroke();
  const cup = new Path2D('M -24 0 Q -25 28 -15 30 Q 0 35 15 30 Q 25 28 24 0 Z');
  ctx.fill(cup);
  ctx.stroke(cup);
  ctx.fillStyle = '#fff9e9';
  oval(ctx, 0, 0, 24, 7);
  ctx.stroke();
  ctx.fillStyle = '#b7864e';
  oval(ctx, 0, 1, 19, 3.4);
  if (lift > 0) {
    ctx.fillStyle = colors[character].fur;
    for (const side of [-1, 1]) {
      oval(ctx, side * 22, 16, 9, 11, side * 0.28);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCat(ctx: CanvasRenderingContext2D, time: number, petted: number, reduced: boolean) {
  const breathe = reduced ? 0 : Math.sin(time / 900) * 0.8;
  const arch = petted * (3 + Math.sin(time / 250) * 1.2);
  ctx.save();
  ctx.fillStyle = '#dfbda0';
  oval(ctx, 303, 394, 64, 8);
  ctx.translate(0, breathe - arch);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // The curled tail sits behind the little loaf-shaped body.
  const tail = new Path2D(`M 333 380 C 360 381 362 ${363 - petted * 16} 350 ${359 - petted * 16}`);
  ctx.lineWidth = 12;
  ctx.stroke(tail);
  ctx.strokeStyle = '#e7b47d';
  ctx.lineWidth = 6;
  ctx.stroke(tail);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.2;
  ctx.fillStyle = '#f2cb99';
  oval(ctx, 311, 373, 38, 20 + arch * 0.4);
  ctx.stroke();
  const head = new Path2D('M 250 369 L 251 342 Q 252 337 257 341 L 270 350 Q 282 347 291 351 '
    + 'L 302 342 Q 307 338 308 345 L 309 370 Q 309 387 280 388 Q 250 387 250 369 Z');
  ctx.fill(head);
  ctx.stroke(head);
  ctx.fillStyle = '#e6ac80';
  const ears = new Path2D('M 255 345 L 256 357 L 265 352 Z M 302 347 L 295 353 L 305 357 Z');
  ctx.fill(ears);
  ctx.strokeStyle = '#c69058';
  ctx.lineWidth = 3;
  for (const x of [273, 281, 289]) {
    ctx.beginPath(); ctx.moveTo(x, 351); ctx.lineTo(x - 1, 357); ctx.stroke();
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(261, 368); ctx.quadraticCurveTo(266, 372, 270, 368);
  ctx.moveTo(289, 368); ctx.quadraticCurveTo(294, 372, 298, 368);
  ctx.moveTo(275, 378); ctx.quadraticCurveTo(279, 381, 282, 377);
  ctx.quadraticCurveTo(285, 381, 289, 378);
  ctx.stroke();
  ctx.fillStyle = ink;
  oval(ctx, 282, 373, 2.5, 1.7);
  ctx.fillStyle = '#f2cb99';
  for (const x of [266, 301, 326]) {
    oval(ctx, x, 389, 8, 4.5);
    ctx.stroke();
  }
  ctx.restore();
}

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, amount: number) {
  if (amount <= 0) return;
  ctx.save();
  ctx.translate(x, y - amount * 5);
  ctx.scale(0.7 + amount * 0.3, 0.7 + amount * 0.3);
  ctx.globalAlpha *= amount;
  ctx.fillStyle = '#f5aab6';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.8;
  const path = new Path2D('M 0 12 C -26 -3 -15 -23 0 -11 C 15 -23 26 -3 0 12');
  ctx.fill(path); ctx.stroke(path);
  ctx.restore();
}

function contact(ctx: CanvasRenderingContext2D, x: number, y: number, amount: number) {
  ctx.save();
  ctx.globalAlpha *= amount;
  ctx.strokeStyle = '#bd854c';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (const [dx, dy] of [[-14, -10], [0, -19], [14, -10]]) {
    ctx.beginPath(); ctx.moveTo(x + dx * 0.65, y + dy * 0.65); ctx.lineTo(x + dx, y + dy); ctx.stroke();
  }
  ctx.restore();
}

export interface VisitSceneMotion { kind: VisitMotion; progress: number }

export function drawVisitScene(ctx: CanvasRenderingContext2D,
  guest: Character, host: Character, elapsed: number, leaving: boolean, reduced: boolean,
  motion: VisitSceneMotion | null = null,
): void {
  // Even stale local preview/interaction state cannot show affection for matching characters.
  if (guest === host && (motion?.kind === 'hug' || motion?.kind === 'snuggle')) motion = null;
  const transition = reduced ? 1 : ease(elapsed, 0, visitTransitionMs);
  const seated = motion ? 1 : leaving ? 1 - transition : transition;
  const t = motion ? reduced ? 0.53 : clamp(motion.progress) : 0;
  const fullBody = motion && ['highFive', 'wave', 'hug', 'snuggle'].includes(motion.kind);
  const standing = fullBody ? pulse(t, 0, 0.16, 0.84, 1) : 0;
  const hug = motion?.kind === 'hug' ? pulse(t, 0.18, 0.40, 0.66, 0.85) : 0;
  const snuggle = motion?.kind === 'snuggle' ? pulse(t, 0.18, 0.40, 0.67, 0.85) : 0;
  const highFive = motion?.kind === 'highFive' ? pulse(t, 0.20, 0.40, 0.53, 0.78) : 0;
  const wave = motion?.kind === 'wave' ? pulse(t, 0.22, 0.33, 0.66, 0.81) : 0;
  const pet = motion?.kind === 'petCat' ? pulse(t, 0.10, 0.30, 0.73, 0.94) : 0;
  const sip = motion?.kind === 'milkTea' ? pulse(t, 0.10, 0.32, 0.68, 0.94) : 0;
  const together = hug * 64 + snuggle * 16 + highFive * 30 + pet * 16;
  const walking = fullBody ? pulse(t, 0.17, 0.22, 0.30, 0.40) + pulse(t, 0.67, 0.72, 0.79, 0.85) : 0;
  const step = Math.sin(t * Math.PI * 20) * walking;
  const bounce = highFive * Math.sin(pulse(t, 0.35, 0.44, 0.47, 0.6) * Math.PI / 2) * 4;
  const breathe = reduced || motion ? 0 : Math.sin(elapsed / 1100) * 0.7 * seated;
  const eyeOpen = (offset: number) => reduced ? 1 : 1 - pulse((elapsed + offset) % 4700, 4000, 4110, 4180, 4300);
  const poseFor = (partner: Character, offset: number): CompanionPose => ({
    partner, step: offset ? -step : step, raisePaw: Math.max(highFive, wave),
    wave: reduced ? 0 : Math.sin(t * Math.PI * 12 + offset) * wave * 12,
    embrace: hug, turnBack: offset === 0 ? hug : 0,
    eyesOpen: Math.max(snuggle, hug, sip) > 0.65 ? 0 : eyeOpen(offset),
    gazeX: -3 * seated + (offset ? hug * 18 : 0), headTilt: highFive * 12 - snuggle * 7 + pet * 3,
    headDip: sip * 8 + pet * 3, headOut: Math.max(highFive, wave) * 12 + pet * 8, busyPaws: sip > 0.01, petPaw: pet > 0,
  });
  const guestPose = poseFor(host, 0);
  const hostPose = poseFor(guest, 600);
  const pawLayers: (() => void)[] = [];
  const drawPet = (character: Character, x: number, y: number, scale: number, mirror: boolean,
    tilt: number, pose: CompanionPose, alpha: number, petPhase: number) => {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(mirror ? -scale : scale, scale);
    ctx.translate(-anchor.x, -anchor.y);
    const transform = ctx.getTransform();
    drawCompanion(ctx, character, pose);
    if (pet > 0) pawLayers.push(() => {
      ctx.save(); ctx.setTransform(transform);
      drawCompanionCatPaw(ctx, character, pet, reduced ? 0 : Math.sin(t * Math.PI * 10 + petPhase) * 3);
      ctx.restore();
    });
    ctx.restore();
  };
  const scale = mix(seatScale, 0.66, standing);
  const sway = reduced ? 0 : Math.sin(t * Math.PI * 8) * 0.018 * hug;
  const drawGuest = () => drawPet(guest, mix(-130, guestX, seated) + together,
    seatY + breathe - bounce + hug * 19 - Math.abs(step), scale, true, sway, guestPose, seated, 0);
  const drawHost = () => drawPet(host, mix(anchor.x, hostX, seated) - together,
    mix(anchor.y, seatY, seated) - breathe - bounce - hug * 10 - Math.abs(step),
    mix(1, scale, seated), false, sway, hostPose, 1, Math.PI);
  if (standing > 0) {
    ctx.save(); ctx.globalAlpha *= standing * 0.08; ctx.fillStyle = ink;
    oval(ctx, guestX + together, 407 + hug * 19, 49, 7);
    oval(ctx, hostX - together, 407 - hug * 10, 49, 7); ctx.restore();
  }
  // The nearer, back-facing partner naturally occludes the far partner's torso and arm.
  if (hug > 0) { drawHost(); drawGuest(); }
  else { drawGuest(); drawHost(); }
  ctx.save();
  ctx.globalAlpha *= seated;
  ctx.translate(0, standing * 190);
  drawDesk(ctx);
  for (const x of [175, 425]) {
    ctx.fillStyle = '#e9c699'; oval(ctx, x, 404, 35, 5);
  }
  drawCat(ctx, reduced ? 0 : motion ? t * 4600 : elapsed, pet, reduced);
  drawCup(ctx, 175, 377 - sip * 91, '#d8e5d7', sip, guest);
  drawCup(ctx, 425, 377 - sip * 91, '#f5d9cf', sip, host);
  ctx.restore();
  for (const drawPaw of pawLayers) drawPaw();
  heart(ctx, 300, 117, Math.max(hug, snuggle) * pulse(t, 0.35, 0.47, 0.67, 0.83));
  if (motion?.kind === 'highFive') contact(ctx, 300, 297, pulse(t, 0.38, 0.42, 0.49, 0.6));
}
