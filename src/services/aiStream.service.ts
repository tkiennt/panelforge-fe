// src/services/aiStream.service.ts
import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';

export interface StepRecordedEvent {
  runId: string;
  stepIndex: number;
  agent: string;
  round: number;
  succeeded: boolean;
  outputJson?: string;
  errorCode?: string;
  errorMessage?: string;
  runStatus: string;
}

export interface RunStatusChangedEvent {
  runId: string;
  status: string;
  errorCode?: string;
  errorMessage?: string;
}

class AiStreamService {
  private connection: HubConnection | null = null;
  private stepHandlers = new Set<(event: StepRecordedEvent) => void>();
  private statusHandlers = new Set<(event: RunStatusChangedEvent) => void>();
  private activeRuns = new Set<string>();
  private connectPromise: Promise<HubConnection | null> | null = null;

  private getHubUrl(): string {
    // Cùng base với axiosClient (đã gồm /api): BE map hub tại /api/hubs/ai-stream để cookie pf_access (Path=/api) đi kèm.
    const apiBase =
      import.meta.env.VITE_API_URL ||
      import.meta.env.VITE_API_BASE_URL ||
      'http://localhost:5044/api';
    return `${apiBase.replace(/\/$/, '')}/hubs/ai-stream`;
  }

  public async connect(): Promise<HubConnection | null> {
    if (this.connection && this.connection.state === HubConnectionState.Connected) {
      return this.connection;
    }

    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = (async () => {
      try {
        const hubUrl = this.getHubUrl();

        this.connection = new HubConnectionBuilder()
          .withUrl(hubUrl, {
            accessTokenFactory: () =>
              localStorage.getItem('token') ||
              localStorage.getItem('jwt_token') ||
              localStorage.getItem('pf_token') ||
              '',
            withCredentials: true,
            // Hub bắt đăng nhập: negotiate là POST, BE chỉ nhận cookie pf_access cho POST khi có header chống CSRF.
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
          })
          .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
          .configureLogging(LogLevel.Warning)
          .build();

        this.connection.on('StepRecorded', (data: StepRecordedEvent) => {
          this.stepHandlers.forEach((handler) => handler(data));
        });

        this.connection.on('RunStatusChanged', (data: RunStatusChangedEvent) => {
          this.statusHandlers.forEach((handler) => handler(data));
        });

        this.connection.onreconnected(() => {
          // Re-join active runs upon reconnection
          this.activeRuns.forEach((runId) => {
            this.connection?.invoke('JoinRun', runId).catch(console.error);
          });
        });

        await this.connection.start();
        return this.connection;
      } catch (err) {
        console.warn(
          '[AiStreamService] Không thể kết nối SignalR Hub, chuyển sang cơ chế Polling an toàn:',
          err,
        );
        return null;
      } finally {
        this.connectPromise = null;
      }
    })();

    return this.connectPromise;
  }

  public async joinRun(runId: string): Promise<void> {
    if (!runId) return;
    this.activeRuns.add(runId);
    if (!this.connection || this.connection.state !== HubConnectionState.Connected) {
      await this.connect();
    }
    if (this.connection && this.connection.state === HubConnectionState.Connected) {
      try {
        await this.connection.invoke('JoinRun', runId);
      } catch (err) {
        console.warn(`[AiStreamService] Lỗi khi JoinRun(${runId}):`, err);
      }
    }
  }

  public async leaveRun(runId: string): Promise<void> {
    if (!runId) return;
    this.activeRuns.delete(runId);
    if (this.connection && this.connection.state === HubConnectionState.Connected) {
      try {
        await this.connection.invoke('LeaveRun', runId);
      } catch {
        // ignore
      }
    }
  }

  public onStepRecorded(handler: (event: StepRecordedEvent) => void): () => void {
    this.stepHandlers.add(handler);
    return () => this.stepHandlers.delete(handler);
  }

  public onRunStatusChanged(handler: (event: RunStatusChangedEvent) => void): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  public async disconnect(): Promise<void> {
    if (this.connection) {
      try {
        await this.connection.stop();
      } catch {
        // ignore
      }
      this.connection = null;
    }
    this.activeRuns.clear();
  }
}

export const aiStreamService = new AiStreamService();
