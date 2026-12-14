import './visitMenu.css';
import type { Character } from './bearScene';
import { visitActions, type Visit, type VisitMotion } from './friendTypes';

export type VisitChoice = VisitMotion | 'return';
export interface VisitMenuItem { action: VisitChoice; label: string; enabled: boolean }

export function visitMenuItems(visit: Visit, away: boolean, busy: boolean): VisitMenuItem[] {
  const available = visit.availableActions ?? ['highFive', 'milkTea'];
  const enabled = visit.phase === 'visiting' && !!visit.canPlay && !visit.interaction && !busy;
  const items: VisitMenuItem[] = visit.phase === 'visiting' ? (Object.keys(visitActions) as VisitMotion[])
    .filter(action => available.includes(action))
    .map(action => ({ action, label: visitActions[action], enabled })) : [];
  items.push({ action: 'return', label: away ? '叫回来' : '送 TA 回家', enabled: !busy });
  return items;
}

export interface VisitPopup {
  visit: string;
  guest: Character;
  host?: Character;
  away: boolean;
  items: VisitMenuItem[];
}

// Select the clearest contact frame for each still thumbnail.
const pose: Record<VisitMotion, number> = {
  highFive: 0.39, wave: 0.36, milkTea: 0.495, petCat: 0.32, chase: 0.47,
  cookie: 0.52, bubbles: 0.52, dance: 0.455, photo: 0.63, hug: 0.58, snuggle: 0.54,
  carry: 0.51, ride: 0.51, bath: 0.56, pat: 0.52, kiss: 0.55,
};

export function renderPicker(menu: HTMLElement, data: VisitPopup, choose: (choice: VisitChoice) => void) {
  menu.classList.add('visit-context-menu');
  const focused = (document.activeElement as HTMLElement)?.dataset.action;
  menu.replaceChildren();
  const tiles: [HTMLCanvasElement, VisitMotion][] = [];
  for (const { action, enabled, label } of data.items) {
    const button = document.createElement('button');
    button.setAttribute('role', 'menuitem');
    button.dataset.action = action;
    button.disabled = !enabled;
    if (action !== 'return' && data.host) {
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 186;
      canvas.setAttribute('aria-hidden', 'true');
      tiles.push([canvas, action]);
      button.append(canvas);
    }
    button.append(label);
    button.onclick = () => choose(action);
    menu.append(button);
    if (action === focused && enabled) button.focus({ preventScroll: true });
  }
  // Only load the sprite sheets in the separate desktop window when a picker is needed.
  const host = data.host;
  if (!tiles.length || !host) return;
  void import('./visitScene').then(async ({ drawTogether, visitArtReady }) => {
    await visitArtReady();
    for (const [canvas, kind] of tiles) {
      if (!canvas.isConnected) return;
      const ctx = canvas.getContext('2d')!;
      const table = ['milkTea', 'petCat', 'cookie', 'bubbles'].includes(kind);
      const zoom = table ? 0.425 : ['ride', 'bath'].includes(kind) ? 0.40
        : ['photo', 'pat', 'carry', 'dance'].includes(kind) ? 0.45 : 0.49;
      ctx.translate(120, 93);
      ctx.scale(zoom, zoom);
      ctx.translate(-300, table ? -289 : kind === 'ride' ? -225 : kind === 'bath' ? -250 : kind === 'pat' ? -274 : -268);
      drawTogether(ctx, data.guest, host,
        0, true, { kind, progress: pose[kind], initiator: data.away ? 'guest' : 'host' });
    }
  }).catch(console.error);
}

export function pickerKey(menu: HTMLElement, event: KeyboardEvent, dismiss: () => void) {
  if (event.key === 'Escape' || event.key === 'Tab') {
    event.preventDefault();
    dismiss();
    return;
  }
  const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button:enabled')];
  if (!buttons.length) return;
  const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const end = buttons.length - 1;
  const next = event.key === 'ArrowDown' ? i === end ? 0 : Math.min(end, i + 4)
    : event.key === 'ArrowUp' ? i === end ? Math.max(0, end - 1) : i < 4 ? end : i - 4
    : event.key === 'ArrowRight' ? (i + 1) % buttons.length
    : event.key === 'ArrowLeft' ? (i + end) % buttons.length
    : event.key === 'Home' ? 0 : event.key === 'End' ? end : undefined;
  if (next === undefined) return;
  event.preventDefault();
  buttons[next].focus();
}

export function previewVisitMenu(choose: (visit: string, action: VisitChoice) => void) {
  const menu = document.createElement('div');
  menu.popover = 'manual';
  menu.tabIndex = -1;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', '串门互动');
  document.body.append(menu);
  document.addEventListener('pointerdown', event => {
    if (menu.matches(':popover-open') && !event.composedPath().includes(menu)) menu.hidePopover();
  }, true);
  window.addEventListener('blur', () => menu.hidePopover());
  menu.addEventListener('keydown', event => pickerKey(menu, event, () => menu.hidePopover()));
  let openVisit = '';
  function contents(data: VisitPopup) {
    renderPicker(menu, data, action => { menu.hidePopover(); choose(data.visit, action); });
  }
  return {
    refresh(data: VisitPopup | null) {
      if (!menu.matches(':popover-open')) return;
      if (!data || data.visit !== openVisit) menu.hidePopover();
      else contents(data);
    },
    open(x: number, y: number, data: VisitPopup) {
      openVisit = data.visit;
      contents(data);
      menu.showPopover();
      menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth)) + 'px';
      menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight)) + 'px';
      (menu.querySelector<HTMLButtonElement>('button:enabled:not([data-action="return"])') ?? menu).focus();
    },
  };
}
