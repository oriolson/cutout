import { env, pipeline, RawImage } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.js";

const MODEL = "Orangebot/ormbg-ONNX";
const REVISION = "754a328e2ebfef96deae1c8ad4160d928985034f";
env.allowLocalModels = false;
let remover;

self.onmessage = async ({ data: file }) => {
  let url;
  try {
    if (!remover) {
      self.postMessage({ type: "progress", message: "Preparing the model. First use may take a few minutes." });
      remover = await pipeline("background-removal", MODEL, {
        revision: REVISION,
        device: "wasm",
        dtype: "uint8",
        progress_callback: (progress) => {
          if (progress.status === "progress" && progress.file?.endsWith("model_uint8.onnx") && progress.total) {
            self.postMessage({ type: "progress", message: `Downloading model: ${Math.round(progress.progress)}%` });
          }
        },
      });
    }
    self.postMessage({ type: "progress", message: "Removing the background on your device." });
    url = URL.createObjectURL(file);
    const original = (await RawImage.fromURL(url)).rgba();
    const result = await remover(original.clone());
    for (let i = 3; i < result.data.length; i += 4) {
      result.data[i] = Math.round(result.data[i] * original.data[i] / 255);
    }
    const blob = await result.toBlob("image/png");
    self.postMessage({ type: "result", blob });
  } catch (error) {
    self.postMessage({ type: "error", error: error instanceof Error ? error.message : String(error) });
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
};
