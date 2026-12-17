// AudioWorklet runs at the context's sample rate. Send 50 ms frames in order,
// including the last partial frame before acknowledging stop.
class Capture extends AudioWorkletProcessor {
  frame = new Int16Array(sampleRate / 20);
  used = 0;
  stopped = false;
  constructor() {
    super();
    this.port.onmessage = () => {
      this.stopped = true;
      if (this.used) this.flush();
      this.port.postMessage(null);
    };
  }
  flush() {
    this.port.postMessage(this.frame.slice(0, this.used));
    this.used = 0;
  }
  process(inputs) {
    if (this.stopped) return false;
    const samples = inputs[0][0];
    if (samples) {
      for (const sample of samples) {
        this.frame[this.used++] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
        if (this.used === this.frame.length) this.flush();
      }
    }
    return true;
  }
}
registerProcessor("kifu-capture", Capture);
