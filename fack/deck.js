let audioCtx, scratchNode, lowFilter, midFilter, highFilter, recordDest;
let mediaRecorder, recordedChunks = [], tabStream = null;
let scratchRecorder, scratchChunks = [], isRecordingScratch = false;
let isRecording = false, isPlaying = false;
let baseSpeed = 1.0, sampleRate = 48000;
let rotation = 0, isDragging = false, lastAngle = 0;

// Dane timeline i waveformu
let waveformPeaks = [];
let totalDuration = 0;
let currentPlayhead = 0;
let totalSamples = 0;
let armedPadIndex = null;

const pads = [
  { key: 'q', startSec: 0.0, active: false, color: '#ef4444' },
  { key: 'w', startSec: 1.0, active: false, color: '#3b82f6' },
  { key: 'e', startSec: 2.0, active: false, color: '#22c55e' },
  { key: 'r', startSec: 3.0, active: false, color: '#eab308' }
];

const vinylCanvas = document.getElementById('vinyl');
const vCtx = vinylCanvas.getContext('2d');
const waveCanvas = document.getElementById('waveform');
const wCtx = waveCanvas.getContext('2d');
const statusEl = document.getElementById('status');
const timeDisplay = document.getElementById('timeDisplay');

async function initAudio() {
  if (audioCtx) return;
  audioCtx = new AudioContext();
  sampleRate = audioCtx.sampleRate;
  await audioCtx.audioWorklet.addModule('scratch-processor.js');

  scratchNode = new AudioWorkletNode(audioCtx, 'scratch-processor', { outputChannelCount: [2] });

  scratchNode.port.onmessage = (e) => {
    if (e.data.type === 'POSITION') {
      currentPlayhead = e.data.playhead;
      totalSamples = e.data.length;
    }
  };

  lowFilter = audioCtx.createBiquadFilter();
  lowFilter.type = 'lowshelf';
  lowFilter.frequency.value = 320;

  midFilter = audioCtx.createBiquadFilter();
  midFilter.type = 'peaking';
  midFilter.frequency.value = 1000;
  midFilter.Q.value = 1.0;

  highFilter = audioCtx.createBiquadFilter();
  highFilter.type = 'highshelf';
  highFilter.frequency.value = 3200;

  recordDest = audioCtx.createMediaStreamDestination();

  scratchNode.connect(lowFilter);
  lowFilter.connect(midFilter);
  midFilter.connect(highFilter);

  highFilter.connect(audioCtx.destination);
  highFilter.connect(recordDest);
}

function buildWaveformPeaks(channelData, bins) {
  const peaks = new Float32Array(bins);
  const blockSize = Math.floor(channelData.length / bins);
  if (blockSize < 1) return peaks;
  for (let i = 0; i < bins; i++) {
    let max = 0;
    const start = i * blockSize;
    for (let j = 0; j < blockSize; j += 4) {
      const val = Math.abs(channelData[start + j]);
      if (val > max) max = val;
    }
    peaks[i] = max;
  }
  return peaks;
}

async function pauseActiveTabMedia() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          document.querySelectorAll('video, audio').forEach(el => el.pause());
        }
      });
    }
  } catch (err) {
    console.warn("Failed to pause tab media:", err);
  }
}

async function loadArrayBuffer(arrayBuffer) {
  await initAudio();
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
  const left = audioBuffer.getChannelData(0);
  const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;

  totalSamples = left.length;
  totalDuration = audioBuffer.duration;
  currentPlayhead = 0;
  waveformPeaks = buildWaveformPeaks(left, waveCanvas.width);

  scratchNode.port.postMessage({ type: 'LOAD_BUFFER', left, right });
  statusEl.textContent = `READY: ${totalDuration.toFixed(2)}s loaded. Click timeline to place cues or grab vinyl.`;
}

document.getElementById('btnRecord').addEventListener('click', async (e) => {
  await initAudio();
  if (audioCtx.state === 'suspended') await audioCtx.resume();

  if (!isRecording) {
    chrome.tabCapture.capture({ audio: true, video: false }, (stream) => {
      if (chrome.runtime.lastError || !stream) {
        statusEl.textContent = "Error: " + (chrome.runtime.lastError?.message || "No audio stream on tab");
        return;
      }
      tabStream = stream;
      const src = audioCtx.createMediaStreamSource(stream);
      src.connect(audioCtx.destination);

      recordedChunks = [];
      mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunks.push(ev.data);
      };
      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        src.disconnect();
        await pauseActiveTabMedia();

        if (recordedChunks.length === 0) {
          statusEl.textContent = "Error: Nothing recorded.";
          return;
        }
        statusEl.textContent = "Decoding...";
        const blob = new Blob(recordedChunks, { type: 'audio/webm' });
        await loadArrayBuffer(await blob.arrayBuffer());
      };

      mediaRecorder.start(100);
      isRecording = true;
      e.target.textContent = "STOP & PAUSE TAB";
      e.target.classList.add('rec');
      statusEl.textContent = "RECORDING TAB... Click STOP to pause video and load audio.";
    });
  } else {
    mediaRecorder.stop();
    isRecording = false;
    e.target.textContent = "REC TAB";
    e.target.classList.remove('rec');
  }
});

document.getElementById('btnRecScratch').addEventListener('click', async (e) => {
  await initAudio();
  if (audioCtx.state === 'suspended') await audioCtx.resume();

  if (!isRecordingScratch) {
    scratchChunks = [];
    scratchRecorder = new MediaRecorder(recordDest.stream, { mimeType: 'audio/webm' });
    scratchRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) scratchChunks.push(ev.data);
    };
    scratchRecorder.onstop = () => {
      const blob = new Blob(scratchChunks, { type: 'audio/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scratch-session-${Date.now()}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      statusEl.textContent = "Scratch session exported to Downloads.";
    };

    scratchRecorder.start(100);
    isRecordingScratch = true;
    e.target.textContent = "SAVE SCRATCH";
    e.target.classList.add('rec-out');
    statusEl.textContent = "Recording performance... Scratch and click SAVE SCRATCH.";
  } else {
    scratchRecorder.stop();
    isRecordingScratch = false;
    e.target.textContent = "REC SCRATCH";
    e.target.classList.remove('rec-out');
  }
});

document.getElementById('fileInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  statusEl.textContent = "Loading file...";
  await loadArrayBuffer(await file.arrayBuffer());
});

const btnPlay = document.getElementById('btnPlay');
btnPlay.addEventListener('click', async () => {
  await initAudio();
  if (audioCtx.state === 'suspended') await audioCtx.resume();
  isPlaying = !isPlaying;
  scratchNode.port.postMessage({ type: 'SET_PLAYING', value: isPlaying });
  scratchNode.port.postMessage({ type: 'SET_RATE', value: isPlaying ? baseSpeed : 0 });
  btnPlay.classList.toggle('playing', isPlaying);
});

const pitchSlider = document.getElementById('pitchSlider');
const speedVal = document.getElementById('speedVal');
pitchSlider.addEventListener('input', (e) => {
  baseSpeed = parseFloat(e.target.value);
  speedVal.textContent = baseSpeed.toFixed(2) + 'x';
  if (isPlaying && !isDragging) {
    scratchNode.port.postMessage({ type: 'SET_RATE', value: baseSpeed });
  }
});
document.getElementById('btnResetSpeed').addEventListener('click', () => {
  pitchSlider.value = 1.0;
  pitchSlider.dispatchEvent(new Event('input'));
});

document.getElementById('eqLow').addEventListener('input', (e) => { if (lowFilter) lowFilter.gain.value = e.target.value; });
document.getElementById('eqMid').addEventListener('input', (e) => { if (midFilter) midFilter.gain.value = e.target.value; });
document.getElementById('eqHigh').addEventListener('input', (e) => { if (highFilter) highFilter.gain.value = e.target.value; });

// Klikanie na timeline: ustawianie sampla lub przewijanie
waveCanvas.addEventListener('mousedown', (e) => {
  if (!totalDuration || !scratchNode) return;
  const rect = waveCanvas.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const clickedSec = ratio * totalDuration;

  if (armedPadIndex !== null) {
    pads[armedPadIndex].startSec = parseFloat(clickedSec.toFixed(2));
    document.querySelector(`.sec-input[data-idx="${armedPadIndex}"]`).value = pads[armedPadIndex].startSec;
    document.querySelector(`.set-btn[data-idx="${armedPadIndex}"]`).classList.remove('arming');
    statusEl.textContent = `Cue [${pads[armedPadIndex].key.toUpperCase()}] set at ${pads[armedPadIndex].startSec}s.`;
    armedPadIndex = null;
  } else {
    const targetSample = Math.floor(ratio * totalSamples);
    currentPlayhead = targetSample;
    scratchNode.port.postMessage({ type: 'SEEK', sampleIndex: targetSample });
  }
});

function getAngle(x, y) {
  const rect = vinylCanvas.getBoundingClientRect();
  return Math.atan2(y - (rect.top + rect.height / 2), x - (rect.left + rect.width / 2));
}

vinylCanvas.addEventListener('mousedown', (e) => {
  if (!scratchNode) return;
  isDragging = true;
  lastAngle = getAngle(e.clientX, e.clientY);
  scratchNode.port.postMessage({ type: 'SET_PLAYING', value: true });
  scratchNode.port.postMessage({ type: 'SET_RATE', value: 0 });
});

window.addEventListener('mousemove', (e) => {
  if (!isDragging) return;
  const currentAngle = getAngle(e.clientX, e.clientY);
  let delta = currentAngle - lastAngle;
  if (delta > Math.PI) delta -= 2 * Math.PI;
  if (delta < -Math.PI) delta += 2 * Math.PI;
  rotation += delta;
  lastAngle = currentAngle;
  const scratchRate = (delta * 60) / 3.49;
  scratchNode.port.postMessage({ type: 'SET_RATE', value: scratchRate });
});

window.addEventListener('mouseup', () => {
  if (!isDragging) return;
  isDragging = false;
  if (isPlaying) {
    scratchNode.port.postMessage({ type: 'SET_RATE', value: baseSpeed });
  } else {
    scratchNode.port.postMessage({ type: 'SET_PLAYING', value: false });
  }
});

const padsContainer = document.getElementById('padsContainer');
pads.forEach((pad, index) => {
  const div = document.createElement('div');
  div.className = 'pad';
  div.id = `pad-${index}`;
  div.style.borderColor = pad.color;
  div.innerHTML = `
    <div class="pad-top">
      <span>Key: <input type="text" maxlength="1" value="${pad.key}" data-idx="${index}" class="key-input"></span>
      <div>
        <button class="mini-btn set-btn" data-idx="${index}" title="Arm to click on timeline">SET</button>
        <button class="mini-btn now-btn" data-idx="${index}" title="Set at current playhead">NOW</button>
      </div>
    </div>
    <div>Start (s): <input type="number" step="0.05" min="0" value="${pad.startSec}" data-idx="${index}" class="sec-input"></div>
  `;
  padsContainer.appendChild(div);
});

document.querySelectorAll('.key-input').forEach(inp => {
  inp.addEventListener('change', (e) => { pads[e.target.dataset.idx].key = e.target.value.toLowerCase(); });
});
document.querySelectorAll('.sec-input').forEach(inp => {
  inp.addEventListener('change', (e) => { pads[e.target.dataset.idx].startSec = parseFloat(e.target.value) || 0; });
});

// Uzbrajanie pada do kliknięcia na timelinie
document.querySelectorAll('.set-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    const idx = parseInt(e.target.dataset.idx);
    document.querySelectorAll('.set-btn').forEach(b => b.classList.remove('arming'));
    if (armedPadIndex === idx) {
      armedPadIndex = null;
      statusEl.textContent = "Cue placement cancelled.";
    } else {
      armedPadIndex = idx;
      e.target.classList.add('arming');
      statusEl.textContent = `Click anywhere on the waveform timeline to place Cue [${pads[idx].key.toUpperCase()}].`;
    }
  });
});

// Stawianie markera w aktualnej pozycji głowicy (NOW)
document.querySelectorAll('.now-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    const idx = parseInt(e.target.dataset.idx);
    const currentSec = totalSamples > 0 ? (currentPlayhead / totalSamples) * totalDuration : 0;
    pads[idx].startSec = parseFloat(currentSec.toFixed(2));
    document.querySelector(`.sec-input[data-idx="${idx}"]`).value = pads[idx].startSec;
    statusEl.textContent = `Cue [${pads[idx].key.toUpperCase()}] marked at ${pads[idx].startSec}s.`;
  });
});

window.addEventListener('keydown', async (e) => {
  if (e.target.tagName === 'INPUT' || e.repeat) return;
  const padIndex = pads.findIndex(p => p.key === e.key.toLowerCase());
  if (padIndex !== -1 && scratchNode) {
    await initAudio();
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    const pad = pads[padIndex];
    pad.active = true;
    document.getElementById(`pad-${padIndex}`).classList.add('active');
    const targetSample = Math.floor(pad.startSec * sampleRate);
    currentPlayhead = targetSample;
    scratchNode.port.postMessage({ type: 'SEEK', sampleIndex: targetSample });
    scratchNode.port.postMessage({ type: 'SET_PLAYING', value: true });
    scratchNode.port.postMessage({ type: 'SET_RATE', value: baseSpeed });
  }
});

window.addEventListener('keyup', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const padIndex = pads.findIndex(p => p.key === e.key.toLowerCase());
  if (padIndex !== -1 && scratchNode) {
    const pad = pads[padIndex];
    pad.active = false;
    document.getElementById(`pad-${padIndex}`).classList.remove('active');
    const anyActive = pads.some(p => p.active);
    if (!anyActive && !isPlaying) {
      scratchNode.port.postMessage({ type: 'SET_PLAYING', value: false });
    }
  }
});

function drawTimeline() {
  const w = waveCanvas.width;
  const h = waveCanvas.height;
  wCtx.clearRect(0, 0, w, h);

  // Linia środkowa
  wCtx.strokeStyle = '#27272a';
  wCtx.beginPath();
  wCtx.moveTo(0, h / 2);
  wCtx.lineTo(w, h / 2);
  wCtx.stroke();

  // Rysowanie kształtu fali
  if (waveformPeaks.length > 0) {
    wCtx.fillStyle = '#52525b';
    for (let x = 0; x < waveformPeaks.length; x++) {
      const amp = waveformPeaks[x] * (h * 0.85);
      wCtx.fillRect(x, (h - amp) / 2, 1, Math.max(1, amp));
    }
  }

  // Rysowanie markerów sampli (Q, W, E, R)
  if (totalDuration > 0) {
    pads.forEach((pad) => {
      const x = (pad.startSec / totalDuration) * w;
      if (x >= 0 && x <= w) {
        wCtx.strokeStyle = pad.color;
        wCtx.lineWidth = 2;
        wCtx.beginPath();
        wCtx.moveTo(x, 0);
        wCtx.lineTo(x, h);
        wCtx.stroke();

        // Etykieta z klawiszem u góry
        wCtx.fillStyle = pad.color;
        wCtx.fillRect(x, 0, 14, 14);
        wCtx.fillStyle = '#000';
        wCtx.font = 'bold 10px sans-serif';
        wCtx.fillText(pad.key.toUpperCase(), x + 3, 11);
      }
    });

    // Rysowanie głowicy odtwarzania (Playhead)
    const headX = (currentPlayhead / totalSamples) * w;
    wCtx.strokeStyle = '#ffffff';
    wCtx.lineWidth = 2;
    wCtx.beginPath();
    wCtx.moveTo(headX, 0);
    wCtx.lineTo(headX, h);
    wCtx.stroke();

    const curSec = (currentPlayhead / totalSamples) * totalDuration;
    timeDisplay.textContent = `${curSec.toFixed(2)}s / ${totalDuration.toFixed(2)}s`;
  }
}

function drawVinyl() {
  if (isPlaying && !isDragging) {
    rotation += 0.058 * baseSpeed;
  }
  vCtx.clearRect(0, 0, vinylCanvas.width, vinylCanvas.height);
  vCtx.save();
  vCtx.translate(vinylCanvas.width / 2, vinylCanvas.height / 2);
  vCtx.rotate(rotation);

  vCtx.beginPath();
  vCtx.arc(0, 0, 110, 0, Math.PI * 2);
  vCtx.fillStyle = '#111';
  vCtx.fill();

  vCtx.strokeStyle = '#222';
  vCtx.lineWidth = 1;
  for (let r = 42; r < 105; r += 4) {
    vCtx.beginPath();
    vCtx.arc(0, 0, r, 0, Math.PI * 2);
    vCtx.stroke();
  }

  vCtx.beginPath();
  vCtx.arc(0, 0, 36, 0, Math.PI * 2);
  vCtx.fillStyle = '#dc2626';
  vCtx.fill();

  vCtx.fillStyle = '#fff';
  vCtx.fillRect(0, -105, 3, 65);

  vCtx.beginPath();
  vCtx.arc(0, 0, 6, 0, Math.PI * 2);
  vCtx.fillStyle = '#09090b';
  vCtx.fill();

  vCtx.restore();
}

function renderLoop() {
  drawVinyl();
  drawTimeline();
  requestAnimationFrame(renderLoop);
}

renderLoop();
