// 音声の取り込み（P5-01）：マイクの音を16kHz・モノラルにし、512サンプル（32ms）ずつ渡す。
// 音声はメモリ上でだけ扱い、保存しない。
class YorisoiCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    // sampleRate は AudioWorkletGlobalScope の値
    this.ratio = sampleRate / 16000;
    this.pos = 0;
    this.acc = 0;
    this.accN = 0;
    this.buf = new Float32Array(512);
    this.n = 0;
    this.out = null;
    this.stopped = false;
    this.port.onmessage = (e) => {
      if (e.data && e.data.port) this.out = e.data.port;
      if (e.data === 'stop') {
        this.stopped = true;
        if (this.out) this.out.close();
      }
    };
  }

  push(s) {
    this.buf[this.n++] = s;
    if (this.n === 512) {
      const frame = this.buf;
      (this.out || this.port).postMessage(frame, [frame.buffer]);
      this.buf = new Float32Array(512);
      this.n = 0;
    }
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      if (this.ratio === 1) {
        for (let i = 0; i < ch.length; i++) this.push(ch[i]);
      } else {
        // 平均による間引き（簡易なローパスを兼ねる）
        for (let i = 0; i < ch.length; i++) {
          this.acc += ch[i];
          this.accN++;
          this.pos += 1;
          if (this.pos >= this.ratio) {
            this.pos -= this.ratio;
            this.push(this.acc / this.accN);
            this.acc = 0;
            this.accN = 0;
          }
        }
      }
    }
    return !this.stopped;
  }
}

registerProcessor('yorisoi-capture', YorisoiCapture);
