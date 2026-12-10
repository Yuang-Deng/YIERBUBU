import type { Character } from './bearScene';
import { requestId, visitActions } from './friendTypes';
import type { FriendRequest, FriendView, HistoryPage, Message, Snapshot } from './friendTypes';

const storageKey = 'yierbubu-friend-device';
const defaultServiceUrl = 'https://8.215.11.106';
interface Device { url: string; token: string; name: string }
class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function post<T>(url: string, path: string, body: object, token?: string, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, 9_000);
  signal?.addEventListener('abort', abort, { once: true });
  try {
    if (signal?.aborted) abort();
    const response = await fetch(url + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body), signal: controller.signal, redirect: 'error',
    });
    if (!response.ok) {
      const data = response.headers.get('content-type')?.startsWith('application/json')
        ? await response.json() as { error?: string } : {};
      throw new ApiError(data.error ?? `服务请求失败（${response.status}）`, response.status);
    }
    return await response.json() as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

function messageFor(error: unknown): string {
  return error instanceof ApiError || error instanceof SyntaxError ? error.message : '无法连接好友服务，请检查地址和网络';
}

function serviceUrl(raw: string): string {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new SyntaxError('请输入完整的服务地址'); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(import.meta.env.DEV && loopback && url.protocol === 'http:')) ||
      url.username || url.password || url.search || url.hash) {
    throw new SyntaxError('请输入 HTTPS 服务地址');
  }
  return url.href.replace(/\/$/, '');
}

function loadDevice(): Device | null {
  const saved = localStorage.getItem(storageKey);
  if (!saved) return null;
  try {
    const device = JSON.parse(saved) as Device;
    if (/^[0-9a-f]{64}$/.test(device.token) && typeof device.name === 'string' && serviceUrl(device.url) === device.url) return device;
  } catch (error) { console.error('读取好友设备失败', error); }
  localStorage.removeItem(storageKey);
  return null;
}

export class FriendClient {
  private device = loadDevice();
  private view: FriendView = {
    url: this.device?.url ?? defaultServiceUrl, name: this.device?.name ?? '',
    connection: 'setup', snapshot: null, busy: false, error: '',
  };
  private sync?: AbortController;
  private readonly session = requestId();
  private arriving?: string;

  constructor(private readonly character: () => Character,
    private readonly onView: (view: FriendView, incoming?: Message) => void) {}

  start() { if (this.device) this.listen(); else this.publish(); }

  refreshCharacter() { if (this.device && this.sync) this.listen(false); }

  private publish(incoming?: Message) {
    this.onView({ ...this.view }, incoming);
  }

  private accept(next: Snapshot) {
    const old = this.view.snapshot;
    if (old?.epoch === next.epoch && next.revision < old.revision) return;
    const last = old?.messages.at(-1)?.id ?? 0;
    const incoming = this.view.connection === 'online' && old?.epoch === next.epoch && old.binding?.phase === 'bound' && old.binding.id === next.binding?.id
      && !next.own.quiet
      ? [...next.messages].reverse().find((message) => message.id > last && message.sender !== next.own.id) : undefined;
    if (old?.binding && !next.binding) {
      this.view.notice = old.binding.phase === 'bound' ? '好友绑定已解除' : '配对已取消或过期，请使用新码';
    }
    if (next.binding) this.view.notice = undefined;
    this.view.snapshot = next;
    this.view.connection = 'online';
    this.publish(incoming);
    const visit = next.visit;
    if (visit?.phase === 'pending' && visit.to === next.own.id && next.binding && this.arriving !== visit.id) {
      this.arriving = visit.id;
      const device = this.device!;
      void post<Snapshot>(device.url, '/arrive', { binding: next.binding.id, visit: visit.id }, device.token)
        .then((result) => { if (this.device === device && this.sync) this.accept(result); })
        .catch((error: unknown) => { if (!(error instanceof ApiError && error.status === 409)) console.error('串门确认失败', error); })
        .finally(() => { if (this.arriving === visit.id) this.arriving = undefined; });
    }
  }

  private listen(showConnecting = true) {
    const device = this.device!;
    this.sync?.abort();
    const controller = new AbortController();
    this.sync = controller;
    if (showConnecting) {
      this.view.connection = 'connecting';
      this.view.error = '';
      this.publish();
    }
    void (async () => {
      while (!controller.signal.aborted) {
        try {
          const revision = this.view.snapshot?.revision;
          const next = await post<Snapshot>(device.url, '/sync', {
            character: this.character(), session: this.session, visitActions: true, supportedActions: Object.keys(visitActions), ...(revision === undefined ? {} : { revision, epoch: this.view.snapshot?.epoch }),
          }, device.token, controller.signal);
          if (controller.signal.aborted) return;
          if (this.view.connection !== 'online') this.view.error = '';
          this.accept(next);
          if (!next.binding) {
            if (this.sync === controller) this.sync = undefined;
            return;
          }
        } catch (error) {
          if (controller.signal.aborted) return;
          this.view.connection = error instanceof ApiError && error.status === 401 ? 'expired' : 'offline';
          this.view.error = messageFor(error);
          if (this.view.connection === 'expired') this.view.snapshot = null;
          else if (this.view.snapshot) this.view.snapshot = { ...this.view.snapshot, visit: null };
          this.publish();
          if (this.view.connection === 'expired') return;
          await new Promise((resolve) => setTimeout(resolve, 2_000));
        }
      }
    })();
  }

  async request({ id, action }: FriendRequest) {
    if (action.kind === 'state') { this.publish(); return; }
    if (this.view.busy) {
      this.view.settled = { id, ok: false };
      this.view.error = '正在处理上一项操作，请稍后再试';
      this.publish();
      return;
    }
    this.view.busy = true;
    this.view.error = '';
    this.view.settled = undefined;
    this.publish();
    let page: HistoryPage | undefined;
    let ok = false;
    try {
      if (action.kind === 'claim') {
        const url = serviceUrl(action.url);
        const name = action.name.trim();
        const code = action.code.trim();
        if (!/^[a-f0-9]{32}$/i.test(code)) throw new SyntaxError('请输入完整的 32 位配对码');
        if (this.device && this.device.url !== url) throw new SyntaxError('请先断开当前服务');
        const existing = this.device;
        const device = existing ?? { url, name, token: requestId() + requestId() };
        // Save the credential before claiming a seat so a lost response cannot claim another.
        if (!existing) {
          localStorage.setItem(storageKey, JSON.stringify(device));
          this.device = device;
          this.view.url = url;
          this.view.name = name;
        }
        let next: Snapshot;
        try {
          next = await post<Snapshot>(url, '/claim', { name, code }, device.token);
        } catch (error) {
          if (!existing) {
            if (error instanceof ApiError && error.status < 500) {
              localStorage.removeItem(storageKey);
              this.device = null;
            } else {
              this.listen(false);
            }
          }
          throw error;
        }
        device.name = next.own.name;
        localStorage.setItem(storageKey, JSON.stringify(device));
        this.view.name = device.name;
        this.accept(next);
        this.listen(false);
      } else if (action.kind === 'forget') {
        if (this.view.snapshot?.binding && this.view.connection !== 'expired') {
          throw new SyntaxError('请先解除好友绑定或取消邀请');
        }
        this.sync?.abort();
        this.sync = undefined;
        this.device = null;
        localStorage.removeItem(storageKey);
        this.view.snapshot = null;
        this.view.url = defaultServiceUrl;
        this.view.name = '';
        this.view.notice = undefined;
        this.view.connection = 'setup';
      } else if (action.kind === 'reconnect') {
        if (this.device) this.listen();
      } else {
        const device = this.device;
        if (!device || this.view.connection !== 'online') throw new SyntaxError('好友服务未连接');
        const { binding, visit } = this.view.snapshot!;
        const payload = { ...action, binding: 'binding' in action ? action.binding : binding?.id, visit: 'visit' in action ? action.visit : visit?.id };
        if (action.kind === 'history' || action.kind === 'gifts') {
          page = await post<HistoryPage>(device.url, '/' + action.kind, payload, device.token);
        } else {
          const next = await post<Snapshot>(device.url, '/' + action.kind, action.kind === 'message'
            ? { ...payload, kind: action.messageKind } : payload, device.token);
          this.accept(next);
        }
      }
      ok = true;
    } catch (error) {
      this.view.error = messageFor(error);
    } finally {
      this.view.busy = false;
      this.view.settled = { id, ok, page };
      this.publish();
      this.view.settled = undefined;
    }
  }
}
