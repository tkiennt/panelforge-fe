import { HubConnectionState } from '@microsoft/signalr';
import { vi } from 'vitest';

export function fakeSignalRHub(attemptStart = async () => {}) {
  const events = new Map<string, (data: unknown) => void>();
  let reconnecting: () => void;
  let reconnected: () => void;
  let closed: () => void;
  const hub = {
    state: HubConnectionState.Disconnected,
    on: vi.fn((event: string, callback: (data: unknown) => void) => events.set(event, callback)),
    onreconnecting: vi.fn((callback: () => void) => {
      reconnecting = callback;
    }),
    onreconnected: vi.fn((callback: () => void) => {
      reconnected = callback;
    }),
    onclose: vi.fn((callback: () => void) => {
      closed = callback;
    }),
    start: vi.fn(async () => {
      await attemptStart();
      hub.state = HubConnectionState.Connected;
    }),
    stop: vi.fn(async () => {
      hub.state = HubConnectionState.Disconnected;
      closed?.();
    }),
    invoke: vi.fn(async (_method: string, _id: string) => {}),
    emit: (event: string, value: unknown) => events.get(event)?.(value),
    reconnect: () => {
      hub.state = HubConnectionState.Reconnecting;
      reconnecting?.();
      hub.state = HubConnectionState.Connected;
      reconnected?.();
    },
    close: () => {
      hub.state = HubConnectionState.Disconnected;
      closed?.();
    },
  };
  return hub;
}
