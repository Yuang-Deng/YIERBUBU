import './petMenu.css';
import { tauri } from './desktopApi';
import type { FriendMenu } from './friendTypes';

const items = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
const friends = document.querySelector<HTMLButtonElement>('#friends-menu')!;
const visit = document.querySelector<HTMLButtonElement>('#visit-menu')!;
const pause = document.querySelector<HTMLButtonElement>('#pause')!;

async function refresh() {
  if (!tauri) return;
  const [paused, mode] = await tauri.core.invoke<[boolean, FriendMenu]>('get_pet_menu');
  friends.hidden = visit.hidden = mode === 'hidden';
  visit.disabled = mode === 'unavailable';
  const returning = mode === 'away' || mode === 'hosting';
  visit.dataset.action = returning ? 'friendReturn' : 'friendVisit';
  visit.textContent = mode === 'away' ? '叫回来' : mode === 'hosting' ? '送 TA 回家' : '去好友家';
  pause.textContent = paused ? '恢复键鼠响应' : '暂停键鼠响应';
  pause.dataset.action = paused ? 'resume' : 'pause';
}

function opened() {
  items[0].focus({ preventScroll: true });
  void refresh().catch(console.error);
}

function dismiss(action?: string) {
  void tauri?.core.invoke('close_pet_menu', { action: action ?? null }).catch(console.error);
}

for (const item of items) {
  item.addEventListener('click', () => dismiss(item.dataset.action));
}
document.addEventListener('keydown', event => {
  const visible = items.filter(item => !item.hidden && !item.disabled);
  const current = visible.indexOf(document.activeElement as HTMLButtonElement);
  let next: number;
  switch (event.key) {
    case 'Escape':
    case 'Tab':
      event.preventDefault();
      dismiss();
      return;
    case 'Home': next = 0; break;
    case 'End': next = visible.length - 1; break;
    case 'ArrowDown': next = (current + 1) % visible.length; break;
    case 'ArrowUp': next = (current - 1 + visible.length) % visible.length; break;
    default: return;
  }
  event.preventDefault();
  visible[next].focus();
});
document.addEventListener('contextmenu', event => event.preventDefault());
window.addEventListener('focus', opened);
if (document.hasFocus()) opened();
