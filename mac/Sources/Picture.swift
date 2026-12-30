import AppKit
import ImageIO
import JavaScriptCore

/// Turns a photo into ball colors with the simulator's own pipeline.js. The JavaScript engine lives only while a picture is made.
enum Picture {
    /// The simulator's default settings.
    private static let convert = """
    (function (px, w, h) {
      var idx = Pipe.run(px, w, h, { mode: 'kmeans', k: 6, dither: 'fs', strength: 0.85, saturation: 40, contrast: 10, seed: 7 }).idx, s = '';
      for (var i = 0; i < idx.length; i++) s += idx[i];
      return s;
    })
    """

    /// `photo` nil gives the built-in sunset. Returns nil if the photo can't be read.
    static func balls(photo: URL?, grid: Grid) -> [UInt8]? {
        autoreleasepool {
            guard let pixels = draw(photo: photo, grid: grid),
                  let script = Bundle.main.url(forResource: "pipeline", withExtension: "js"),
                  let source = try? String(contentsOf: script, encoding: .utf8),
                  let js = JSContext() else { return nil }
            js.evaluateScript(source)
            let numbers = pixels.map { NSNumber(value: $0) }
            guard let text = js.evaluateScript(convert)?.call(withArguments: [numbers, grid.cols, grid.rows])?.toString() else { return nil }
            let balls = text.utf8.map { $0 &- 48 }
            return balls.count == grid.cols * grid.rows && balls.allSatisfy { $0 < 8 } ? balls : nil
        }
    }

    /// The photo at one pixel per ball, cropped to fill the grid. RGBA, rows from the top.
    private static func draw(photo: URL?, grid: Grid) -> [UInt8]? {
        let w = grid.cols, h = grid.rows
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space,
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        context.interpolationQuality = .high
        context.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
        context.fill(CGRect(x: 0, y: 0, width: w, height: h))
        if let photo {
            let options: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true, // turns phone photos the right way up
                kCGImageSourceThumbnailMaxPixelSize: max(w, h) * 4,
            ]
            guard let source = CGImageSourceCreateWithURL(photo as CFURL, nil),
                  let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
            let scale = max(Double(w) / Double(image.width), Double(h) / Double(image.height))
            let iw = Double(image.width) * scale, ih = Double(image.height) * scale
            context.draw(image, in: CGRect(x: (Double(w) - iw) / 2, y: (Double(h) - ih) / 2, width: iw, height: ih))
        } else {
            sunset(context, w: Double(w), h: Double(h), space: space)
        }
        guard let data = context.data else { return nil }
        return Array(UnsafeRawBufferPointer(start: data, count: w * h * 4))
    }

    private static func sunset(_ c: CGContext, w: Double, h: Double, space: CGColorSpace) {
        func color(_ r: Double, _ g: Double, _ b: Double) -> CGColor { CGColor(red: r, green: g, blue: b, alpha: 1) }
        let sky = [color(1, 0.83, 0.42), color(1, 0.6, 0.24), color(0.88, 0.27, 0.42), color(0.42, 0.17, 0.48), color(0.1, 0.08, 0.27)]
        if let gradient = CGGradient(colorsSpace: space, colors: sky as CFArray, locations: [0, 0.2, 0.45, 0.7, 1]) {
            c.drawLinearGradient(gradient, start: CGPoint(x: 0, y: h * 0.25), end: CGPoint(x: 0, y: h), options: [.drawsBeforeStartLocation])
        }
        let r = h * 0.17
        c.setFillColor(color(1, 0.95, 0.65))
        c.fillEllipse(in: CGRect(x: w * 0.62 - r, y: h * 0.45 - r, width: r * 2, height: r * 2))
        for (i, hill) in [color(0.35, 0.18, 0.43), color(0.12, 0.42, 0.36), color(0.07, 0.22, 0.18)].enumerated() {
            c.setFillColor(hill)
            c.move(to: .zero)
            for x in stride(from: 0, through: w, by: 1) {
                c.addLine(to: CGPoint(x: x, y: h * (0.4 - Double(i) * 0.12 + 0.06 * sin(x / w * 8 + Double(i) * 2))))
            }
            c.addLine(to: CGPoint(x: w, y: 0))
            c.fillPath()
        }
    }
}
