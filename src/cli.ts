#!/usr/bin/env node

import { Command } from "commander";
import { captureScreen } from "./capture.js";
import { SnapshotStorage } from "./storage.js";
import {
  startDaemon,
  stopDaemon,
  isDaemonRunning,
  runDaemonWorker,
} from "./daemon.js";
import path from "path";
import os from "os";

const program = new Command();

program
  .name("screensnapd")
  .description("Screen snapshot daemon with automatic rotation")
  .version("1.0.0");

// Start the background daemon
program
  .command("start")
  .description("Start the background snapshot daemon")
  .option("-i, --interval <seconds>", "Capture interval in seconds", "10")
  .option("-q, --quality <percent>", "JPEG quality 1-100 (default: 60)", "60")
  .option("-s, --scale <factor>", "Scale factor 0.1-1.0 (default: 0.5)", "0.5")
  .option("-d, --storage-dir <path>", "Custom storage directory")
  .action((options) => {
    const intervalMs = parseInt(options.interval, 10) * 1000;
    const quality = parseInt(options.quality, 10);
    const scale = parseFloat(options.scale);
    const result = startDaemon({
      intervalMs,
      storageDir: options.storageDir,
      quality,
      scale,
    });
    console.log(result.message);
    process.exit(result.success ? 0 : 1);
  });

// Stop the daemon
program
  .command("stop")
  .description("Stop the background snapshot daemon")
  .action(() => {
    const result = stopDaemon();
    console.log(result.message);
    process.exit(result.success ? 0 : 1);
  });

// Check daemon status
program
  .command("status")
  .description("Check if the daemon is running")
  .action(() => {
    const status = isDaemonRunning();
    if (status.running) {
      console.log(`Daemon is running (PID: ${status.pid})`);
    } else {
      console.log("Daemon is not running");
    }

    // Also show storage stats
    const storage = new SnapshotStorage();
    const stats = storage.getStats();
    console.log(`\nStorage Statistics:`);
    console.log(`  Snapshots: ${stats.totalSnapshots}`);
    console.log(`  Storage: ${(stats.totalSizeBytes / 1024 / 1024).toFixed(2)} MB`);
    if (stats.oldestTimestamp) {
      console.log(`  Oldest: ${new Date(stats.oldestTimestamp).toISOString()}`);
    }
    if (stats.newestTimestamp) {
      console.log(`  Newest: ${new Date(stats.newestTimestamp).toISOString()}`);
    }
  });

// Take a single snapshot
program
  .command("snap")
  .description("Take a single snapshot immediately")
  .option("-q, --quality <percent>", "JPEG quality 1-100 (default: 60)", "60")
  .option("-s, --scale <factor>", "Scale factor 0.1-1.0 (default: 0.5)", "0.5")
  .option("-d, --storage-dir <path>", "Custom storage directory")
  .action((options) => {
    const storage = new SnapshotStorage({ storageDir: options.storageDir });
    const quality = parseInt(options.quality, 10);
    const scale = parseFloat(options.scale);
    try {
      const filepath = captureScreen({ 
        outputDir: storage.getStorageDir(),
        quality,
        scale,
      });
      console.log(`Snapshot saved: ${filepath}`);
    } catch (error) {
      console.error("Failed to capture:", error);
      process.exit(1);
    }
  });

// Query snapshots by time range
program
  .command("query")
  .description("Get snapshots within a time range")
  .option("-s, --start <time>", "Start time (ISO string, timestamp, or relative like '2m ago')")
  .option("-e, --end <time>", "End time (ISO string, timestamp, or 'now')", "now")
  .option("-d, --storage-dir <path>", "Custom storage directory")
  .option("--json", "Output as JSON")
  .action((options) => {
    const storage = new SnapshotStorage({ storageDir: options.storageDir });

    const parseTime = (timeStr: string): number => {
      if (timeStr === "now") {
        return Date.now();
      }

      // Handle relative time like "2m ago", "30s ago", "1m ago"
      const relativeMatch = timeStr.match(/^(\d+)(s|m|h)\s*ago$/i);
      if (relativeMatch) {
        const value = parseInt(relativeMatch[1], 10);
        const unit = relativeMatch[2].toLowerCase();
        const multipliers: Record<string, number> = {
          s: 1000,
          m: 60 * 1000,
          h: 60 * 60 * 1000,
        };
        return Date.now() - value * multipliers[unit];
      }

      // Try as timestamp
      const timestamp = parseInt(timeStr, 10);
      if (!isNaN(timestamp) && timestamp > 1000000000000) {
        return timestamp;
      }

      // Try as ISO string
      const date = new Date(timeStr);
      if (!isNaN(date.getTime())) {
        return date.getTime();
      }

      throw new Error(`Invalid time format: ${timeStr}`);
    };

    try {
      const startTime = options.start ? parseTime(options.start) : Date.now() - 5 * 60 * 1000;
      const endTime = parseTime(options.end);

      const snapshots = storage.getSnapshotsInRange(startTime, endTime);

      if (options.json) {
        console.log(
          JSON.stringify(
            snapshots.map((s) => ({
              path: s.path,
              timestamp: s.timestamp,
              time: new Date(s.timestamp).toISOString(),
            })),
            null,
            2
          )
        );
      } else {
        if (snapshots.length === 0) {
          console.log("No snapshots found in the specified time range");
        } else {
          console.log(`Found ${snapshots.length} snapshot(s):\n`);
          for (const snapshot of snapshots) {
            console.log(`  ${new Date(snapshot.timestamp).toISOString()}`);
            console.log(`    ${snapshot.path}\n`);
          }
        }
      }
    } catch (error) {
      console.error("Error:", error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// List all snapshots
program
  .command("list")
  .description("List all stored snapshots")
  .option("-d, --storage-dir <path>", "Custom storage directory")
  .option("--json", "Output as JSON")
  .action((options) => {
    const storage = new SnapshotStorage({ storageDir: options.storageDir });
    const snapshots = storage.getSnapshots();

    if (options.json) {
      console.log(
        JSON.stringify(
          snapshots.map((s) => ({
            path: s.path,
            timestamp: s.timestamp,
            time: new Date(s.timestamp).toISOString(),
          })),
          null,
          2
        )
      );
    } else {
      if (snapshots.length === 0) {
        console.log("No snapshots stored");
      } else {
        console.log(`Stored snapshots (${snapshots.length}):\n`);
        for (const snapshot of snapshots) {
          console.log(`  ${new Date(snapshot.timestamp).toISOString()}`);
          console.log(`    ${snapshot.path}\n`);
        }
      }
    }
  });

// Clean up old snapshots manually
program
  .command("rotate")
  .description("Manually rotate/clean old snapshots (older than 5 minutes)")
  .option("-d, --storage-dir <path>", "Custom storage directory")
  .action((options) => {
    const storage = new SnapshotStorage({ storageDir: options.storageDir });
    const removed = storage.rotateSnapshots();
    console.log(`Removed ${removed} old snapshot(s)`);
  });

// Delete all snapshots
program
  .command("clear")
  .description("Delete all stored snapshots")
  .option("-d, --storage-dir <path>", "Custom storage directory")
  .option("-y, --yes", "Skip confirmation prompt")
  .action((options) => {
    const storage = new SnapshotStorage({ storageDir: options.storageDir });
    const snapshots = storage.getSnapshots();
    
    if (snapshots.length === 0) {
      console.log("No snapshots to delete");
      return;
    }

    if (!options.yes) {
      console.log(`This will delete ${snapshots.length} snapshot(s).`);
      console.log("Use --yes to confirm deletion.");
      return;
    }

    const removed = storage.clearAll();
    console.log(`Deleted ${removed} snapshot(s)`);
  });

// Internal command for daemon worker (not shown in help)
program
  .command("daemon-worker", { hidden: true })
  .option("-i, --interval <ms>", "Interval in milliseconds")
  .option("-q, --quality <percent>", "JPEG quality")
  .option("-s, --scale <factor>", "Scale factor")
  .option("-d, --storage-dir <path>", "Storage directory")
  .action(async (options) => {
    await runDaemonWorker({
      intervalMs: options.interval ? parseInt(options.interval, 10) : undefined,
      quality: options.quality ? parseInt(options.quality, 10) : undefined,
      scale: options.scale ? parseFloat(options.scale) : undefined,
      storageDir: options.storageDir,
    });
  });

program.parse();
