import { aiStreamService } from './aiStream.service';
import { notificationHubService } from './notificationHub.service';
import { productionHubService } from './productionHub.service';

export function disconnectRealtimeHubs(): Promise<void[]> {
  return Promise.all([
    aiStreamService.disconnect(),
    notificationHubService.resetSession(),
    productionHubService.disconnect(),
  ]);
}
