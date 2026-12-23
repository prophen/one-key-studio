export function encodeWav(params: {
  samples: Float32Array;
  sampleRate: number;
}): Buffer {
  const { samples, sampleRate } = params;
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * bytesPerSample, 28);
  buffer.writeUInt16LE(bytesPerSample, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i += 1) {
    const clipped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    buffer.writeInt16LE(Math.round(clipped * 32767), 44 + i * 2);
  }

  return buffer;
}

export function synthesizeToneWav(options: {
  durationSec: number;
  frequencies: number[];
  sampleRate?: number;
  noise?: number;
}): Buffer {
  const sampleRate = options.sampleRate ?? 22050;
  const length = Math.floor(sampleRate * options.durationSec);
  const samples = new Float32Array(length);

  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const envelope = Math.min(1, t * 8) * Math.min(1, (options.durationSec - t) * 6);
    let value = 0;
    for (const freq of options.frequencies) {
      value += Math.sin(2 * Math.PI * freq * t);
    }
    value /= Math.max(1, options.frequencies.length);
    if (options.noise) {
      value += (Math.random() * 2 - 1) * options.noise;
    }
    samples[i] = value * 0.28 * envelope;
  }

  return encodeWav({ samples, sampleRate });
}

export function wavDataUrl(buffer: Buffer): string {
  return `data:audio/wav;base64,${buffer.toString("base64")}`;
}
