wassup bejing
# TabScratch

A lightweight Chrome Extension (Manifest V3) that turns any browser tab into a live vinyl turntable and gate sampler. Capture audio directly from a tab (or load a local audio file), scratch with your mouse on an interactive platter, place cue markers on a live waveform timeline, tweak a 3-band EQ, and export your scratch sessions.

## Features

- **Tab Audio Capture:** Records audio directly from the active browser tab into RAM and automatically pauses the source `<video>` / `<audio>` element once recording stops.
- **Custom AudioWorklet Scratch Engine:** Low-latency DSP playback with linear interpolation supporting forward/reverse platter movement, touch hold, and pitch/tempo control (`0.2x` – `2.0x`).
- **Interactive Waveform Timeline:** Displays audio peaks, a real-time playhead, click-to-seek navigation, and visual cue markers.
- **4-Pad Gate Sampler:** Assign custom keyboard triggers (`Q`, `W`, `E`, `R` by default) and place cue points visually on the waveform (`SET`) or on the fly (`NOW`). Playback runs in gate mode (plays only while the key is held down).
- **3-Band Equalizer:** Real-time LowShelf (`320 Hz`), Peaking Mid (`1 kHz`), and HighShelf (`3.2 kHz`) filters built with the Web Audio API.
- **Session Recording & Export:** Records the processed master output (scratches, EQ, and sampler hits) and downloads it as a `.webm` audio file.
- **100% Local Processing:** All audio decoding, DSP, and recording happen locally in memory. No data is sent to external servers.

## Installation (Developer Mode)

1. Clone or download this repository to a local folder.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the project folder.
5. Pin **TabScratch** to your Chrome toolbar for quick access.

## Usage

1. Start playing audio on any tab (e.g., YouTube, SoundCloud) and click the **TabScratch** extension icon.
2. Click **REC TAB** to capture audio, then click **STOP & PAUSE TAB** to load it onto the virtual vinyl and pause the background video. *(Alternatively, click **LOAD FILE** to import a local `.mp3`/`.wav` file).*
3. **Scratch:** Click and drag the vinyl platter with your mouse to scratch forward and backward.
4. **Set Cue Points:** Click **SET** on any sampler pad and click a spot on the waveform timeline (or click **NOW** while playing), then hold the assigned keyboard key to trigger the sample.
5. **Record Your Mix:** Click **REC SCRATCH** to capture your performance and **SAVE SCRATCH** to export the `.webm` file to your Downloads folder.

## Tech Stack

- **Chrome Extensions API (Manifest V3):** `tabCapture`, `activeTab`, `scripting`
- **Web Audio API:** `AudioWorkletProcessor`, `BiquadFilterNode`, `MediaStreamAudioDestinationNode`
- **Frontend:** Vanilla JavaScript, HTML5 Canvas (60 FPS platter & waveform rendering), CSS3

## License

MIT
'@ | Set-Content -Encoding UTF8 README.md
