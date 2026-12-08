import { tauri } from './desktopApi';
import { FriendClient } from './friendClient';
import type { Character } from './bearScene';
import { requestId } from './friendTypes';
import type { FriendAction, FriendRequest, FriendView, Message, Visit } from './friendTypes';

const panelLabel = 'friends';

export function startFriends(character: () => Character,
  onScene: (away: boolean, visit: Visit | null, serverTime?: number, message?: Message) => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#friend-preview')!;
  let frame: HTMLIFrameElement | undefined;
  let ready = false;
  let view: FriendView;
  const petWindow = tauri?.window.getCurrentWindow();

  function sendState() {
    if (!ready) return;
    if (tauri) {
      void tauri.event.emitTo(panelLabel, 'friend-view', view).catch(console.error);
    } else {
      frame?.contentWindow?.postMessage({ type: 'friend-view', payload: view }, location.origin);
    }
  }

  const client = new FriendClient(character, (next, message) => {
    view = next;
    const snap = view.snapshot;
    const active = view.connection === 'online' && snap?.visit?.phase === 'visiting' ? snap.visit : null;
    const unread = snap?.unread ?? 0;
    document.querySelector<HTMLElement>('#friend-preview-open')!.textContent = unread ? `好友（${unread}）` : '好友';
    const own = snap?.own.id;
    onScene(active !== null && active.from === own, active, snap?.serverTime, message);
    sendState();
  });

  function request(payload: FriendRequest) {
    ready = true;
    void client.request(payload);
  }

  if (petWindow) {
    void petWindow.listen<FriendRequest>('friend-request', ({ payload }) => request(payload)).catch(console.error);
    void petWindow.listen<'visit' | 'return'>('friend-shortcut', ({ payload }) => {
      const kind = payload;
      const snap = view.snapshot;
      if (view.connection !== 'online' || snap?.binding?.phase !== 'bound' ||
          (kind === 'visit' && (!snap.peer?.online || snap.peer.quiet || snap.visit)) ||
          (kind === 'return' && !snap.visit)) {
        void tauri!.core.invoke('open_friend_panel').catch(console.error);
        return;
      }
      void client.request({ id: requestId(), action: { kind } }).then(() => {
        if (view.error) void tauri!.core.invoke('open_friend_panel').catch(console.error);
      });
    }).catch(console.error);
  } else {
    document.querySelector('#friend-preview-open')!.addEventListener('click', () => {
      if (!frame) {
        frame = document.createElement('iframe');
        frame.title = '好友';
        frame.src = 'friends.html';
        dialog.append(frame);
      }
      dialog.showModal();
    });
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
  return () => client.refreshCharacter();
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
