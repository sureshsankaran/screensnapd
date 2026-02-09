import { execSync } from "child_process";
import { existsSync, mkdirSync, unlinkSync } from "fs";
import path from "path";

export interface CaptureOptions {
  outputDir: string;
  format?: "png" | "jpg";
  quality?: number; // JPEG quality 1-100 (default: 60)
  scale?: number; // Scale factor 0.1-1.0 (default: 0.5 = 50%)
}

/**
 * Captures a screenshot using macOS screencapture command
 * Compresses and scales for smaller file size while maintaining reasonable quality
 * Returns the path to the saved screenshot
 */
export function captureScreen(options: CaptureOptions): string {
  const { 
    outputDir, 
    format = "jpg",
    quality = 60,
    scale = 0.5 
  } = options;

  // Ensure output directory exists
  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true });
  }

  // Generate filename with timestamp
  const timestamp = Date.now();
  const filename = `snapshot_${timestamp}.${format}`;
  const filepath = path.join(outputDir, filename);

  try {
    if (format === "jpg") {
      // Capture as PNG first (screencapture doesn't support jpg quality control well)
      const tempPng = path.join(outputDir, `temp_${timestamp}.png`);
      
      // Capture screenshot
      execSync(`screencapture -x -C "${tempPng}"`, { stdio: "pipe" });

      // Get current dimensions
      const dimensionsOutput = execSync(`sips -g pixelWidth "${tempPng}"`, { encoding: "utf-8" });
      const widthMatch = dimensionsOutput.match(/pixelWidth:\s*(\d+)/);
      const currentWidth = widthMatch ? parseInt(widthMatch[1], 10) : 1920;
      
      // Calculate new width based on scale
      const newWidth = Math.round(currentWidth * scale);

      // Convert to JPEG with compression and resize
      execSync(
        `sips -s format jpeg -s formatOptions ${quality} --resampleWidth ${newWidth} "${tempPng}" --out "${filepath}"`,
        { stdio: "pipe" }
      );

      // Remove temp PNG
      try {
        unlinkSync(tempPng);
      } catch {
        // Ignore cleanup errors
      }
    } else {
      // For PNG, just capture and optionally scale
      execSync(`screencapture -x -C "${filepath}"`, { stdio: "pipe" });
      
      if (scale < 1.0) {
        const dimensionsOutput = execSync(`sips -g pixelWidth "${filepath}"`, { encoding: "utf-8" });
        const widthMatch = dimensionsOutput.match(/pixelWidth:\s*(\d+)/);
        const currentWidth = widthMatch ? parseInt(widthMatch[1], 10) : 1920;
        const newWidth = Math.round(currentWidth * scale);
        
        execSync(`sips --resampleWidth ${newWidth} "${filepath}"`, { stdio: "pipe" });
      }
    }

    return filepath;
  } catch (error) {
    throw new Error(
      `Failed to capture screen: ${error instanceof Error ? error.message : error}`
    );
  }
}

/**
 * Extracts timestamp from snapshot filename
 */
export function getTimestampFromFilename(filename: string): number | null {
  const match = filename.match(/snapshot_(\d+)\.(png|jpg)$/);
  if (match) {
    return parseInt(match[1], 10);
  }
  return null;
}
