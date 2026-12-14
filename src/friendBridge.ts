import { tauri } from './desktopApi';
import { FriendClient } from './friendClient';
import { previewVisitMenu, visitMenuItems, type VisitChoice, type VisitPopup } from './visitMenu';
import type { Character } from './bearScene';
import { requestId } from './friendTypes';
import type { FriendAction, FriendMenu, FriendRequest, FriendView, Message, Visit } from './friendTypes';

function friendMenu(view: FriendView): FriendMenu {
  const snap = view.snapshot;
  if (snap?.binding?.phase !== 'bound') return 'hidden';
  if (view.connection !== 'online') return 'unavailable';
  if (snap.visit) return snap.visit.from === snap.own.id ? 'away' : 'hosting';
  return snap.peer?.online && !snap.peer.quiet ? 'ready' : 'unavailable';
}

export function startFriends(character: () => Character,
  onScene: (away: boolean, visit: Visit | null, serverTime: number | undefined, restored: boolean, message?: Message) => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#friend-preview')!;
  const friendsButton = document.querySelector<HTMLButtonElement>('#friend-preview-open')!;
  let frame: HTMLIFrameElement | undefined;
  let ready = false;
  let view: FriendView;
  let nativeMenu: FriendMenu | undefined;
  let menuUpdate = Promise.resolve();
  const petWindow = tauri?.window.getCurrentWindow();

  const preview = tauri ? null : previewVisitMenu(chooseVisitItem);
  let menuKey = '';

  function chooseVisitItem(id: string, choice: VisitChoice) {
    const snap = view.snapshot;
    const visit = snap?.visit;
    if (view.connection !== 'online' || !snap || !visit || visit.id !== id) return;
    const allowed = visitMenuItems(visit, visit.from === snap.own.id, view.busy);
    if (!allowed.some(item => item.action === choice && item.enabled)) return;
    request({ id: requestId(), action: choice === 'return'
      ? { kind: 'return' } : { kind: 'play', visit: id, motion: choice } });
  }

  function popup(): VisitPopup | null {
    const snap = view.snapshot;
    const visit = snap?.visit;
    if (!snap || !visit || view.connection !== 'online') return null;
    const away = visit.from === snap.own.id;
    return { visit: visit.id, guest: visit.character, host: visit.host, away,
      items: visitMenuItems(visit, away, view.busy) };
  }

  async function openMenu(event: MouseEvent) {
    const x = event.clientX, y = event.clientY;
    if (tauri) {
      event.preventDefault();
      await menuUpdate;
      await tauri.core.invoke('open_pet_menu', { x, y });
    } else {
      const data = popup();
      if (!data) return;
      event.preventDefault();
      preview!.open(x, y, data);
    }
  }

  function sendState() {
    if (!ready) return;
    if (tauri) {
      for (const label of ['settings', 'friends']) {
        void tauri.event.emitTo(label, 'friend-view', view).catch(console.error);
      }
    } else {
      frame?.contentWindow?.postMessage({ type: 'friend-view', payload: view }, location.origin);
    }
  }

  const client = new FriendClient(character, (next, message) => {
    const restored = view?.connection !== 'online' && next.connection === 'online';
    view = next;
    const snap = view.snapshot;
    const active = view.connection === 'online' ? snap?.visit : null;
    const key = active ? JSON.stringify([active.id, active.phase, active.host, active.character, active.interaction?.id, active.availableActions, view.busy]) : '';
    const changed = key !== menuKey;
    if (changed) preview?.refresh(popup());
    menuKey = key;
    const unread = snap?.unread ?? 0;
    const mode = friendMenu(view);
    friendsButton.textContent = unread ? `好友（${unread}）` : '好友';
    friendsButton.hidden = mode === 'hidden';
    if (tauri && (mode !== nativeMenu || changed)) {
      const data = popup();
      nativeMenu = mode;
      const core = tauri.core;
      menuUpdate = menuUpdate.then(() => core.invoke<void>('set_friend_menu', { mode, popup: data })).catch(error => {
        console.error('更新好友菜单失败', error);
        if (nativeMenu === mode) nativeMenu = undefined;
      });
    } else if (!tauri && mode === 'hidden' && frame?.dataset.panel === 'friends') {
      dialog.close();
    }
    const own = snap?.own.id;
    const outgoing = !!active && active.from === own;
    onScene(outgoing, active && (outgoing || active.phase === 'visiting') ? active : null, snap?.serverTime, restored, message);
    sendState();
  });

  function request(payload: FriendRequest) {
    ready = true;
    void client.request(payload);
  }

  if (petWindow) {
    void petWindow.listen<[string, VisitChoice]>('visit-menu-choice', ({ payload }) => chooseVisitItem(...payload)).catch(console.error);
    void petWindow.listen<FriendRequest>('friend-request', ({ payload }) => request(payload)).catch(console.error);
    void petWindow.listen<'visit' | 'return'>('friend-shortcut', ({ payload }) => {
      const mode = friendMenu(view);
      const command = mode === 'hidden' ? 'open_pet_settings' : 'open_friend_panel';
      if (payload === 'visit' ? mode !== 'ready' : mode !== 'away' && mode !== 'hosting') {
        void tauri!.core.invoke(command).catch(console.error);
        return;
      }
      void client.request({ id: requestId(), action: { kind: payload } }).then(() => {
        if (view.error) void tauri!.core.invoke(command).catch(console.error);
      });
    }).catch(console.error);
  } else {
    function openPreview(panel: 'settings' | 'friends') {
      frame = document.createElement('iframe');
      frame.title = panel === 'settings' ? '桌宠设置' : '好友';
      frame.src = panel + '.html';
      frame.dataset.panel = panel;
      dialog.setAttribute('aria-label', frame.title);
      dialog.replaceChildren(frame);
      dialog.showModal();
    }
    document.querySelector('#settings-preview-open')!.addEventListener('click', () => openPreview('settings'));
    friendsButton.addEventListener('click', () => openPreview('friends'));
    dialog.addEventListener('close', () => {
      ready = false;
      frame?.remove();
      frame = undefined;
    });
    window.addEventListener('message', (event) => {
      if (event.origin !== location.origin || event.source !== frame?.contentWindow) return;
      if (event.data?.type === 'friend-request') request(event.data.payload);
      if (event.data?.type === 'friend-close') dialog.close();
    });
  }

  client.start();
  return { refreshCharacter: () => client.refreshCharacter(), openMenu };
}

export async function connectPanel(show: (view: FriendView) => void) {
  const send = (action: FriendAction) => {
    const id = requestId();
    const payload = { id, action };
    if (tauri) void tauri.event.emitTo('main', 'friend-request', payload).catch(console.error);
    else parent.postMessage({ type: 'friend-request', payload }, location.origin);
    return id;
  };
  if (tauri) {
    await tauri.window.getCurrentWindow().listen<FriendView>('friend-view', ({ payload }) => show(payload));
  } else {
    window.addEventListener('message', (event) => {
      if (event.origin === location.origin && event.source === parent && event.data?.type === 'friend-view') show(event.data.payload);
    });
  }
  return send;
}
