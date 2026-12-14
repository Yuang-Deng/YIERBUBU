import type { Character } from './bearScene';

export const gifts = {
  heart: { icon: '💗', name: '爱心' },
  flowers: { icon: '💐', name: '鲜花' },
  tea: { icon: '🧋', name: '奶茶' },
} as const;
export type Gift = keyof typeof gifts;

export const visitActions = {
  highFive: '击掌',
  wave: '打招呼',
  milkTea: '一起喝茶',
  petCat: '一起摸猫',
  chase: '你给我站住',
  cookie: '分你一口',
  bubbles: '吹泡泡',
  dance: '扭扭舞',
  photo: '拍合照',
  hug: '抱抱',
  snuggle: '贴贴',
  carry: '一把抱走',
  ride: '背背',
  bath: '搓泡泡',
  pat: '摸摸头',
  kiss: '亲脸颊',
} as const;
export type VisitMotion = keyof typeof visitActions;

export interface VisitInteraction {
  id: string;
  motion: VisitMotion;
  host: Character;
  initiator?: 'guest' | 'host';
  arrivalGreeting?: boolean;
  startsAt: number;
  endsAt: number;
}

export interface Visit {
  id: string;
  from: string;
  to: string;
  character: Character;
  phase: 'pending' | 'visiting';
  host?: Character;
  departedAt?: number;
  arrivedAt?: number;
  canPlay?: boolean;
  availableActions?: VisitMotion[];
  interaction?: VisitInteraction;
}

export interface HistoryPage {
  messages: Message[];
  more: boolean;
}
export interface Message {
  id: number;
  sender: string;
  kind: 'text' | 'gift';
  body: string;
  time: number;
}

export interface Snapshot extends HistoryPage {
  epoch: string;
  revision: number;
  serverTime?: number;
  own: { id: string; name: string; quiet: boolean };
  binding: (
    | { id: string; phase: 'waiting' | 'confirm'; confirmed: boolean }
    | { id: string; phase: 'bound' }
  ) | null;
  peer: { name: string; quiet: boolean; online: boolean } | null;
  visit: Visit | null;
  unread: number;
}

export type FriendMenu = 'hidden' | 'ready' | 'unavailable' | 'away' | 'hosting';

export interface FriendView {
  url: string;
  name: string;
  connection: 'setup' | 'connecting' | 'online' | 'offline' | 'expired';
  snapshot: Snapshot | null;
  busy: boolean;
  error: string;
  notice?: string;
  settled?: { id: string; ok: boolean; page?: HistoryPage };
}

export type FriendAction =
  | { kind: 'state' | 'reconnect' | 'forget' | 'visit' | 'return' }
  | { kind: 'claim'; url: string; name: string; code: string }
  | { kind: 'confirm' | 'cancel' | 'unbind'; binding: string }
  | { kind: 'quiet'; enabled: boolean }
  | { kind: 'play'; motion: VisitMotion; visit: string }
  | { kind: 'read'; through: number }
  | { kind: 'history' | 'gifts'; before: number }
  | { kind: 'message'; request: string; messageKind: 'text' | 'gift'; body: string };

export interface FriendRequest { id: string; action: FriendAction }

export function requestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');
}
