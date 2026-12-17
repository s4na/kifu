import { env, pipeline } from "@huggingface/transformers";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import mjs from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url";

env.allowLocalModels = false;
env.useWasmCache = false;
const runtime = env.backends.onnx!.wasm!;
runtime.numThreads = 1;
runtime.wasmPaths = {
  wasm: new URL(wasm, self.location.href).href,
  mjs: new URL(mjs, self.location.href).href,
};

async function prepare() {
  const transcribe = await pipeline("automatic-speech-recognition", "onnx-community/whisper-tiny", {
    revision: "ff4177021cc41f7db950912b73ea4fdf7d01d8e7",
    device: "wasm",
    dtype: "q8",
  });
  self.onmessage = async ({ data }: MessageEvent<Int16Array>) => {
    try {
      const result = await transcribe(
        Float32Array.from(data, (x) => x / 32768),
        {
          language: "ja",
          task: "transcribe",
          chunk_length_s: 30,
        },
      );
      self.postMessage((Array.isArray(result) ? result[0] : result).text.trim());
    } catch {
      self.postMessage(null);
    }
  };
  self.postMessage("ready");
}
void prepare().catch(() => self.postMessage(null));
