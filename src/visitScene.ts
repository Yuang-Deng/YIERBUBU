import { bearToScene, drawWorkstation, ink, type Character, type Workstation } from './bearScene';
import { bell, clamp, mix, oval, plateau } from './drawUtils';
import type { VisitInteraction, VisitMotion } from './friendTypes';
import { beat, drawDoor, drawSoloAtDesk, visitTransitionMs } from './visitTravel';
import { drawForepaw, drawVisitPet, type VisitCel } from './visitArt';
import { floorPlay, tablePlay } from './visitPlay';
import { drawHighFiveSprite, drawWalkingPet } from './characterSwitch';

export { visitArtReady } from './visitArt';

const affectionate = new Set<VisitMotion>(['hug', 'snuggle', 'carry', 'ride', 'bath', 'pat', 'kiss']);
const standingPlay = new Set<VisitMotion>(['carry', 'ride', 'bath', 'pat', 'kiss', 'chase', 'dance', 'photo']);
const seatX = [184, 416];
const floor = 412;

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

function drawCup(ctx: CanvasRenderingContext2D, x: number, y: number, tint: string) {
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
  ctx.restore();
}

function drawCat(ctx: CanvasRenderingContext2D, time: number, petted: number, reduced: boolean, x: number, turn: number) {
  const breathe = reduced ? 0 : Math.sin(time / 900) * 0.8;
  const arch = petted * (3 + Math.sin(time / 250) * 1.2);
  ctx.save();
  ctx.fillStyle = '#dfbda0';
  oval(ctx, 303 + x, 394, 58, 5);
  ctx.translate(x, breathe - arch);
  // The cat turns its face towards the second hand while its feet stay on the tabletop.

  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // The curled tail sits behind the little loaf-shaped body.
  const reach = 1 - 2 * turn;
  const root = 304 + 29 * reach;
  const flick = reduced ? 0 : bell(time % 11800, 7300, 8500, 9900) * Math.sin((time % 11800 - 7300) / 535);
  const tail = new Path2D(`M ${root} 380 C ${root + 26 * reach} 381 ${root + (34 + flick * 8) * reach} ${362 - petted * 17} ${root + (20 + flick * 12) * reach} ${358 - petted * 18 - flick * 7}`);
  ctx.lineWidth = 12;
  ctx.stroke(tail);
  ctx.strokeStyle = '#e7b47d';
  ctx.lineWidth = 6;
  ctx.stroke(tail);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.2;
  ctx.fillStyle = '#f2cb99';
  oval(ctx, 311 - turn * 21, 373, 38, 20 + arch * 0.4);
  ctx.stroke();
  ctx.save();
  const listen = reduced ? 0 : bell(time % 16700, 2500, 3250, 4600);
  ctx.translate(turn * 42 + 280, 375);
  ctx.rotate(-0.085 * listen + 0.055 * petted);
  ctx.translate(-280, -375 + listen * -2);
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
  ctx.restore();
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

export interface VisitSceneMotion extends Pick<VisitInteraction, 'initiator' | 'arrivalGreeting'> {
  kind: VisitMotion;
  progress: number;
}

function drawSteam(ctx: CanvasRenderingContext2D, x: number, y: number, strength: number, t: number) {
  if (strength <= 0) return;
  ctx.save();
  ctx.globalAlpha *= strength * 0.65;
  ctx.strokeStyle = '#bb8c71';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const drift = Math.sin(t * 25 + side) * 3;
    ctx.beginPath();
    ctx.moveTo(x + side * 6, y - 6);
    ctx.bezierCurveTo(x + side * 9 + drift, y - 12, x + drift, y - 13, x + side * 5, y - 21);
    ctx.stroke();
  }
  ctx.restore();
}

interface Actor {
  x: number;
  y: number;
  scale: number;
  tilt: number;
  squash: number;
  cel: VisitCel;
  sip: number;
  stroke: number;
  gaze: number;
  blink: number;
  pawAngle: number;
}

function seated(i: number, elapsed: number, idle = 0): Actor {
  const cycle = elapsed % 44800;
  const offset = i * 970;
  const look = i ? plateau(cycle, 6400, 6980, 7680, 8300) : plateau(cycle, 5940, 6550, 7780, 8500);
  const teaTime = i ? 29500 : 10300;
  const catTime = i ? 17400 : 36400;
  const sip = plateau(cycle - teaTime, 0, 950, 2350, 3430) * idle;
  const stroke = plateau(cycle - catTime, 0, 760, 2380, 3350) * idle;
  const near = look * idle;
  const blink = bell((elapsed + offset) % 5380, 3560, 3660, 3790);
  return { x: seatX[i] + (i ? -1 : 1) * stroke * 8, y: floor + Math.sin((elapsed + offset) / 1090) * idle * 0.7,
    scale: 0.99, tilt: near * 0.021 + stroke * 0.039 + sip * 0.025, squash: 0.018 * sip,
    cel: 'seat', sip, stroke, pawAngle: -0.68, gaze: near + stroke * 0.6, blink: Math.max(blink * idle, sip * 0.79) };
}

function paintActor(ctx: CanvasRenderingContext2D, who: Character, i: number, a: Actor) {
  drawVisitPet(ctx, who, a.cel, a.x, a.y, a.scale, i === 0, a.tilt, a.squash, a.gaze, a.blink, a.pawAngle);
}

function drawTable(ctx: CanvasRenderingContext2D, actors: Actor[], clock: number, reduced: boolean,
  characters: Character[], visible: number) {
  if (visible <= 0) return;
  ctx.save();
  ctx.globalAlpha *= visible;
  ctx.translate(0, (1 - visible) * 115);
  drawDesk(ctx);
  const catX = -16 * actors[0].stroke + 16 * actors[1].stroke;
  const turn = actors[1].stroke;
  drawCat(ctx, clock, Math.max(actors[0].stroke, actors[1].stroke), reduced, catX, turn);
  for (const [i, a] of actors.entries()) {
    const side = i === 0 ? 1 : -1;
    const x = mix(seatX[i] - side * 11, a.x + side * 7, a.sip);
    const y = mix(377, a.y - 86 + a.sip * 1.7 * Math.sin(clock / 380), a.sip);
    ctx.fillStyle = '#e9c699';
    oval(ctx, seatX[i] - side * 11, 403, 28, 4);
    ctx.save(); ctx.translate(x, y); ctx.scale(0.84, 0.84);
    drawCup(ctx, 0, 0, i ? '#f5d9cf' : '#d8e5d7'); ctx.restore();
    drawSteam(ctx, x, y, a.sip, clock / 4200 + i);
    if (a.sip > 0) {
      for (const edge of [-1, 1]) {
        ctx.save();
        ctx.globalAlpha *= a.sip;
        const shoulderX = a.x + edge * 39;
        const shoulderY = a.y - 55;
        const angle = Math.atan2(y + 12 - shoulderY, Math.abs(x + edge * 17 - shoulderX));
        drawForepaw(ctx, characters[i], shoulderX, shoulderY, edge < 0, angle, 0.86);
        ctx.restore();
      }
    }
    if (a.stroke > 0) {
      const rub = Math.sin(clock / 290 + i) * 0.16;
      ctx.save();
      ctx.globalAlpha *= a.stroke;
      drawForepaw(ctx, characters[i], a.x + side * 46, a.y - 65, i === 0, 0.57 - a.stroke * (0.48 + rub), 0.98);
      ctx.restore();
    }
  }
  ctx.restore();
}

function shade(ctx: CanvasRenderingContext2D, x: number, y: number, alpha: number) {
  ctx.save(); ctx.globalAlpha *= 0.09 * alpha; ctx.fillStyle = ink;
  oval(ctx, x, y + 2, 41, 5); ctx.restore();
}

function reception(ctx: CanvasRenderingContext2D, guest: Character, host: Character, desk: Workstation,
  progress: number, leaving: boolean, useTable: boolean) {
  const t = clamp(progress);
  const change = beat(t, 0.22, 0.44);
  const walk = beat(t, 0.62, 0.89);
  const sit = useTable ? beat(t, 0.84, 1) : 0;
  const threshold = beat(t, 0.42, 0.65);
  const guestX = mix(97, 127, threshold) + (seatX[0] - 127) * walk;
  const hostX = mix(bearToScene.transformPoint({ x: 120, y: 150 }).x, seatX[1], change);
  // Inside and outside the doorway use the same walk, so passing the jamb never flips the visitor.
  const entering = () => drawWalkingPet(ctx, guest, guestX, mix(394, floor, threshold),
    mix(0.92, 1.31, beat(t, 0.42, 0.86)), true, beat(t, 0.37, 0.89) * 17);
  const atDoor = leaving
    ? () => drawVisitPet(ctx, guest, threshold < 0.31 ? 'back' : 'lookBack', guestX,
      mix(394, floor, threshold), mix(0.60, 0.77, threshold), true)
    : entering;
  drawDoor(ctx, true, plateau(t, 0.35, 0.53, 0.73, 0.89), plateau(t, 0.23, 0.36, 0.85, 0.97),
    t < 0.60 ? atDoor : undefined);
  drawSoloAtDesk(ctx, host, desk, 1 - change);
  ctx.save(); ctx.globalAlpha *= change;
  const hello = plateau(t, 0.47, 0.57, 0.71, 0.86);
  drawVisitPet(ctx, host, sit > 0.5 ? 'seat' : hello > 0.25 ? 'wave' : 'stand',
    hostX, floor, mix(1.26, 1.03, change), false, hello * (0.035 + Math.sin(t * 50) * 0.024));
  ctx.restore();
  if (t >= 0.60 && walk < 0.16) {
    atDoor();
  } else if (walk >= 0.16 && walk < 0.96) {
    if (leaving) drawWalkingPet(ctx, guest, guestX, floor, mix(1.03, 1.32, walk), false, (1 - walk) * 15);
    else entering();
  } else if (walk >= 0.96) {
    const cel = sit > 0.5 ? 'seat' : leaving ? 'wave' : 'stand';
    drawVisitPet(ctx, guest, cel, guestX, floor, 1.03, true, leaving ? -0.035 : 0);
  }
  drawWorkstation(ctx, desk, host, 1 - change);
  drawTable(ctx, [seated(0, 0), seated(1, 0)], 0, true, [guest, host], sit);
}

export function drawVisitScene(ctx: CanvasRenderingContext2D, guest: Character, host: Character,
  desk: Workstation, elapsed: number, leaving: boolean, reduced: boolean, motion: VisitSceneMotion | null, leaveStanding = false): void {
  if (leaving || (!reduced && elapsed < visitTransitionMs)) {
    const travel = reduced ? 1 : clamp(elapsed / visitTransitionMs);
    reception(ctx, guest, host, desk, leaving ? 1 - travel : travel, leaving, leaving ? !leaveStanding : !motion?.arrivalGreeting);
    return;
  }
  drawTogether(ctx, guest, host, elapsed, reduced, motion);
}

export function drawTogether(ctx: CanvasRenderingContext2D, guest: Character, host: Character,
  elapsed: number, reduced: boolean, motion: VisitSceneMotion | null) {
  if (guest === host && motion && affectionate.has(motion.kind)) motion = null;
  const t = motion ? clamp(motion.progress) : 0;
  const kind = motion?.kind;
  const affection = kind === 'hug' || kind === 'snuggle';
  const standing = motion?.arrivalGreeting ? 1 - beat(t, 0.86, 1)
    : affection || kind === 'highFive' || kind === 'wave' ? plateau(t, 0, 0.14, 0.84, 1) : 0;
  const together = affection ? plateau(t, 0.09, 0.42, 0.69, 0.98) : 0;
  const originalTap = kind === 'highFive' && guest !== host;
  const paired = originalTap && t > 0.175 && t < 0.85;
  const clock = reduced ? 0 : elapsed;
  const quiet = reduced ? 0 : motion ? 1 - plateau(t, 0, 0.09, 0.92, 1) : 1;
  const actors = [seated(0, clock, quiet), seated(1, clock, quiet)];
  const characters = [guest, host];
  const fromHost = motion?.initiator === 'host';
  const lead = fromHost ? host : guest;
  const partner = fromHost ? guest : host;
  if (kind && standingPlay.has(kind)) {
    const rise = plateau(t, 0, 0.13, 0.88, 1);
    if (rise < 0.36) {
      for (const [i, actor] of actors.entries()) paintActor(ctx, characters[i], i, actor);
    } else {
      ctx.save();
      if (fromHost) { ctx.translate(600, 0); ctx.scale(-1, 1); }
      floorPlay(ctx, kind, lead, partner, t);
      if (kind === 'kiss' || kind === 'carry' || kind === 'pat') {
        heart(ctx, kind === 'kiss' ? 303 : 368, 137, plateau(t, 0.4, 0.49, 0.63, 0.77));
      }
      ctx.restore();
    }
    drawTable(ctx, actors, clock, reduced, characters, 1 - rise);
    return;
  }
  // During a hug the initiating bear moves into the foreground.
  const first = fromHost ? 1 : 0;
  const order = paired ? [] : kind === 'hug' ? [1 - first, first] : [0, 1];
  for (const i of order) {
    const a = actors[i];
    const active = i === first;
    const side = i === 0 ? 1 : -1;
    if (standing > 0.45 && !affection) a.cel = 'stand';
    if (affection) {
      const hug = kind === 'hug';
      a.x += side * together * (hug ? (active ? 56 : 52) : 14);
      a.y += together * (hug ? (active ? 8 : -17) : 0);
      a.scale -= together * (hug && active ? 0.056 : 0.016);
      a.tilt += together * (hug ? 0.06 : 0.067);
      a.squash += 0.014 * together;
      a.gaze = together;
      a.blink = plateau(t, 0.35 + i * 0.04, 0.5, 0.66, 0.83);
    } else if (kind === 'highFive') {
      const wind = plateau(t, 0.12 + i * 0.09, 0.26 + i * 0.07, 0.71, 0.81);
      const tap = plateau(t, 0.32 + i * 0.05, 0.465, 0.54, 0.69);
      a.x += side * 29 * tap;
      a.pawAngle = 0.6 - 0.86 * tap;
      a.cel = tap > 0.52 ? 'clap' : wind > 0.3 ? 'ready' : a.cel;
      a.squash = 0.07 * bell(t, 0.21 + i * 0.05, 0.34, 0.43) - 0.018 * tap;
      a.y -= 4 * bell(t, 0.36, 0.46, 0.59);
    } else if (kind === 'wave') {
      const wave = !active ? plateau(t, 0.45, 0.55, 0.73, 0.83) : plateau(t, 0.14, 0.24, 0.51, 0.63);
      const bow = !active ? bell(t, 0.24, 0.37, 0.52) : 0;
      if (wave > 0.24) a.cel = 'wave';
      a.pawAngle = 0.74 - wave * (1.48 + Math.sin(t * 43) * 0.29);
      a.tilt += 0.12 * bow + wave * (0.017 + Math.sin(t * 32) * 0.055);
      a.squash = 0.09 * bow;
    } else if (kind === 'milkTea') {
      const delay = active ? 0 : 0.19;
      a.sip = Math.max(a.sip, plateau(t, 0.06 + delay, 0.29 + delay, 0.51 + delay, 0.75 + delay));
      a.blink = Math.max(a.blink, a.sip * 0.85);
      a.tilt += 0.038 * a.sip;
      a.squash = 0.036 * bell(t, 0.28 + delay, 0.4 + delay, 0.55 + delay);
    } else if (kind === 'cookie' || kind === 'bubbles') {
      const show = plateau(t, 0, 0.21, 0.80, 1);
      a.gaze = show;
      a.tilt = show * (active ? 0.035 : 0.055);
      if (kind === 'cookie') {
        const chew = plateau(t, 0.61, 0.72, 0.83, 0.92);
        a.squash = chew * (0.025 + Math.sin(t * 62 + i) * 0.018);
        a.blink = chew;
      } else a.blink = active ? show * 0.85 : bell(t, 0.55, 0.61, 0.68);
    } else if (kind === 'petCat') {
      a.stroke = Math.max(a.stroke, !active ? plateau(t, 0.53, 0.64, 0.79, 0.95) : plateau(t, 0.07, 0.20, 0.36, 0.53));
      a.x += side * 8 * a.stroke;
      a.tilt += 0.043 * a.stroke;
      a.gaze += 0.6 * a.stroke;
    }
    if (standing) shade(ctx, a.x, a.y, standing);
    if (kind === 'hug' && active && together > 0.22) {
      drawVisitPet(ctx, lead, together < 0.53 ? 'lookBack' : 'back', a.x, a.y, a.scale, fromHost, -a.tilt);
    } else paintActor(ctx, characters[i], i, a);
  }
  if (paired) {
    const frame = beat(t, 0.19, 0.80);
    drawHighFiveSprite(ctx, frame, guest === '布布' ? 499 : 101, floor - 225 * 1.66, 1.66, 1, guest === '布布');
  }
  if (kind === 'hug' && together > 0.4) {
    const back = actors[first];
    drawForepaw(ctx, partner, back.x + (fromHost ? -67 : 67), back.y - 52, fromHost, -0.23, 1.12);
  }
  drawTable(ctx, actors, clock, reduced, characters, 1 - standing);
  if (kind === 'cookie' || kind === 'bubbles') {
    ctx.save();
    if (fromHost) { ctx.translate(600, 0); ctx.scale(-1, 1); }
    tablePlay(ctx, kind, lead, partner, t);
    ctx.restore();
  }
  if (kind === 'highFive' && !originalTap) contact(ctx, 300, 327, bell(t, 0.445, 0.48, 0.56));
  if (affection) heart(ctx, 300, 120, plateau(t, 0.44, 0.52, 0.65, 0.74) * 0.56);
}
