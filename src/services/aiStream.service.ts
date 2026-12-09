import { CookieGroupHub } from './cookieHubConnection';

export interface StepRecordedEvent {
  runId: string;
  stepIndex: number;
  agent: string;
  round: number;
  succeeded: boolean;
  runStatus: string;
}

export interface RunStatusChangedEvent {
  runId: string;
  status: string;
  errorCode?: string;
  errorMessage?: string;
}

class AiStreamService {
  private sessionVersion = 0;
  private readonly stepHandlers = new Set<(event: StepRecordedEvent) => void>();
  private readonly statusHandlers = new Set<(event: RunStatusChangedEvent) => void>();
  private readonly restoredHandlers = new Set<(id: string) => void>();
  private readonly hub = new CookieGroupHub(
    'ai-stream',
    'Run',
    (connection, isCurrent) => {
      connection.on('StepRecorded', (data: StepRecordedEvent) => {
        if (isCurrent()) this.stepHandlers.forEach((handler) => handler(data));
      });
      connection.on('RunStatusChanged', (data: RunStatusChangedEvent) => {
        if (isCurrent()) this.statusHandlers.forEach((handler) => handler(data));
      });
    },
    (id) => this.restoredHandlers.forEach((handler) => handler(id)),
  );

  public connect(): Promise<void> {
    return this.hub.connect();
  }

  public joinRun(runId: string): Promise<void> {
    return this.hub.join(runId.toLowerCase());
  }

  public leaveRun(runId: string): Promise<void> {
    return this.hub.leave(runId.toLowerCase());
  }

  public watchRun(runId: string): () => void {
    const version = this.sessionVersion;
    let watching = true;
    void this.joinRun(runId);
    return () => {
      if (!watching || version !== this.sessionVersion) return;
      watching = false;
      void this.leaveRun(runId);
    };
  }

  public onStepRecorded(handler: (event: StepRecordedEvent) => void): () => void {
    this.stepHandlers.add(handler);
    return () => this.stepHandlers.delete(handler);
  }

  public onRunStatusChanged(handler: (event: RunStatusChangedEvent) => void): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  public onRunResynchronized(handler: (runId: string) => void): () => void {
    this.restoredHandlers.add(handler);
    return () => this.restoredHandlers.delete(handler);
  }

  public disconnect(): Promise<void> {
    this.sessionVersion++;
    this.stepHandlers.clear();
    this.statusHandlers.clear();
    this.restoredHandlers.clear();
    return this.hub.disconnect();
  }
}

export const aiStreamService = new AiStreamService();
