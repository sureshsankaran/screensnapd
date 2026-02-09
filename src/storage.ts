import { existsSync, mkdirSync, readdirSync, unlinkSync, statSync } from "fs";
import path from "path";
import os from "os";
import { getTimestampFromFilename } from "./capture.js";

const DEFAULT_STORAGE_DIR = path.join(os.homedir(), ".screensnapd", "snapshots");
const DEFAULT_RETENTION_MS = 5 * 60 * 1000; // 5 minutes

export interface StorageConfig {
  storageDir?: string;
  retentionMs?: number;
}

export class SnapshotStorage {
  private storageDir: string;
  private retentionMs: number;

  constructor(config: StorageConfig = {}) {
    this.storageDir = config.storageDir || DEFAULT_STORAGE_DIR;
    this.retentionMs = config.retentionMs || DEFAULT_RETENTION_MS;

    // Ensure storage directory exists
    if (!existsSync(this.storageDir)) {
      mkdirSync(this.storageDir, { recursive: true });
    }
  }

  getStorageDir(): string {
    return this.storageDir;
  }

  /**
   * Get all snapshot files sorted by timestamp (newest first)
   */
  getSnapshots(): { path: string; timestamp: number }[] {
    if (!existsSync(this.storageDir)) {
      return [];
    }

    const files = readdirSync(this.storageDir);
    const snapshots: { path: string; timestamp: number }[] = [];

    for (const file of files) {
      const timestamp = getTimestampFromFilename(file);
      if (timestamp !== null) {
        snapshots.push({
          path: path.join(this.storageDir, file),
          timestamp,
        });
      }
    }

    // Sort by timestamp descending (newest first)
    return snapshots.sort((a, b) => b.timestamp - a.timestamp);
  }

  /**
   * Get snapshots within a time range
   */
  getSnapshotsInRange(
    startTime: number,
    endTime: number
  ): { path: string; timestamp: number }[] {
    const snapshots = this.getSnapshots();
    return snapshots.filter(
      (s) => s.timestamp >= startTime && s.timestamp <= endTime
    );
  }

  /**
   * Remove snapshots older than retention period
   */
  rotateSnapshots(): number {
    const cutoffTime = Date.now() - this.retentionMs;
    const snapshots = this.getSnapshots();
    let removedCount = 0;

    for (const snapshot of snapshots) {
      if (snapshot.timestamp < cutoffTime) {
        try {
          unlinkSync(snapshot.path);
          removedCount++;
        } catch (error) {
          console.error(`Failed to remove ${snapshot.path}:`, error);
        }
      }
    }

    return removedCount;
  }

  /**
   * Delete all snapshots
   */
  clearAll(): number {
    const snapshots = this.getSnapshots();
    let removedCount = 0;

    for (const snapshot of snapshots) {
      try {
        unlinkSync(snapshot.path);
        removedCount++;
      } catch (error) {
        console.error(`Failed to remove ${snapshot.path}:`, error);
      }
    }

    return removedCount;
  }

  /**
   * Get storage statistics
   */
  getStats(): {
    totalSnapshots: number;
    oldestTimestamp: number | null;
    newestTimestamp: number | null;
    totalSizeBytes: number;
  } {
    const snapshots = this.getSnapshots();
    let totalSize = 0;

    for (const snapshot of snapshots) {
      try {
        const stats = statSync(snapshot.path);
        totalSize += stats.size;
      } catch {
        // File might have been deleted
      }
    }

    return {
      totalSnapshots: snapshots.length,
      oldestTimestamp: snapshots.length > 0 ? snapshots[snapshots.length - 1].timestamp : null,
      newestTimestamp: snapshots.length > 0 ? snapshots[0].timestamp : null,
      totalSizeBytes: totalSize,
    };
  }
}
