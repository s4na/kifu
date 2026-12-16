import { completionPace, type Completion, type Period } from "./completion";
import { chartSVG } from "./chart";

self.onmessage = ({
  data,
}: MessageEvent<{ items: Completion[]; date: string; period: Period }>) => {
  const pace = completionPace(data.items, data.date, data.period);
  const image = new Blob([chartSVG(pace)], { type: "image/svg+xml" });
  self.postMessage({ pace, image });
};
