import { connectPanel } from './friendBridge';
import { tauri } from './desktopApi';
import type { FriendAction, FriendView } from './friendTypes';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const btn = (id: string) => el<HTMLButtonElement>(id);
const input = (id: string) => el<HTMLInputElement>(id);
const show = (id: string, visible: boolean) => { el(id).hidden = !visible; };
const text = (id: string, value: string) => { el(id).textContent = value; };
const label = (id: string, value: string) => { text(id, value); show(id, !!value); };
const form = el<HTMLFormElement>('friend-setup');
let view: FriendView;
let send: (action: FriendAction) => string;
let bindingId: string | undefined;
let confirmUnbind = false;
let quietPending: { id: string; enabled: boolean } | undefined;

function render(next: FriendView): void {
  const state = next.snapshot;
  const binding = state?.binding;
  const bound = binding?.phase === 'bound';
  const online = next.connection === 'online';
  const setup = next.connection === 'setup' || next.connection === 'expired' || (online && !binding);
  const canWrite = online && !next.busy;
  if (binding?.id !== bindingId) {
    bindingId = binding?.id;
    confirmUnbind = false;
    quietPending = undefined;
  }
  if (quietPending && next.settled?.id === quietPending.id) quietPending = undefined;
  if (setup && (form.hidden || next.settled?.ok)) {
    input('friend-url').value = next.url;
    input('friend-name').value = next.name;
  }
  if (!setup) input('friend-code').value = '';
  input('friend-url').readOnly = !!next.url && next.connection !== 'setup';
  text('friend-connection', {
    setup: '未连接', connecting: '连接中', online: bound ? '已绑定' : '已连接',
    offline: '连接中断', expired: '连接已失效',
  }[next.connection]);
  label('friend-error', next.error);
  label('friend-notice', !binding ? next.notice ?? '' : '');
  show('friend-setup', setup);
  btn('friend-claim').disabled = next.busy;
  show('friend-pending', !!binding && !bound);
  if (binding?.phase === 'waiting') {
    text('friend-pair-status', '等待好友用同一个配对码加入');
  } else if (binding?.phase === 'confirm') {
    text('friend-pair-status', binding.confirmed ? `已确认，等待「${state?.peer?.name}」确认`
      : `「${state?.peer?.name}」已加入，请确认是你的好友`);
  }
  show('friend-confirm', binding?.phase === 'confirm' && !binding.confirmed);
  btn('friend-confirm').disabled = btn('friend-cancel').disabled = !canWrite;
  show('friend-bound', !!bound);
  if (bound && state) {
    text('friend-peer', state.peer!.name);
    input('friend-quiet').checked = quietPending?.enabled ?? state.own.quiet;
    input('friend-quiet').disabled = !canWrite;
    show('friend-manage', !confirmUnbind);
    show('friend-unbind-confirmation', confirmUnbind);
    btn('friend-unbind').disabled = btn('friend-delete').disabled = !canWrite;
    btn('friend-keep').disabled = next.busy;
  }
  show('friend-footer', next.connection !== 'setup');
  text('friend-service', next.url);
  show('friend-retry', next.connection === 'offline');
  show('friend-forget', (!binding && online) || next.connection === 'expired');
  btn('friend-retry').disabled = btn('friend-forget').disabled = next.busy;
  view = next;
}

if (tauri || parent !== window) {
  void connectPanel(render).then(dispatch => {
    send = dispatch;
    send({ kind: 'state' });
  }).catch(error => {
    console.error(error);
    label('friend-error', '无法读取好友设置，请重新打开窗口');
  });
}

form.onsubmit = event => {
  event.preventDefault();
  send({ kind: 'claim', name: input('friend-name').value, url: input('friend-url').value,
    code: input('friend-code').value });
};
btn('friend-confirm').onclick = () => { if (bindingId) send({ kind: 'confirm', binding: bindingId }); };
btn('friend-cancel').onclick = () => { if (bindingId) send({ kind: 'cancel', binding: bindingId }); };
btn('friend-retry').onclick = () => send({ kind: 'reconnect' });
btn('friend-forget').onclick = () => send({ kind: 'forget' });
input('friend-quiet').onchange = () => {
  const enabled = input('friend-quiet').checked;
  quietPending = { id: send({ kind: 'quiet', enabled }), enabled };
};
btn('friend-unbind').onclick = () => {
  confirmUnbind = true;
  render(view);
  btn('friend-keep').focus();
};
btn('friend-keep').onclick = () => {
  confirmUnbind = false;
  render(view);
  btn('friend-unbind').focus();
};
btn('friend-delete').onclick = () => { if (bindingId) send({ kind: 'unbind', binding: bindingId }); };
