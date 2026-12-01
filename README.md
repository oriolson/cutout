# Cutout

Remove an image's background and copy or download the result as a transparent PNG. Choose, drop, or paste a PNG, JPEG, or WebP up to 25 MB.

## Browser version

Open [Cutout](https://oriolson.github.io/cutout/). Images are processed in your browser and are not uploaded. The first use downloads approximately 75 MB of model and runtime files from Hugging Face and jsDelivr; these services receive normal network requests, not your image. A connection is needed to load the site and download those files. Cached files may be reused, but offline use is not guaranteed.

The browser version uses [ormbg](https://huggingface.co/Orangebot/ormbg-ONNX), an Apache-2.0 model, with [Transformers.js](https://github.com/huggingface/transformers.js) and ONNX Runtime. Results differ from Apple's Vision and may be less accurate, especially for animals, products, hair, translucent objects, and complex backgrounds. Processing may take longer on older devices.

## Mac version

The original Apple Vision processor remains available locally on macOS 14 or later. It requires Python 3 and the Xcode command line tools (or Xcode).

```sh
./start.sh
```

Open the address printed in the terminal. The first run compiles the processor; subsequent starts reuse it. Keep the terminal open while using the app and press `Control-C` to stop it. Your images stay on your Mac.

## Preview and copy

Scroll over the preview to zoom toward the pointer, drag to move, or double-click to zoom in and reset. The zoom buttons and percentage also control the preview.

With the preview or its controls focused, use `+` / `-` to zoom and `0` to reset. Focus the preview and use the arrow keys to move; hold Shift to move farther. Switching between the original and the cutout keeps the same zoom.

Copy cutout requires a browser that supports writing PNG images to the clipboard and may require clipboard permission. Paste the result into an app that accepts images. If copying is unavailable, download the PNG instead.

## Feedback

[Share a bug or idea](https://github.com/oriolson/cutout/issues/new?template=feedback.yml). GitHub sign-in is required and feedback is public. Images are not attached automatically.
