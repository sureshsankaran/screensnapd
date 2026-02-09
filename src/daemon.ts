import { existsSync, readFileSync, writeFileSync, unlinkSync, mkdirSync } from "fs";
import path from "path";
import os from "os";
import { spawn } from "child_process";
import { captureScreen } from "./capture.js";
import { SnapshotStorage } from "./storage.js";

const PID_FILE = path.join(os.homedir(), ".screensnapd", "daemon.pid");
const DEFAULT_INTERVAL_MS = 10 * 1000; // 10 seconds
const DEFAULT_QUALITY = 60;
const DEFAULT_SCALE = 0.5;

export interface DaemonConfig {
  intervalMs?: number;
  storageDir?: string;
  quality?: number;
  scale?: number;
}

/**
 * Check if daemon is running
 */
export function isDaemonRunning(): { running: boolean; pid: number | null } {
  if (!existsSync(PID_FILE)) {
    return { running: false, pid: null };
  }

  try {
    const pid = parseInt(readFileSync(PID_FILE, "utf-8").trim(), 10);
    // Check if process is actually running
    process.kill(pid, 0);
    return { running: true, pid };
  } catch {
    // Process not running, clean up stale PID file
    try {
      unlinkSync(PID_FILE);
    } catch {
      // Ignore
    }
    return { running: false, pid: null };
  }
}

/**
 * Start the daemon as a background process
 */
export function startDaemon(config: DaemonConfig = {}): {
  success: boolean;
  message: string;
  pid?: number;
} {
  const status = isDaemonRunning();
  if (status.running) {
    return {
      success: false,
      message: `Daemon already running with PID ${status.pid}`,
    };
  }

  // Ensure directories exist
  const daemonDir = path.dirname(PID_FILE);
  if (!existsSync(daemonDir)) {
    mkdirSync(daemonDir, { recursive: true });
  }

  // Start daemon as detached background process
  const args = ["daemon-worker"];
  if (config.intervalMs) {
    args.push("--interval", config.intervalMs.toString());
  }
  if (config.storageDir) {
    args.push("--storage-dir", config.storageDir);
  }
  if (config.quality) {
    args.push("--quality", config.quality.toString());
  }
  if (config.scale) {
    args.push("--scale", config.scale.toString());
  }

  const child = spawn(process.execPath, [process.argv[1], ...args], {
    detached: true,
    stdio: ["ignore", "ignore", "ignore"],
  });

  child.unref();

  if (child.pid) {
    writeFileSync(PID_FILE, child.pid.toString());
    return {
      success: true,
      message: `Daemon started with PID ${child.pid}`,
      pid: child.pid,
    };
  }

  return { success: false, message: "Failed to start daemon" };
}

/**
 * Stop the running daemon
 */
export function stopDaemon(): { success: boolean; message: string } {
  const status = isDaemonRunning();
  if (!status.running || !status.pid) {
    return { success: false, message: "Daemon is not running" };
  }

  try {
    process.kill(status.pid, "SIGTERM");
    // Give it a moment to clean up
    setTimeout(() => {
      try {
        unlinkSync(PID_FILE);
      } catch {
        // Ignore
      }
    }, 100);
    return { success: true, message: `Daemon stopped (PID ${status.pid})` };
  } catch (error) {
    return {
      success: false,
      message: `Failed to stop daemon: ${error instanceof Error ? error.message : error}`,
    };
  }
}

/**
 * Run the daemon worker loop (called when daemon-worker command is used)
 */
export async function runDaemonWorker(config: DaemonConfig = {}): Promise<void> {
  const intervalMs = config.intervalMs || DEFAULT_INTERVAL_MS;
  const quality = config.quality || DEFAULT_QUALITY;
  const scale = config.scale || DEFAULT_SCALE;
  const storage = new SnapshotStorage({ storageDir: config.storageDir });

  console.log(`Daemon worker started. Interval: ${intervalMs}ms, Quality: ${quality}, Scale: ${scale}`);
  console.log(`Storage directory: ${storage.getStorageDir()}`);

  // Handle graceful shutdown
  const shutdown = () => {
    console.log("Daemon shutting down...");
    try {
      unlinkSync(PID_FILE);
    } catch {
      // Ignore
    }
    process.exit(0);
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  // Write PID file
  writeFileSync(PID_FILE, process.pid.toString());

  // Main capture loop
  const captureLoop = async () => {
    try {
      const filepath = captureScreen({ 
        outputDir: storage.getStorageDir(),
        quality,
        scale,
      });
      console.log(`Captured: ${filepath}`);
      
      // Rotate old snapshots
      const removed = storage.rotateSnapshots();
      if (removed > 0) {
        console.log(`Rotated ${removed} old snapshot(s)`);
      }
    } catch (error) {
      console.error("Capture error:", error);
    }
  };

  // Initial capture
  await captureLoop();

  // Schedule periodic captures
  setInterval(captureLoop, intervalMs);
}
