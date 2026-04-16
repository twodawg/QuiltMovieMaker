# Quilt Video Maker (Vanilla JS)

Static browser app for creating a quilt-based MP4 output video from one input video.

## Features

- Input: single video file
- Output: single MP4 quilt video
- Configurable rows and columns
- Configurable tile zoom slider based on original source size (aspect ratio preserved)
- Configurable output FPS
- Configurable sequence loops (repeats full source timeline)
- Optional invert-order behavior to mirror source script ordering
- Attempts to preserve source audio in output when available

## How To Run

1. Open `index.html` directly in a modern browser.
2. Select an input video.
3. Set rows, columns, tile zoom slider, and FPS.
4. Set loop count (how many times to repeat the source timeline).
5. Click **Generate Quilt Video**.
6. Download using **Download Video** when complete.

Default settings:

- Output FPS: `60`
- Sequence loops: `4`
- Tile zoom: `0.167`

The output FPS uses the value you set and is not auto-overwritten during generation.

## Notes

- No Node.js, no server, and no build tools are required.
- Very large rows/columns or zoom values may exceed browser memory/encoding limits.

## Browser Compatibility

- Best support: Chromium-based browsers (Chrome, Edge)
s
If audio cannot be preserved in a specific browser, the app reports this in the Audio status field.
