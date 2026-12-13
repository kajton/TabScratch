class ScratchProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferL = new Float32Array(0);
    this.bufferR = new Float32Array(0);
    this.playhead = 0;
    this.isPlaying = false;
    this.playbackRate = 1.0;
    this.targetRate = 1.0;

    this.port.onmessage = (e) => {
      const data = e.data;
      if (data.type === 'LOAD_BUFFER') {
        this.bufferL = data.left;
        this.bufferR = data.right;
        this.playhead = 0;
      } else if (data.type === 'SET_PLAYING') {
        this.isPlaying = data.value;
      } else if (data.type === 'SET_RATE') {
        this.targetRate = data.value;
      } else if (data.type === 'SEEK') {
        this.playhead = Math.max(0, Math.min(this.bufferL.length - 1, data.sampleIndex));
      }
    };
  }

  process(inputs, outputs) {
    const output = outputs[0];
    const outL = output[0];
    const outR = output[1] || output[0];
    const len = this.bufferL.length;

    if (len === 0 || !this.isPlaying) {
      outL.fill(0);
      outR.fill(0);
      return true;
    }

    for (let i = 0; i < outL.length; i++) {
      // Wygładzanie bezwładności talerza
      this.playbackRate += (this.targetRate - this.playbackRate) * 0.05;

      const idx0 = Math.floor(this.playhead);
      const idx1 = idx0 + 1;
      const frac = this.playhead - idx0;

      if (idx0 >= 0 && idx1 < len) {
        // Interpolacja liniowa dla czystego dźwięku przy niskich prędkościach
        outL[i] = this.bufferL[idx0] * (1 - frac) + this.bufferL[idx1] * frac;
        outR[i] = this.bufferR[idx0] * (1 - frac) + this.bufferR[idx1] * frac;
      } else {
        outL[i] = 0;
        outR[i] = 0;
      }

      this.playhead += this.playbackRate;

      // Zapętlanie na krańcach nagrania
      if (this.playhead >= len) this.playhead = 0;
      if (this.playhead < 0) this.playhead = len - 1;
    }

    // Raportuj pozycję do UI co jakiś czas
    if (Math.random() < 0.05) {
      this.port.postMessage({ type: 'POSITION', playhead: this.playhead, length: len });
    }

    return true;
  }
}

registerProcessor('scratch-processor', ScratchProcessor);