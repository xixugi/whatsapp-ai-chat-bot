import * as webpush from "web-push";
import type { TenantRepository } from "./tenant-repository.js";

export interface PushConfig {
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export class PushService {
  readonly enabled: boolean;

  constructor(
    private readonly repository: TenantRepository,
    config: PushConfig,
  ) {
    this.enabled = Boolean(
      config.VAPID_PUBLIC_KEY &&
      config.VAPID_PRIVATE_KEY &&
      config.VAPID_SUBJECT,
    );
    if (this.enabled) {
      webpush.setVapidDetails(
        config.VAPID_SUBJECT!,
        config.VAPID_PUBLIC_KEY!,
        config.VAPID_PRIVATE_KEY!,
      );
    }
  }

  async notify(
    userId: string,
    payload: { title: string; body: string; url?: string },
  ) {
    if (!this.enabled) return;
    const subscriptions = await this.repository.listPushSubscriptions(userId);
    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: {
                p256dh: subscription.p256dh,
                auth: subscription.auth,
              },
            },
            JSON.stringify(payload),
          );
        } catch (error) {
          if (
            typeof error === "object" &&
            error !== null &&
            "statusCode" in error &&
            (error.statusCode === 404 || error.statusCode === 410)
          ) {
            await this.repository.deletePushSubscription(
              userId,
              subscription.endpoint,
            );
          } else {
            throw error;
          }
        }
      }),
    );
  }
}
