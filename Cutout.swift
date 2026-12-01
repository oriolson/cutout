import AppKit
import CoreImage
import ImageIO
import UniformTypeIdentifiers
import Vision

enum CutoutError: LocalizedError {
    case invalidImage
    case imageTooLarge
    case noSubject
    case outputFailed

    var errorDescription: String? {
        switch self {
        case .invalidImage: return "This image could not be opened. Try a PNG, JPEG, or WebP."
        case .imageTooLarge: return "This image is too large to process. Try a smaller image."
        case .noSubject: return "No clear foreground subject was found. Try another image."
        case .outputFailed: return "The transparent PNG could not be created."
        }
    }
}

func removeBackground(input: URL, output: URL) throws {
    guard let source = CGImageSourceCreateWithURL(input as CFURL, nil),
          let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let width = properties[kCGImagePropertyPixelWidth] as? Int,
          let height = properties[kCGImagePropertyPixelHeight] as? Int else {
        throw CutoutError.invalidImage
    }
    guard width > 0, height > 0, width <= 12_000, height <= 12_000,
          width * height <= 40_000_000 else {
        throw CutoutError.imageTooLarge
    }
    guard let decoded = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw CutoutError.invalidImage
    }

    let orientation = (properties[kCGImagePropertyOrientation] as? UInt32) ?? 1
    let context = CIContext(options: [.cacheIntermediates: false])
    let oriented = CIImage(cgImage: decoded).oriented(forExifOrientation: Int32(orientation))
    guard let image = context.createCGImage(oriented, from: oriented.extent) else {
        throw CutoutError.invalidImage
    }

    let request = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(cgImage: image)
    try handler.perform([request])
    guard let observation = request.results?.first, !observation.allInstances.isEmpty else {
        throw CutoutError.noSubject
    }
    let maskBuffer = try observation.generateScaledMaskForImage(
        forInstances: observation.allInstances, from: handler
    )
    let foreground = CIImage(cgImage: image)
    let mask = CIImage(cvPixelBuffer: maskBuffer)
    let transparent = CIImage(color: .clear).cropped(to: foreground.extent)
    let result = foreground.applyingFilter("CIBlendWithMask", parameters: [
        kCIInputBackgroundImageKey: transparent,
        kCIInputMaskImageKey: mask
    ]).cropped(to: foreground.extent)

    guard let resultImage = context.createCGImage(result, from: result.extent),
          let destination = CGImageDestinationCreateWithURL(output as CFURL, UTType.png.identifier as CFString, 1, nil) else {
        throw CutoutError.outputFailed
    }
    CGImageDestinationAddImage(destination, resultImage, nil)
    guard CGImageDestinationFinalize(destination) else {
        throw CutoutError.outputFailed
    }
}

do {
    guard #available(macOS 14.0, *) else {
        throw NSError(domain: "Cutout", code: 1, userInfo: [NSLocalizedDescriptionKey: "Cutout requires macOS 14 or later."])
    }
    guard CommandLine.arguments.count == 3 else {
        throw NSError(domain: "Cutout", code: 1, userInfo: [NSLocalizedDescriptionKey: "Expected input and output paths."])
    }
    try removeBackground(
        input: URL(fileURLWithPath: CommandLine.arguments[1]),
        output: URL(fileURLWithPath: CommandLine.arguments[2])
    )
} catch {
    fputs("\(error.localizedDescription)\n", stderr)
    exit(1)
}
