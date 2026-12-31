import AppKit
import QuartzCore

/// One screen's background: a window behind the desktop icons. It wakes up for each row of the shuttle and each block, and
/// sleeps in between. A block's trip is a Core Animation, so macOS moves it and this app sleeps meanwhile.
@MainActor final class DesktopWindow {
    let screenFrame: CGRect
    /// Called when the window is covered or comes back into view.
    var visibilityChanged: () -> Void = {}

    private static let border: CGFloat = 8, gap: CGFloat = 18, trayBall: CGFloat = 12, trayEdge: CGFloat = 7
    private static let tray = trayBall * CGFloat(Grid.block) + trayEdge * 2 // side of the enlarged shuttle

    private let window: NSWindow
    private let bezel = CALayer(), picture = CALayer(), lines = CALayer(), shuttle = CALayer(), mover = CALayer(), shade = CALayer()
    private let area: CGRect // what the menu bar and the Dock leave free, counted from the window's bottom left
    private var board: Board?
    private var schedule: Schedule?
    private var timer: Timer?
    private var observer: NSObjectProtocol?
    private var trip = 0 // counts trips, so that one that was cut short changes nothing when it ends
    private var flying: Int? // the block count that the current trip will bring
    private var showsFinished = false

    var isVisible: Bool { window.occlusionState.contains(.visible) }

    init(screen: NSScreen) {
        screenFrame = screen.frame
        area = screen.visibleFrame.offsetBy(dx: -screen.frame.minX, dy: -screen.frame.minY)
        window = NSWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
        window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)))
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
        window.ignoresMouseEvents = true
        window.isReleasedWhenClosed = false
        window.hasShadow = false
        window.backgroundColor = .black
        window.animationBehavior = .none

        let size = screen.frame.size
        let root = CALayer()
        // y goes up from the bottom of the screen, as always in AppKit: it takes back a flip that is set on a view's own layer
        root.masksToBounds = true
        root.backgroundColor = CGColor(red: 0.05, green: 0.055, blue: 0.067, alpha: 1)
        bezel.borderWidth = Self.border
        bezel.borderColor = CGColor(red: 0.49, green: 0.498, blue: 0.525, alpha: 1)
        bezel.cornerRadius = 5
        mover.isHidden = true
        for layer in [picture, mover] { layer.magnificationFilter = .nearest }
        shade.frame = CGRect(origin: .zero, size: size)
        shade.backgroundColor = CGColor(red: 0, green: 0, blue: 0, alpha: 0.35)
        for layer in [bezel, picture, lines, shuttle, mover, shade] {
            layer.actions = Dictionary(uniqueKeysWithValues: ["contents", "hidden", "position", "bounds", "backgroundColor"].map { ($0, NSNull()) })
            root.addSublayer(layer)
        }

        let view = NSView(frame: CGRect(origin: .zero, size: size))
        view.layer = root
        view.wantsLayer = true
        window.contentView = view
        window.setFrame(screen.frame, display: false)
        observer = NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: window, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.visibilityChanged() }
        }
        window.orderFront(nil)
    }

    func close() {
        timer?.invalidate()
        if let observer { NotificationCenter.default.removeObserver(observer) }
        window.close()
    }

    func setDimmed(_ on: Bool) { shade.isHidden = !on }

    /// The space for the picture: everything below the menu bar, or what the shuttle and the border leave of the free area.
    func room(filling: Bool) -> CGSize {
        if filling { return CGSize(width: screenFrame.width, height: area.maxY) }
        return CGSize(width: area.width - Self.tray - Self.gap * 3 - Self.border * 2, height: area.height - Self.gap * 2 - Self.border * 2)
    }

    func show(_ balls: [UInt8], in grid: Grid, filling: Bool) {
        endTrip()
        let side = CGFloat(grid.cell), width = CGFloat(grid.cols) * side, height = CGFloat(grid.rows) * side
        if filling { // from the bottom edge up; what sticks out is cut off at the top and the sides
            picture.frame = CGRect(x: ((screenFrame.width - width) / 2).rounded(), y: 0, width: width, height: height)
            shuttle.frame = CGRect(x: area.minX + Self.gap, y: area.maxY - Self.gap - Self.tray, width: Self.tray, height: Self.tray)
        } else { // in the middle, or as far right as the shuttle on its left needs
            let left = area.minX + Self.gap * 2 + Self.tray + Self.border
            picture.frame = CGRect(x: max(left, area.midX - width / 2).rounded(), y: (area.midY - height / 2).rounded(), width: width, height: height)
            shuttle.frame = CGRect(x: picture.frame.minX - Self.border - Self.gap - Self.tray, y: picture.frame.maxY + Self.border - Self.tray, width: Self.tray, height: Self.tray)
        }
        bezel.frame = picture.frame.insetBy(dx: -Self.border, dy: -Self.border)
        bezel.isHidden = filling
        mover.bounds = CGRect(x: 0, y: 0, width: side * CGFloat(Grid.block), height: side * CGFloat(Grid.block))
        lines.frame = picture.frame
        // the lines between the balls: one small tile, repeated by macOS
        let line: CGFloat = side < 8 ? 0.5 : 1
        lines.backgroundColor = NSColor(patternImage: NSImage(size: NSSize(width: side, height: side), flipped: false) { _ in
            NSColor(white: 0.05, alpha: 0.75).setFill()
            NSRect(x: 0, y: 0, width: side, height: line).fill()
            NSRect(x: 0, y: line, width: line, height: side - line).fill()
            return true
        }).cgColor
        board = Board(grid: grid, goal: balls)
        draw()
        drawShuttle(block: nil, rows: 0)
    }

    /// The finished picture, for the menu.
    var finished: CGImage? { board.flatMap { image($0.finished, width: $0.grid.cols) } }

    /// Shows the finished picture in place of the build, which goes on meanwhile.
    func setShowsFinished(_ on: Bool) {
        showsFinished = on
        draw()
    }

    /// Catches up with the clock, then sleeps until the next change. While covered it doesn't even wake up.
    func update(_ schedule: Schedule, awake: Bool) {
        self.schedule = schedule
        timer?.invalidate()
        timer = nil
        endTrip()
        guard awake, isVisible, let board else { return }
        let due = schedule.placed(of: board.grid.blocks, at: Date())
        if due != board.placed { place(upTo: due) }
        step()
    }

    /// Does what is due now, and sets the timer for the next change.
    private func step() {
        guard let schedule, let board, isVisible else { return } // covered: visibilityChanged starts it again
        let now = Date(), blocks = board.grid.blocks, pace = schedule.duration / Double(blocks), due = schedule.placed(of: blocks, at: now)
        let still = pace <= 1 || NSWorkspace.shared.accessibilityDisplayShouldReduceMotion || ProcessInfo.processInfo.isLowPowerModeEnabled
        if due > board.placed, due != flying {
            endTrip()
            if due == board.placed + 1, !still { fly(due, pace: pace) } else { place(upTo: due) }
        }
        drawShuttle(block: due < blocks ? due : nil, rows: still ? Grid.block : schedule.rows(of: blocks, at: now))

        timer?.invalidate()
        timer = nil
        guard let next = schedule.nextChange(of: blocks, after: now, rows: !still) else { return }
        let wait = max(0.02, next.timeIntervalSinceNow)
        let timer = Timer(timeInterval: wait, repeats: false) { [weak self] _ in MainActor.assumeIsolated { self?.step() } }
        timer.tolerance = wait * 0.1 // lets macOS wake up once for several apps
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    /// From the shuttle along the top to its column, shrinking to its real size, then down.
    private func fly(_ count: Int, pace: TimeInterval) {
        guard let board else { return }
        let o = board.grid.origin(count - 1), side = CGFloat(board.grid.cell), half = side * CGFloat(Grid.block) / 2
        let x = picture.frame.minX + CGFloat(o.x) * side + half, top = min(picture.frame.maxY, area.maxY) - half
        let bottom = min(top, picture.frame.maxY - CGFloat(o.y) * side - half) // o.y counts balls from the top
        let path = CAKeyframeAnimation(keyPath: "position")
        path.values = [CGPoint(x: shuttle.frame.midX, y: shuttle.frame.midY), CGPoint(x: x, y: top), CGPoint(x: x, y: bottom)].map { NSValue(point: $0) }
        path.timingFunctions = [CAMediaTimingFunction(name: .easeInEaseOut), CAMediaTimingFunction(name: .easeIn)]
        let shrink = CAKeyframeAnimation(keyPath: "transform.scale")
        shrink.values = [Self.trayBall / side, 1, 1]
        shrink.timingFunctions = path.timingFunctions
        for part in [path, shrink] { part.keyTimes = [0, 0.6, 1] }
        let journey = CAAnimationGroup()
        journey.animations = [path, shrink]
        journey.duration = min(2, pace * 0.7)
        journey.preferredFrameRateRange = CAFrameRateRange(minimum: 24, maximum: 30, preferred: 30) // plenty for this, and a quarter of the work on a 120 Hz screen
        trip += 1
        flying = count
        let this = trip
        mover.contents = image(board.block(count - 1), width: Grid.block)
        mover.position = CGPoint(x: x, y: bottom)
        mover.isHidden = false
        CATransaction.begin()
        CATransaction.setCompletionBlock { [weak self] in
            MainActor.assumeIsolated {
                guard let self, self.trip == this else { return }
                self.place(upTo: count)
                self.endTrip()
            }
        }
        mover.add(journey, forKey: "trip")
        CATransaction.commit()
    }

    private func endTrip() {
        trip += 1
        flying = nil
        mover.isHidden = true
        mover.removeAllAnimations()
    }

    private func place(upTo count: Int) {
        board?.place(upTo: count)
        draw()
    }

    private func draw() {
        guard let board else { return }
        picture.contents = image(showsFinished ? board.finished : board.pixels, width: board.grid.cols)
    }

    /// The enlarged shuttle with its lowest `rows` rows full.
    private func drawShuttle(block: Int?, rows: Int) {
        let scale: CGFloat = 2, side = Int(Self.tray * scale)
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let c = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
        c.scaleBy(x: scale, y: scale)
        c.setFillColor(CGColor(red: 0.49, green: 0.498, blue: 0.525, alpha: 1))
        c.addPath(CGPath(roundedRect: CGRect(x: 0, y: 0, width: Self.tray, height: Self.tray), cornerWidth: 5, cornerHeight: 5, transform: nil))
        c.fillPath()
        let balls = block.flatMap { board?.block($0) }
        for y in 0..<Grid.block { for x in 0..<Grid.block { // y counts from the bottom here
            var color = CGColor(red: 0.094, green: 0.098, blue: 0.118, alpha: 1)
            if let balls, y < rows {
                let v = UInt32(littleEndian: balls[(Grid.block - 1 - y) * Grid.block + x])
                color = CGColor(red: CGFloat(v & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v >> 16 & 255) / 255, alpha: 1)
            }
            c.setFillColor(color)
            c.fillEllipse(in: CGRect(x: Self.trayEdge + CGFloat(x) * Self.trayBall, y: Self.trayEdge + CGFloat(y) * Self.trayBall, width: Self.trayBall, height: Self.trayBall).insetBy(dx: 0.8, dy: 0.8))
        } }
        shuttle.contents = c.makeImage()
    }

    private func image(_ pixels: [UInt32], width: Int) -> CGImage? {
        let data = pixels.withUnsafeBytes { Data($0) }
        guard let provider = CGDataProvider(data: data as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        return CGImage(width: width, height: pixels.count / width, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4, space: space,
                       bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
    }
}
