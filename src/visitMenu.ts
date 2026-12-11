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

// Browser preview uses a real dismissible popup; the desktop builds its native menu from these same items.
export function previewVisitMenu(choose: (visit: string, action: VisitChoice) => void) {
  const menu = document.createElement('div');
  menu.className = 'visit-context-menu';
  menu.popover = 'manual';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', '串门互动');
  document.body.append(menu);
  document.addEventListener('pointerdown', event => {
    if (menu.matches(':popover-open') && !event.composedPath().includes(menu)) menu.hidePopover();
  }, true);
  window.addEventListener('blur', () => menu.hidePopover());
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      menu.hidePopover();
      return;
    }
    const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button:enabled')];
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? i + 1 : event.key === 'ArrowUp' ? i - 1
      : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : undefined;
    if (next === undefined) return;
    event.preventDefault();
    buttons[(next + buttons.length) % buttons.length].focus();
  });
  let openVisit = '';
  function contents(visit: string, items: VisitMenuItem[]) {
    menu.replaceChildren();
    for (const item of items) {
      const button = document.createElement('button');
      button.setAttribute('role', 'menuitem');
      button.textContent = item.label;
      button.disabled = !item.enabled;
      button.onclick = () => { menu.hidePopover(); choose(visit, item.action); };
      if (item.action === 'return' && menu.childElementCount) menu.append(document.createElement('hr'));
      menu.append(button);
    }
  }
  return {
    refresh(visit: string | undefined, items: VisitMenuItem[]) {
      if (!menu.matches(':popover-open')) return;
      if (!visit || visit !== openVisit) menu.hidePopover();
      else contents(visit, items);
    },
    open(x: number, y: number, visit: string, items: VisitMenuItem[]) {
      openVisit = visit;
      contents(visit, items);
      menu.showPopover();
      menu.style.left = Math.max(0, Math.min(x, innerWidth - menu.offsetWidth)) + 'px';
      menu.style.top = Math.max(0, Math.min(y, innerHeight - menu.offsetHeight)) + 'px';
      menu.querySelector<HTMLButtonElement>('button:enabled')?.focus();
    },
  };
}
