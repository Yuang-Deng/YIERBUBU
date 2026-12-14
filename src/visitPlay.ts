import { colors, ink, type Character } from './bearScene';
import { bell, clamp, mix, oval, plateau } from './drawUtils';
import { drawForepaw, drawVisitPet } from './visitArt';
import { drawVisitBounce, drawWalkingPet } from './characterSwitch';
import { beat } from './visitTravel';
import type { VisitMotion } from './friendTypes';

type Pen = CanvasRenderingContext2D;
function outline(c: Pen, path: string, fill: string, width = 4) {
  const p = new Path2D(path);
  c.fillStyle = fill;
  c.fill(p);
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.stroke(p);
}

function paw(c: Pen, who: Character, x: number, y: number, angle: number, size = 1) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size);
  outline(c, 'M-13 3 C-16 -9 -11 -19 0 -19 C13 -19 16 -8 14 5 Q12 18 1 18 Q-11 18 -13 3Z', colors[who].fur);
  c.restore();
}

function shadow(c: Pen, x: number, y: number, width: number) {
  c.fillStyle = '#643d2823';
  oval(c, x, y, width, 7);
}

function sparkle(c: Pen, x: number, y: number, r: number) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  outline(c, 'M0 -1 Q.14 -.12 .78 0 Q.14 .12 0 1 Q-.14 .12 -.78 0 Q-.14 -.12 0 -1Z', '#ffdb79', 0.1);
  c.restore();
}

function bubble(c: Pen, x: number, y: number, r: number) {
  if (r <= 0) return;
  c.fillStyle = '#c5ecf5aa';
  oval(c, x, y, r, r);
  c.strokeStyle = '#639498';
  c.lineWidth = 2.6;
  c.stroke();
  c.fillStyle = 'white';
  oval(c, x - 0.33 * r, y - 0.4 * r, 0.32 * r, 0.16 * r, -0.64);
  c.fillStyle = '#ffcacc';
  oval(c, x + 0.34 * r, y + 0.52 * r, 0.22 * r, 0.1 * r, -0.58);
}

function biscuit(c: Pen, x: number, y: number, side: number, scale: number) {
  c.save();
  c.translate(x, y);
  c.scale(side * scale, scale);
  outline(c, 'M0 -28 C35 -28 40 25 0 28 L4 15 L-3 4 L4 -8 L-3 -15Z', '#ebad62', 3.4);
  c.fillStyle = '#935734';
  for (const [u, v] of [[10, -15], [18, 2], [10, 15]]) oval(c, u, v, 3.5, 3.5);
  c.restore();
}

// Coordinates are mirrored once for a host-initiated action, including all props.
export function tablePlay(c: Pen, kind: 'cookie' | 'bubbles', a: Character, b: Character, t: number) {
  const show = plateau(t, 0.05, 0.18, 0.8, 0.92);
  if (!show) return;
  c.save();
  c.globalAlpha *= show;
  if (kind === 'cookie') {
    const split = beat(t, 0.24, 0.40);
    const pass = beat(t, 0.31, 0.56);
    const eat = plateau(t, 0.54, 0.68, 0.76, 0.9);
    const bite = 1 - beat(t, 0.67, 0.77);
    const y = 326 - eat * 20;
    const left = 215 - split * 24;
    const right = 215 + 26 * split + pass * 154 + 16 * eat;
    biscuit(c, left, y, -1, bite);
    biscuit(c, right, y - Math.sin(pass * Math.PI) * 19, 1, bite);
    paw(c, a, left - 24, y + 17, -0.64, 0.9);
    paw(c, a, 239 - split * 30, y + 17, 0.68, 0.9);
    if (pass > 0.46) {
      const catchUp = beat(pass, 0.46, 0.84);
      paw(c, b, 370 + 13 * catchUp + 9 * eat, y + 17, -0.58, 0.9);
      paw(c, b, 430 + 8 * eat, y + 17, 0.63, 0.9);
    }
    if (t > 0.67) {
      const crumbs = beat(t, 0.67, 0.86);
      c.fillStyle = '#bd7e44';
      for (const x of [182, 412]) for (const d of [-1, 1]) oval(c, x + d * (12 + crumbs * 11), 303 + 32 * crumbs, 3, 3);
    }
    if (t < 0.42) sparkle(c, 216, 297, bell(t, 0.2, 0.29, 0.41) * 14);
  } else {
    const lift = 25 * show;
    c.strokeStyle = '#956347';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(241, 355 - lift);
    c.lineTo(223, 328 - lift);
    c.stroke();
    bubble(c, 219, 314 - lift, 15);
    paw(c, a, 236, 357 - lift, 0.53, 0.92);
    const poke = bell(t, 0.4, 0.6, 0.76);
    drawForepaw(c, b, 380 - 4 * poke, 349 - 14 * poke, false, -0.37 - 0.35 * poke, 1.12);
    for (const [start, dx, dy, size] of [[0.16, 98, -126, 24], [0.24, 105, -6, 29], [0.32, 53, -76, 16], [0.41, 108, -115, 14]]) {
      const p = clamp((t - start) / 0.42);
      if (!p || p >= 1) continue;
      bubble(c, 221 + dx * p, 290 + dy * p, size * plateau(p, 0, 0.33, 0.78, 0.89));
      if (p > 0.82) sparkle(c, 221 + dx * p, 290 + dy * p, 15 * bell(p, 0.82, 0.91, 1));
    }
  }
  c.restore();
}

function bath(c: Pen, a: Character, b: Character, t: number, near: number) {
  const scrub = Math.sin(36 * t) * near;
  const foam = plateau(t, 0.27, 0.43, 0.7, 0.82);
  const nose = plateau(t, 0.62, 0.72, 0.78, 0.86);
  const ax = 184 + near * 39;
  const ay = 258 - near * 103 + 3 * scrub;
  const bx = 416 - near * 60;
  const by = 258 + near * 39;
  const tub = plateau(t, 0.11, 0.31, 0.78, 0.92);
  c.save();
  c.globalAlpha *= tub;
  c.translate(0, 45 * (1 - tub));
  outline(c, 'M135 302 H278 L269 405 Q265 415 252 411 L241 349 H173 L162 411 Q147 416 144 405Z', '#dfa171');
  outline(c, 'M131 297 H278 Q292 310 278 320 H131 Q118 308 131 297Z', '#ffdda2');
  c.restore();
  drawVisitBounce(c, a, ax, ay + 154, true, nose > 0.5 ? 1 : 0, scrub * 0.034);
  c.save();
  c.beginPath();
  c.rect(0, 0, 600, 440 - 22 * tub);
  c.clip();
  drawVisitPet(c, b, 'seat', bx, by + 140, 0.95, false, scrub * 0.038, 0, 0, near);
  c.restore();
  c.save();
  c.globalAlpha *= tub;
  c.translate(bx, by + 77 + 40 * (1 - tub));
  outline(c, 'M-137 -14 Q-132 61 -98 64 Q0 76 98 64 Q132 61 137 -14Z', '#ffcf68');
  outline(c, 'M-131 -21 Q0 -9 131 -21 C150 -23 150 1 132 1 Q0 17 -132 1 C-150 1 -150 -22 -131 -21Z', '#ffe698');
  c.fillStyle = '#fff4bb';
  oval(c, -76, 27, 22, 6);
  oval(c, -43, 28, 6, 6);
  for (const side of [-1, 1]) {
    c.save();
    c.translate(side * 53, -10);
    outline(c, 'M-15 0 C-15 -19 13 -19 15 -2 C18 14 -13 14 -15 0Z', colors[b].fur, 3.6);
    c.restore();
  }
  c.restore();
  if (near > 0.25) {
    c.save();
    c.globalAlpha *= beat(near, 0.25, 0.67);
    drawForepaw(c, a, ax + 48, ay + 86, true, -0.59 + scrub * 0.33, 1.16);
    c.restore();
  }
  if (!foam) return;
  c.save();
  c.translate(bx - 22 + scrub * 9, by - 79);
  c.scale(foam, foam);
  outline(c, 'M-53 -4 C-65 -27 -45 -41 -29 -32 C-28 -63 22 -54 19 -31 C49 -44 67 -18 53 1 Q46 11 29 6 Q12 18 -3 9 Q-28 23 -32 7 Q-49 11 -53 -4Z', '#fffdf9', 3);
  c.fillStyle = '#d7eef2';
  oval(c, -24, -5, 10, 6);
  oval(c, 9, -8, 6, 4);
  c.restore();
  const drift = beat(t, 0.49, 0.71);
  bubble(c, mix(bx - 22, ax + 15, drift), mix(by - 115, ay + 29, drift) - Math.sin(drift * Math.PI) * 44, 14 * foam);
  bubble(c, bx + 76 + t * 24, by - 70 - 105 * beat(t, 0.27, 0.79), 16 * foam);
  bubble(c, bx + 78, by - 91 - 55 * beat(t, 0.32, 0.8), 8 * foam);
}

function lift(c: Pen, a: Character, b: Character, ride: boolean, t: number, near: number) {
  const load = plateau(t, 0.22, 0.39, 0.68, 0.83);
  const crouch = bell(t, 0.14, 0.23, 0.35) + bell(t, 0.69, 0.8, 0.9);
  const stride = beat(t, 0.39, 0.695);
  const hop = Math.sin(2 * Math.PI * stride) ** 2;
  const move = (stride - 0.5) * load * 72;
  const ax = 184 + near * (ride ? 80 : 71) + move;
  const bx = 416 - near * (ride ? 86 : 31) + move;
  const floor = 412 + (ride ? 20 : 0) * load;
  shadow(c, ax, floor + 2, 60 - hop * 8);
  shadow(c, bx, 414, 60 * (1 - load));
  if (ride) {
    // The passenger leans out over the shoulder. Both paws stay on the crown.
    const top = floor - load * 161 - hop * 14;
    drawVisitBounce(c, b, bx, top, false, hop > 0.54 ? 2 : 0, -0.06 * load, 1 - load * 0.14);
    const step = Math.floor(stride * 14) % 7;
    drawVisitBounce(c, a, ax, floor, true, load < 0.9 ? Number(crouch > 0.35) : step, 0.027 * load);
    if (load > 0.73) {
      const up = [0, -5, 17, 24, 15, -6, -4][step];
      const y = floor - 232 - up;
      paw(c, b, ax - 21, y, 1.25, 0.92);
      paw(c, b, ax + 46, y, -1.28, 0.90);
    }
  } else {
    if (load < 0.48) drawVisitBounce(c, a, ax, floor, true, Number(crouch > 0.4));
    else drawWalkingPet(c, a, ax - 10, floor, 1.47, true, stride * 12);
    // Keep the passenger between the far arm and the supporting forepaw.
    c.save();
    c.translate(bx - 7 * load, 258 + 68 * load - 6 * hop);
    c.rotate(1.39 * load);
    const size = 1 - 0.23 * load;
    drawVisitBounce(c, b, 0, 154 * size, false, load > 0.6 ? 2 : 0, 0, size);
    c.restore();
    if (load > 0.46) drawForepaw(c, a, ax + 22, 356 - 5 * hop, true, -0.23, 1.2);
  }
}

function chase(c: Pen, a: Character, b: Character, t: number, near: number) {
  for (const i of [1, 0]) {
    const p = beat(t, 0.17 - i * 0.06, 0.76 - i * 0.07);
    const step = Math.sin(p * Math.PI * 8);
    const jump = Math.abs(step);
    const x = mix(i ? 416 : 184, (i ? 322 : 115) + p * 153, near);
    const floor = 412 - (i ? 48 : 1) * near;
    const running = t > 0.16 - i * 0.05 && t < 0.78 - i * 0.08;
    const scale = 1 - near * (i ? 0.14 : 0.10);
    const who = i ? b : a;
    shadow(c, x, floor + 2, 55 - jump * 10);
    if (running) drawWalkingPet(c, who, x, floor, 1.37 * scale, true, p * 24);
    else drawVisitBounce(c, who, x, floor, !i, near > 0.56 ? 1 : 0, (i ? -0.085 : 0.046) * near, scale);
    const y = floor - 156;
    if (running && jump > 0.5) {
      c.strokeStyle = '#bf8f61';
      c.lineCap = 'round';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x - 89, y + 75); c.lineTo(x - 65, y + 65);
      c.moveTo(x - 83, y + 94); c.lineTo(x - 70, y + 86);
      c.stroke();
    }
  }
}

function music(c: Pen, x: number, y: number, beat: number) {
  c.save();
  c.translate(x, y - beat * 13);
  c.rotate(-0.22 + beat * 0.19);
  c.fillStyle = '#d8788c';
  oval(c, 0, 0, 10, 7, -0.26);
  c.fillRect(5, -26, 5, 26);
  c.fill(new Path2D('M5 -29 Q24 -24 20 -12 Q16 -20 5 -20Z'));
  c.restore();
}

function photo(c: Pen, t: number, near: number) {
  c.save();
  c.globalAlpha *= near;
  c.translate(300, 277);
  c.rotate(-0.036 * near);
  c.fillStyle = '#fffaf4';
  c.strokeStyle = '#945f49';
  c.lineWidth = 3.5;
  const frame = new Path2D();
  frame.roundRect(-240, -178, 480, 369, 14);
  frame.roundRect(-225, -163, 450, 304, 6);
  c.fill(frame, 'evenodd');
  c.stroke(frame);
  c.fillStyle = '#df8590';
  oval(c, -201, -141, 8, 8);
  for (const x of [-28, 0, 28]) oval(c, x, 165, 6, 6);
  c.globalAlpha *= bell(t, 0.43, 0.465, 0.55) * 0.64;
  c.fillStyle = '#fffef6';
  c.fillRect(-225, -163, 450, 304);
  c.restore();
}

export function floorPlay(c: Pen, kind: VisitMotion, a: Character, b: Character, t: number) {
  const near = plateau(t, 0.08, 0.31, 0.74, 0.94);
  c.save();
  c.lineJoin = 'round';
  if (kind === 'ride' || kind === 'carry') {
    lift(c, a, b, kind === 'ride', t, near);
  } else if (kind === 'bath') {
    shadow(c, 310, 440, 162 * near);
    bath(c, a, b, t, near);
  } else if (kind === 'chase') {
    chase(c, a, b, t, near);
  } else if (kind === 'dance') {
    // Each hop uses all eight cels, with the second dancer responding a beat later.
    for (const i of [0, 1]) {
      const phase = clamp((t - 0.14 - i * 0.025) / 0.68) * 3;
      const sway = Math.sin(phase * Math.PI);
      const frame = Math.floor(phase * 8) % 8;
      const x = (i ? 416 : 184) + (i ? 17 : -17) * near + sway * 15;
      shadow(c, x, 414, 59 - Math.abs(sway) * 12);
      drawVisitBounce(c, i ? b : a, x, 412, !i, frame, 0.062 * sway);
      if (near > 0.4) music(c, i ? 524 : 75, 137, sway);
    }
  } else if (kind === 'photo') {
    for (const i of [0, 1]) {
      const side = i ? -1 : 1;
      const x = (i ? 416 : 184) - 7 * near * side;
      shadow(c, x, 415, 58);
      drawVisitBounce(c, i ? b : a, x, 412, !i, near > 0.8 ? 4 : 0, side * 0.024 * near);
    }
    photo(c, t, near);
    if (near) sparkle(c, 492, 155, near * 18);
  } else if (kind === 'pat') {
    const reach = plateau(t, 0.16, 0.33, 0.69, 0.87);
    const tap = Math.sin(t * 25) ** 2 * reach;
    const x = 184 + 65 * near;
    const y = 412 - 103 * reach;
    const bx = 416 - near * 53;
    const by = 412 + 45 * reach;
    shadow(c, x, y + 1, 59);
    shadow(c, bx, by + 1, 64);
    drawVisitBounce(c, a, x, y, true, tap > 0.74 ? 1 : 0, 0.019 * near);
    drawVisitPet(c, b, 'seat', bx, by, 1 - 0.075 * reach, false, 0.04 * tap, 0, 0.4, reach);
    if (reach > 0.7) {
      drawForepaw(c, a, x + 17, y - 69, true, -0.29 - tap * 0.58, 1.2);
    }
    if (reach > 0.92) {
      c.strokeStyle = '#ba8950';
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(bx + 87, by - 225); c.lineTo(bx + 97, by - 237 - tap * 5);
      c.moveTo(bx + 98, by - 210); c.lineTo(bx + 112, by - 216 - tap * 4);
      c.stroke();
    }
  } else if (kind === 'kiss') {
    const lean = plateau(t, 0.23, 0.46, 0.59, 0.8);
    const x = 184 + near * 19 + lean * 11;
    const y = 416 - near * 10;
    shadow(c, x, 414, 59);
    shadow(c, y, 414, 59);
    drawVisitPet(c, b, 'seat', y, 412, 0.99, false, -near * 0.03, 0, 0.63, lean);
    drawVisitPet(c, a, near > 0.58 ? 'threshold' : 'seat', x, 412, 0.99, true, 0.024 * lean);
    if (lean > 0.3) {
      c.save();
      c.translate(x + 102, 292);
      c.strokeStyle = ink;
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.stroke(new Path2D('M-3 -5 q11 -1 5 5 q6 7 -5 6'));
      c.restore();
    }
  }
  c.restore();
}
