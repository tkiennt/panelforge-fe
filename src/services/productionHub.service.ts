import { CookieGroupHub } from './cookieHubConnection';

type Listener = (clients: WeakSet<object>, notify: (dispatch: () => void) => void) => void;

class ProductionHubService {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly pending = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly hub = new CookieGroupHub(
    'production',
    'Chapter',
    (connection, isCurrent) => {
      connection.on('ChapterChanged', (event: { chapterId?: string }) => {
        if (isCurrent() && event?.chapterId) this.emit(event.chapterId.toLowerCase());
      });
    },
    (chapterId) => this.emit(chapterId),
  );

  private emit(chapterId: string) {
    if (!this.listeners.has(chapterId) || this.pending.has(chapterId)) return;
    this.pending.set(
      chapterId,
      setTimeout(() => {
        this.pending.delete(chapterId);
        const clients = new WeakSet<object>();
        let notified = false;
        this.listeners.get(chapterId)?.forEach((listener) => {
          listener(clients, (dispatch) => {
            if (notified) return;
            notified = true;
            dispatch();
          });
        });
      }, 500),
    );
  }

  public subscribe(chapterId: string, listener: Listener): () => void {
    const key = chapterId.toLowerCase();
    const subscribers = this.listeners.get(key) ?? new Set<Listener>();
    this.listeners.set(key, subscribers);
    subscribers.add(listener);
    void this.hub.join(key);

    return () => {
      // Stale cleanup from the logged-out session can run after a new login.
      if (this.listeners.get(key) !== subscribers || !subscribers.delete(listener)) return;
      if (!subscribers.size) {
        this.listeners.delete(key);
        clearTimeout(this.pending.get(key));
        this.pending.delete(key);
      }
      void this.hub.leave(key);
    };
  }

  public disconnect(): Promise<void> {
    this.listeners.clear();
    this.pending.forEach((timer) => clearTimeout(timer));
    this.pending.clear();
    return this.hub.disconnect();
  }
}

export const productionHubService = new ProductionHubService();
