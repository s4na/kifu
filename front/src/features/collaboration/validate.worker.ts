import { validateUpdate } from "./document";

// Preflight untrusted Yjs frames off the UI thread before applying them.
self.onmessage = ({ data }) => {
  try {
    const bytes = new Uint8Array(data);
    validateUpdate(bytes);
    self.postMessage(bytes, { transfer: [bytes.buffer] });
  } catch {
    self.postMessage(null);
  }
};
