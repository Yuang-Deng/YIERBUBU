import {
  bearToScene, drawBearScene, drawWorkstation, ink,
  type Character, type Workstation,
} from './bearScene';
import { drawVisitPet } from './visitArt';
import { drawWalkingPet } from './characterSwitch';
import { clamp, mix, oval, plateau, smoothStep } from './drawUtils';

export const departMs = 1220;
export const visitTransitionMs = 2230;
export const returnWaitMs = 1170;
export const beat = (t: number, a: number, b: number) => smoothStep((t - a) / (b - a));
const doorFrame = new Path2D('M 409 411 L 409 253 C 409 151 580 151 580 253 L 580 411 Z');
const doorOpening = new Path2D('M 418 407 L 418 253 C 418 164 571 164 571 253 L 571 407 Z');
const doorLeaf = new Path2D('M 0 0 L 0 -155 C 0 -241 -151 -241 -151 -155 L -151 0 Z');

export function drawDoor(ctx: CanvasRenderingContext2D, onLeft: boolean, open: number, opacity: number,
  inside?: () => void): void {
  if (opacity <= 0) return;
  ctx.save();
  ctx.globalAlpha *= opacity;
  if (onLeft) { ctx.translate(600, 0); ctx.scale(-1, 1); }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#d5a571';
  ctx.fill(doorFrame);
  ctx.stroke(doorFrame);
  const light = ctx.createLinearGradient(418, 180, 558, 410);
  light.addColorStop(0, '#bd865b');
  light.addColorStop(1, '#ffe4a9');
  ctx.fillStyle = light;
  ctx.fill(doorOpening);
  if (inside) {
    ctx.save();
    ctx.clip(doorOpening);
    if (onLeft) { ctx.translate(600, 0); ctx.scale(-1, 1); }
    inside();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(571, 407);
  const angle = open * 1.37;
  ctx.transform(Math.cos(angle), -Math.sin(angle) * 0.15, 0, 1, 0, 0);
  ctx.fillStyle = '#ebc18e';
  ctx.fill(doorLeaf);
  ctx.stroke(doorLeaf);
  ctx.save();
  ctx.clip(doorLeaf);
  ctx.strokeStyle = '#c7996d';
  ctx.lineWidth = 1.7;
  for (const x of [-102, -50]) {
    ctx.beginPath(); ctx.moveTo(x, -227); ctx.lineTo(x, -2); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#f9d687';
  oval(ctx, -132, -119, 7, 7);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

export function drawSoloAtDesk(ctx: CanvasRenderingContext2D, character: Character, desk: Workstation, opacity: number) {
  if (opacity <= 0) return;
  ctx.save();
  ctx.globalAlpha *= opacity;
  drawBearScene(ctx, null, null, desk, character, 'left', { amount: 0, x: 0, y: 0 }, null, undefined, 0);
  ctx.restore();
}

const homeX = bearToScene.transformPoint({ x: 120, y: 150 }).x;

// Characters inside the threshold are painted between the opening and the moving leaf.
export function drawHomeTrip(ctx: CanvasRenderingContext2D, character: Character, desk: Workstation,
  outbound: number, returning: boolean): void {
  const t = clamp(outbound);
  const stand = beat(t, 0, 0.18);
  const reach = beat(t, 0.08, 0.33);
  const pass = beat(t, 0.44, 0.81);
  const x = mix(homeX, 373, reach) + 124 * pass;
  const ground = mix(426, 397, reach) - 7 * pass;
  const cel = pass > 0.76 ? 'back' : t > 0.40 ? 'lookBack' : 'threshold';
  const turn = returning
    ? () => drawWalkingPet(ctx, character, x, ground, mix(1.12, 0.88, pass), false, (1 - pass) * 13)
    : () => drawVisitPet(ctx, character, cel, x, ground, mix(0.79, 0.60, pass),
      true, Math.sin(pass * Math.PI * 3) * 0.035);
  const through = pass > 0.74;
  drawDoor(ctx, false, plateau(t, 0.27, 0.53, 0.78, 0.98), beat(t, 0.02, 0.18),
    through ? turn : undefined);
  drawSoloAtDesk(ctx, character, desk, 1 - stand);
  if (stand > 0 && !through) {
    ctx.save(); ctx.globalAlpha *= stand;
    if (t < 0.28) {
      drawWalkingPet(ctx, character, x, ground, mix(1.70, 1.12, reach), !returning, reach * 13);
    } else turn();
    ctx.restore();
  }
  drawWorkstation(ctx, desk, character, 1 - stand);
}
