# screensnapd

A CLI tool for periodic screen snapshots with automatic rotation. Captures screenshots in the background and keeps only the last 5 minutes of snapshots.

## Features

- **Background daemon** - Periodically captures screenshots at configurable intervals
- **Query by time range** - Retrieve snapshots for a specific duration (e.g., "2m ago")
- **Auto-rotation** - Automatically removes snapshots older than 5 minutes
- **Compressed output** - JPEG format with configurable quality and scale for smaller file sizes

## Installation

```bash
cd ~/suresh/screensnapd
npm install
npm run build
npm link
```

## Usage

### Start/Stop Daemon

```bash
# Start with default settings (10s interval, 50% scale, 60% quality)
screensnapd start

# Start with custom settings
screensnapd start --interval 5 --quality 70 --scale 0.6

# Stop the daemon
screensnapd stop

# Check status
screensnapd status
```

### Take Snapshots

```bash
# Take a single snapshot
screensnapd snap

# With custom quality/scale
screensnapd snap --quality 80 --scale 0.7
```

### Query Snapshots

```bash
# Get snapshots from last 2 minutes
screensnapd query --start "2m ago"

# Get snapshots in time range
screensnapd query --start "5m ago" --end "2m ago"

# Output as JSON
screensnapd query --start "1m ago" --json
```

### Manage Snapshots

```bash
# List all snapshots
screensnapd list

# Manually rotate (remove snapshots older than 5 min)
screensnapd rotate

# Delete all snapshots
screensnapd clear --yes
```

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `-i, --interval <seconds>` | Capture interval | 10 |
| `-q, --quality <percent>` | JPEG quality (1-100) | 60 |
| `-s, --scale <factor>` | Scale factor (0.1-1.0) | 0.5 |
| `-d, --storage-dir <path>` | Custom storage directory | ~/.screensnapd/snapshots |

## Storage

- Snapshots: `~/.screensnapd/snapshots/`
- PID file: `~/.screensnapd/daemon.pid`

## Requirements

- macOS (uses `screencapture` and `sips` commands)
- Node.js 18+

## License

ISC
