// dictation() serializes audio, so only one response can be outstanding.
export async function localDictation(signal: AbortSignal) {
  const worker = new Worker(new URL("./whisper.ts", import.meta.url), { type: "module" });
  signal.addEventListener("abort", () => worker.terminate(), { once: true });
  function receive() {
    return new Promise<string>((resolve, reject) => {
      const failed = () => reject(new Error("Whisper で文字起こしができませんでした。"));
      worker.onerror = failed;
      worker.onmessage = ({ data }) => (typeof data === "string" ? resolve(data) : failed());
    });
  }
  await receive();
  return (audio: Int16Array<ArrayBuffer>) => {
    const result = receive();
    worker.postMessage(audio, [audio.buffer]);
    return result;
  };
}
