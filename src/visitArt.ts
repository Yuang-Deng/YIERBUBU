import type { Character } from './bearScene';
import { drawVisitGreeting, switchArtReady } from './characterSwitch';

// The front, profile and back share the registered feet of the project's model sheet.
// The eyes and mouth are a separate cel so a small glance can keep the head facing the table.
const forms = new Image();
forms.src = new URL('./assets/visit-forms.webp', import.meta.url).href;

export const visitArtReady = () => Promise.all([forms.decode(), switchArtReady()]);

export function onVisitArtLoad(render: () => void) {
  forms.addEventListener('load', render, { once: true });
}

export type VisitCel = 'stand' | 'wave' | 'ready' | 'clap' | 'seat' | 'threshold' | 'lookBack' | 'back';

function form(ctx: CanvasRenderingContext2D, who: Character, col: number, top = 0, height = 298) {
  ctx.drawImage(forms, col * 250, (who === '一二' ? 0 : 298) + top, 250, height, -125, top - 293, 250, height);
}

function face(ctx: CanvasRenderingContext2D, who: Character, gaze: number, blink: number) {
  const y = who === '一二' ? 0 : 298;
  for (const [x, width] of [[0, 108], [108, 34], [142, 108]]) {
    ctx.save();
    ctx.translate(gaze * 9, x === 108 ? 0 : -132);
    if (x !== 108 && blink > 0.8) {
      const centre = x ? 40 : -40;
      ctx.strokeStyle = '#48241c';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(centre - 9, 1);
      ctx.quadraticCurveTo(centre, -8, centre + 9, 1);
      ctx.stroke();
      ctx.restore();
      continue;
    }
    if (x !== 108) ctx.scale(1, 1 - blink * 0.86);
    ctx.drawImage(forms, 250 + x, y, width, 298, x - 125, x === 108 ? -293 : -161, width, 298);
    ctx.restore();
  }
}

export function drawVisitPet(ctx: CanvasRenderingContext2D, who: Character, cel: VisitCel, x: number,
  floor: number, scale: number, right: boolean, tilt = 0, squash = 0, gaze = 0, blink = 0, pawAngle = -0.68) {
  if (!forms.complete || !forms.naturalWidth) return;
  ctx.save();
  ctx.translate(x, floor);
  ctx.scale(right ? scale : -scale, scale);
  ctx.rotate(tilt);
  // Sink into the gesture without stretching the face or the body.
  ctx.translate(0, squash * 55);
  if (cel === 'stand' || cel === 'wave' || cel === 'ready' || cel === 'clap') {
    drawVisitGreeting(ctx, who, cel);
    if (cel === 'clap' || cel === 'wave') drawForepaw(ctx, who, 50, -69, true, pawAngle, 1.09);
  } else if (cel === 'back') {
    form(ctx, who, 3);
  } else if (cel === 'lookBack' || cel === 'threshold') {
    if (cel === 'threshold') {
      ctx.scale(-1, 1);
      form(ctx, who, 2);
    } else {
      // The planted hindquarters and tail are seen from behind, the face in profile.
      ctx.save();
      const rump = new Path2D('M -51 -98 L 50 -98 L 72 -56 L 111 -35 L 111 4 L -105 4 L -105 -38 L -70 -58 Z');
      ctx.clip(rump); form(ctx, who, 3); ctx.restore();
      form(ctx, who, 2, 0, 223);
    }
  } else {
    form(ctx, who, 0);
    face(ctx, who, gaze, blink);
  }
  ctx.restore();
}

// A short, curved forepaw turns at the shoulder. Its length stays constant throughout the gesture.
export function drawForepaw(ctx: CanvasRenderingContext2D, who: Character, x: number, y: number,
  right: boolean, angle: number, scale: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(right ? scale : -scale, scale);
  ctx.rotate(angle);
  ctx.strokeStyle = '#49251c';
  ctx.fillStyle = who === '一二' ? '#fffefd' : '#e3ae93';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const paw = new Path2D('M -4 -6 Q 4 -11 15 -8 Q 31 -7 33 2 Q 34 13 21 15 Q 5 16 -4 7');
  ctx.fill(paw); ctx.stroke(paw);
  ctx.restore();
}
