// The local Codex bridge handles one request at a time. While it is busy,
// keep recording and batch the next phrases into one request.
export function dictation(
  send: (audio: Int16Array<ArrayBuffer>) => Promise<string>,
  append: (text: string) => void,
  failed: (error: unknown) => void,
) {
  const pending: Int16Array[] = [];
  let samples = 0;
  let silence = 0;
  let speech = false;
  let stopped = false;
  let active: Promise<void> | undefined;

  function drain() {
    if (active || !speech) return;
    const audio = new Int16Array(samples);
    let index = 0;
    for (const frame of pending) {
      audio.set(frame, index);
      index += frame.length;
    }
    pending.length = samples = silence = 0;
    speech = false;
    active = send(audio)
      .then(append)
      .catch((error) => {
        stopped = true;
        speech = false;
        failed(error);
      })
      .finally(() => {
        active = undefined;
        if (!stopped && ready()) drain();
      });
  }
  function ready() {
    return samples >= 24000 * 3 || silence >= 24000 * 0.4;
  }
  return {
    push(frame: Int16Array) {
      if (stopped) return;
      if (frame.some((x) => Math.abs(x) > 500)) {
        speech = true;
        silence = 0;
      } else {
        silence += frame.length;
      }
      pending.push(frame);
      samples += frame.length;
      if (!speech && samples > 4800) samples -= pending.shift()!.length;
      if (speech && ready()) drain();
    },
    async finish() {
      stopped = true;
      await active;
      drain();
      await active;
    },
  };
}
