/**
 * useBlockingControl
 *
 * Encapsulates enable/disable blocking logic with notification feedback.
 * Used by DashboardView and InstanceCard so the logic lives in one place.
 */

import {
  useInstanceStore,
  type BulkBlockingResult,
} from "@/stores/instanceStore";
import { useNotificationStore } from "@/stores/notificationStore";

export function useBlockingControl() {
  const instanceStore = useInstanceStore();
  const notifications = useNotificationStore();

  async function toggleBlocking(id: string, enable: boolean): Promise<void> {
    try {
      if (enable) {
        await instanceStore.enableBlocking(id);
        notifications.success("Blocking enabled");
      } else {
        await instanceStore.disableBlocking(id, 0);
        notifications.warning("Blocking disabled");
      }
    } catch (err) {
      notifications.error(`Failed: ${(err as Error).message}`);
    }
  }

  function reportBulk(
    action: string,
    { ok, failed, skipped }: BulkBlockingResult,
    allDone: (message: string) => void,
  ): void {
    if (!failed.length && !skipped.length) {
      allDone(`${action} on all instances`);
      return;
    }
    const total = ok.length + failed.length + skipped.length;
    const parts = [`${action} on ${ok.length} of ${total} instances`];
    if (failed.length) {
      const names = failed.map((f) => `${f.name} (${f.message})`).join(", ");
      parts.push(`Failed: ${names}`);
    }
    if (skipped.length) parts.push(`Skipped (offline): ${skipped.join(", ")}`);
    notifications.warning(parts.join(". "));
  }

  async function enableAll(): Promise<void> {
    reportBulk(
      "Blocking enabled",
      await instanceStore.enableAllBlocking(),
      notifications.success,
    );
  }

  async function disableAll(seconds: number): Promise<void> {
    const label = seconds > 0 ? `for ${seconds}s` : "indefinitely";
    reportBulk(
      `Blocking disabled ${label}`,
      await instanceStore.disableAllBlocking(seconds),
      notifications.warning,
    );
  }

  return { toggleBlocking, enableAll, disableAll };
}
