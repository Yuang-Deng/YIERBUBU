import './friends.css';
import { connectPanel } from './friendBridge';
import { tauri } from './desktopApi';
import { gifts, requestId, visitActions, type VisitMotion, type FriendAction, type FriendView, type Gift, type Message } from './friendTypes';

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => element<HTMLButtonElement>(id);
const input = (id: string) => element<HTMLInputElement>(id);
const show = (id: string, visible: boolean) => { element(id).hidden = !visible; };
const text = (id: string, value: string) => { if (element(id).textContent !== value) element(id).textContent = value; };
const setTab = (shop: boolean) => {
  show('chat', !shop);
  show('shop', shop);
  button('chat-tab').setAttribute('aria-pressed', String(!shop));
  button('gifts-tab').setAttribute('aria-pressed', String(shop));
};
const time = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const messages = element('messages');
const giftMessages = element('gift-messages');
const draft = input('draft');
const actionButtons = document.querySelectorAll<HTMLButtonElement>('[data-motion]');
let view: FriendView;
let bindingId: string | undefined;
let earlier: Message[] = [];
let giftHistory: Message[] = [];
let more: boolean | undefined;
let moreGifts = false;
let shop = false;
let readThrough = 0;
let pending: { id: string; action: Extract<FriendAction, { kind: 'message' }> } | undefined;
let retry: Extract<FriendAction, { kind: 'message' }> | undefined;
let pageRequest: { id: string; type: 'history' | 'gifts'; replacing: boolean } | undefined;
let confirmUnbind = false;
let quietPending: { id: string; enabled: boolean } | undefined;

function historyRow(message: Message, own: string) {
  const row = document.createElement('article');
  row.className = 'message' + (message.sender === own ? ' self' : '');
  const body = document.createElement('p');
  const gift = message.kind === 'gift' ? gifts[message.body as Gift] : undefined;
  body.textContent = gift
    ? `${gift.icon} ${message.sender !== own ? '收到' : '送出'}${gift.name}`
    : message.body;
  const date = document.createElement('time');
  const when = new Date(message.time);
  date.dateTime = when.toISOString();
  date.textContent = time.format(when);
  row.append(body, date);
  return row;
}

function renderList(list: HTMLElement, items: Message[], own: string, empty: string) {
  const key = items.map(m => m.id).join(',') + own + empty;
  if (list.dataset.items === key) return;
  const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 28;
  const offset = list.scrollHeight - list.scrollTop;
  const oldFirst = Number(list.dataset.first);
  const first = items[0]?.id ?? 0;
  list.dataset.items = key;
  list.dataset.first = String(first);
  if (items.length) list.replaceChildren(...items.map(item => historyRow(item, own)));
  else {
    const placeholder = document.createElement('p');
    placeholder.className = 'muted';
    placeholder.textContent = empty;
    list.replaceChildren(placeholder);
  }
  if (first && oldFirst > first) list.scrollTop = list.scrollHeight - offset;
  else if (atEnd) list.scrollTop = list.scrollHeight;
}

function merge(a: Message[], b: Message[]) {
  return [...new Map([...a, ...b].map(entry => [entry.id, entry])).values()].sort((x, y) => x.id - y.id);
}

function markRead() {
  const state = view?.snapshot;
  if (!shop && !document.hidden && document.hasFocus() && view.connection === 'online' && !view.busy && !pageRequest && state?.unread) {
    const id = state.messages.at(-1)?.id;
    if (id && id > readThrough) {
      readThrough = id;
      send({ kind: 'read', through: id });
    }
  }
}

function render(next: FriendView) {
  view = next;
  const state = view.snapshot;
  const binding = state?.binding;
  const bound = binding?.phase === 'bound';
  const online = view.connection === 'online';
  const busy = view.busy;
  const active = online && !busy;
  if (bindingId !== binding?.id) {
    bindingId = binding?.id;
    earlier = [];
    giftHistory = [];
    more = undefined;
    moreGifts = false;
    retry = undefined;
    pending = undefined;
    pageRequest = undefined;
    readThrough = 0;
    draft.value = '';
    shop = false;
    confirmUnbind = false;
    show('send-state', false);
  }
  const settled = view.settled;
  if (settled && quietPending?.id === settled.id) quietPending = undefined;
  if (settled && pending?.id === settled.id) {
    if (settled.ok && pending.action.messageKind === 'text' && draft.value.trim() === pending.action.body) draft.value = '';
    retry = settled.ok ? undefined : pending.action;
    text('send-state', settled.ok ? '已发送' : '发送失败，可重试');
    pending = undefined;
  }
  if (settled && pageRequest?.id === settled.id) {
    if (settled.ok && settled.page) {
      if (pageRequest.type === 'history') {
        earlier = merge(settled.page.messages, earlier);
        more = settled.page.more;
      } else {
        giftHistory = pageRequest.replacing ? settled.page.messages : merge(settled.page.messages, giftHistory);
        moreGifts = settled.page.more;
      }
    }
    pageRequest = undefined;
  }
  text('connection', { setup: '未连接', connecting: '连接中', online: '已连接', offline: '连接中断', expired: '连接已失效' }[view.connection]);
  element('connection').dataset.online = String(online);
  text('error', view.error);
  show('error', !!view.error);
  const setup = view.connection === 'setup';
  if (setup && view.settled?.ok) {
    input('url').value = view.url;
    input('name').value = view.name;
  }
  if (!setup) input('access-key').value = '';
  show('setup', setup);
  if (setup && input('url').value === '') input('url').value = view.url;
  if (setup && input('name').value === '') input('name').value = view.name;
  element<HTMLButtonElement>('setup').querySelector('button')!.disabled = busy;
  show('pairing', online && !bound);
  show('bound', bound);
  show('service', !setup);
  text('service-url', view.url);
  show('retry', view.connection === 'offline');
  show('forget', view.connection !== 'connecting' && !binding || view.connection === 'expired');
  button('retry').disabled = busy;
  button('forget').disabled = busy;

  if (!bound || !state) {
    text('pairing-status', binding?.phase === 'invite' ? '把邀请码发给好友，邀请码 10 分钟内有效。'
      : binding?.phase === 'confirm' ? binding.owner ? `「${state?.peer?.name}」申请绑定，请确认。` : '申请已发送，等待好友确认。'
      : '创建邀请码，或输入好友发来的邀请码。');
    show('invite', !binding);
    show('join', !binding);
    show('code-wrap', binding?.phase === 'invite' && !!binding.code);
    text('code', binding?.code ?? '');
    show('confirm', binding?.phase === 'confirm' && binding.owner);
    show('cancel', !!binding);
    for (const id of ['invite', 'confirm', 'cancel']) button(id).disabled = !active;
    element('join').querySelector('button')!.disabled = !active;
    return;
  }

  const peer = state.peer!;
  const visit = state.visit;
  const away = visit?.from === state.own.id;
  text('peer', peer.name);
  text('presence', !online ? '好友状态暂不可用'
    : visit ? visit.phase === 'pending' ? '等待到访确认' : away ? '你的宠物在好友家' : '好友的宠物正在这里'
    : peer.online ? peer.quiet ? '在线 · 免打扰' : '在线' : '离线');
  text('visit', visit ? away ? '叫回来' : '送 TA 回家' : '去串门');
  button('visit').disabled = !active || (!visit && (!peer.online || peer.quiet));
  const visiting = online && visit?.phase === 'visiting';
  show('visit-actions', visiting);
  if (visiting) {
    const feedback = !visit.canPlay ? '双方更新桌宠后就能一起玩'
      : visit.interaction ? `正在${visitActions[visit.interaction.motion]}` : '';
    text('visit-action-status', feedback);
    show('visit-action-status', !!feedback);
    for (const item of actionButtons) item.disabled = !active || !visit.canPlay || !!visit.interaction;
  }
  input('quiet').checked = quietPending?.enabled ?? state.own.quiet;
  input('quiet').disabled = !active;
  button('unbind').disabled = !active;
  text('unbind', confirmUnbind ? '确认解除并删除记录' : '解除绑定');
  text('chat-tab', state.unread ? `聊天（${state.unread}）` : '聊天');
  setTab(shop);
  if (shop) {
    const recentGifts = state.messages.filter(message => message.kind === 'gift');
    renderList(giftMessages, merge(giftHistory, recentGifts), state.own.id, '还没有礼物记录');
  } else {
    renderList(messages, merge(earlier, state.messages), state.own.id, '还没有消息，打个招呼吧');
  }
  show('older', more ?? state.more);
  show('older-gifts', moreGifts);
  for (const id of ['older', 'older-gifts']) button(id).disabled = !active;
  element('compose').querySelector('button')!.disabled = !active;
  const retryingText = retry?.messageKind === 'text' && retry.body === draft.value.trim();
  element('compose').querySelector('button')!.textContent = retryingText ? '重试' : '发送';
  for (const sendGift of document.querySelectorAll<HTMLButtonElement>('.send-gift')) sendGift.disabled = !active;
  queueMicrotask(markRead);
}

let send: (action: FriendAction) => string;
void connectPanel(render).then((dispatch) => {
  send = dispatch;
  send({ kind: 'state' });
}).catch((error: unknown) => {
  console.error(error);
  text('error', '好友面板连接失败，请重新打开');
  show('error', true);
});

function paginate(type: 'history' | 'gifts', before: number, replacing = false) {
  if (view.connection !== 'online' || view.busy || pageRequest) return;
  pageRequest = { id: send({ kind: type, before }), type, replacing };
}

function submitMessage(kind: 'text' | 'gift', body: string) {
  if (view.connection !== 'online' || view.busy || pending || !body) return;
  const action = retry?.messageKind === kind && retry.body === body
    ? retry
    : { kind: 'message' as const, request: requestId(), messageKind: kind, body };
  pending = { id: send(action), action };
  text('send-state', '发送中…');
  show('send-state', true);
}

element('setup').addEventListener('submit', event => {
  event.preventDefault();
  send({ kind: 'connect', name: input('name').value, url: input('url').value, accessKey: input('access-key').value });
});
button('invite').onclick = () => send({ kind: 'invite' });
button('copy').onclick = async () => {
  const code = element('code').textContent!;
  try {
    await navigator.clipboard.writeText(code);
    text('copy', '已复制');
    setTimeout(() => text('copy', '复制'), 1_600);
  } catch {
    const selection = getSelection();
    const range = document.createRange();
    range.selectNodeContents(element('code'));
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
};
element('join').addEventListener('submit', event => {
  event.preventDefault();
  send({ kind: 'join', code: input('invite-code').value });
});
button('confirm').onclick = () => { if (bindingId) send({ kind: 'confirm', binding: bindingId }); };
button('cancel').onclick = () => { if (bindingId) send({ kind: 'unbind', binding: bindingId }); };
button('unbind').onclick = () => {
  if (confirmUnbind && bindingId) {
    send({ kind: 'unbind', binding: bindingId });
    confirmUnbind = false;
  } else {
    confirmUnbind = true;
    text('unbind', '确认解除并删除记录');
  }
};
button('retry').onclick = () => send({ kind: 'reconnect' });
button('forget').onclick = () => send({ kind: 'forget' });
button('visit').onclick = () => send({ kind: view.snapshot?.visit ? 'return' : 'visit' });
for (const item of actionButtons) item.onclick = () => {
  const visit = view.snapshot?.visit;
  if (visit?.phase === 'visiting' && visit.canPlay && !visit.interaction) {
    send({ kind: 'play', motion: item.dataset.motion as VisitMotion, visit: visit.id });
  }
};
input('quiet').onchange = () => {
  const enabled = input('quiet').checked;
  quietPending = { id: send({ kind: 'quiet', enabled }), enabled };
};
button('chat-tab').onclick = () => { shop = false; render(view); markRead(); };
button('gifts-tab').onclick = () => { shop = true; render(view); paginate('gifts', Number.MAX_SAFE_INTEGER, true); };
button('older').onclick = () => {
  const first = (earlier[0] ?? view.snapshot?.messages[0])?.id;
  if (first) paginate('history', first);
};
button('older-gifts').onclick = () => {
  if (giftHistory[0]) paginate('gifts', giftHistory[0].id);
};
element('compose').addEventListener('submit', event => { event.preventDefault(); submitMessage('text', draft.value.trim()); });
element('catalog').append(...(Object.entries(gifts) as [Gift, typeof gifts[Gift]][]).map(([id, gift]) => {
  const card = document.createElement('article');
  card.className = 'gift';
  const preview = document.createElement('button');
  preview.className = 'icon text-button';
  preview.type = 'button';
  preview.textContent = gift.icon;
  preview.setAttribute('aria-label', `预览${gift.name}`);
  preview.onclick = () => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      preview.animate([{ transform: 'scale(1)' }, { transform: 'translateY(-5px) scale(1.22)' }, { transform: 'scale(1)' }], 420);
    }
  };
  const name = document.createElement('strong');
  name.textContent = gift.name;
  const info = document.createElement('small');
  info.textContent = '免费';
  const give = document.createElement('button');
  give.type = 'button';
  give.className = 'send-gift';
  give.textContent = '赠送';
  give.setAttribute('aria-label', `赠送${gift.name}`);
  give.onclick = () => submitMessage('gift', id);
  card.append(preview, name, info, give);
  return card;
}));
if (!tauri && parent !== window) {
  show('preview-close', true);
  button('preview-close').onclick = () => parent.postMessage({ type: 'friend-close' }, location.origin);
}
window.addEventListener('focus', markRead);
document.addEventListener('visibilitychange', markRead);
