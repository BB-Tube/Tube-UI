import AppKit
import QuartzCore

/// One screen's background: a window behind the desktop icons. Between two blocks it does nothing at all.
/// A block's trip is a Core Animation, so macOS moves it and this app sleeps meanwhile.
@MainActor final class DesktopWindow {
    let screenFrame: CGRect
    /// The part of the screen below the menu bar.
    let room: CGSize
    /// Called when the window is covered or comes back into view.
    var visibilityChanged: () -> Void = {}

    private let window: NSWindow
    private let picture = CALayer(), mover = CALayer(), lines = CALayer(), shade = CALayer()
    private let menuBar: CGFloat
    private var board: Board?
    private var schedule: Schedule?
    private var timer: Timer?
    private var observer: NSObjectProtocol?
    private var trip = 0 // counts trips, so that one that was cut short changes nothing when it ends

    var isVisible: Bool { window.occlusionState.contains(.visible) }

    init(screen: NSScreen) {
        screenFrame = screen.frame
        menuBar = screen.frame.maxY - screen.visibleFrame.maxY
        room = CGSize(width: screen.frame.width, height: screen.frame.height - menuBar)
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
        mover.isHidden = true
        for layer in [picture, mover] { layer.magnificationFilter = .nearest }
        for layer in [picture, mover, lines] { layer.actions = Dictionary(uniqueKeysWithValues: ["contents", "hidden", "position", "bounds", "backgroundColor"].map { ($0, NSNull()) }) }

        shade.frame = CGRect(origin: .zero, size: size)
        shade.backgroundColor = CGColor(red: 0, green: 0, blue: 0, alpha: 0.35)
        for layer in [picture, mover, lines, shade] { root.addSublayer(layer) }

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

    func show(_ balls: [UInt8], in grid: Grid, filling: Bool) {
        stopTrip()
        let side = CGFloat(grid.cell), width = CGFloat(grid.cols) * side, height = CGFloat(grid.rows) * side
        // filling: from the bottom edge, what sticks out is cut off at the top and the sides. Whole photo: in the middle, below the menu bar.
        let y = filling ? 0 : ((room.height - height) / 2).rounded()
        picture.frame = CGRect(x: ((room.width - width) / 2).rounded(), y: y, width: width, height: height)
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
    }

    /// Catches up with the clock, then sleeps until the next block. While covered it doesn't even wake up.
    func update(_ schedule: Schedule, awake: Bool) {
        self.schedule = schedule
        timer?.invalidate()
        timer = nil
        stopTrip()
        guard awake, isVisible, let board else { return }
        let now = Date(), due = schedule.placed(of: board.grid.blocks, at: now)
        if due != board.placed { place(upTo: due) }
        sleepUntilNextBlock()
    }

    private func sleepUntilNextBlock() {
        guard let schedule, let board, schedule.pausedAt == nil, board.placed < board.grid.blocks else { return }
        let wait = max(0.05, schedule.date(of: board.placed + 1, of: board.grid.blocks).timeIntervalSinceNow)
        let timer = Timer(timeInterval: wait, repeats: false) { [weak self] _ in MainActor.assumeIsolated { self?.nextBlock() } }
        timer.tolerance = wait * 0.1 // lets macOS wake up once for several apps
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    private func nextBlock() {
        guard let schedule, let board, isVisible else { return } // covered: visibilityChanged starts it again
        let grid = board.grid, due = schedule.placed(of: grid.blocks, at: Date()), pace = schedule.duration / Double(grid.blocks)
        let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion || ProcessInfo.processInfo.isLowPowerModeEnabled
        guard due == board.placed + 1, pace > 1, !still else { place(upTo: due); sleepUntilNextBlock(); return }

        // along the top to its column, then down
        let o = grid.origin(due - 1), side = CGFloat(grid.cell), half = side * CGFloat(Grid.block) / 2
        let x = picture.frame.minX + CGFloat(o.x) * side + half, top = room.height - half
        let bottom = min(top, picture.frame.maxY - CGFloat(o.y) * side - half) // o.y counts balls from the top
        let path = CAKeyframeAnimation(keyPath: "position")
        path.values = [CGPoint(x: screenFrame.width + half, y: top), CGPoint(x: x, y: top), CGPoint(x: x, y: bottom)].map { NSValue(point: $0) }
        path.keyTimes = [0, 0.6, 1]
        path.timingFunctions = [CAMediaTimingFunction(name: .easeInEaseOut), CAMediaTimingFunction(name: .easeIn)]
        path.duration = min(2, pace * 0.7)
        path.preferredFrameRateRange = CAFrameRateRange(minimum: 24, maximum: 30, preferred: 30) // plenty for this, and a quarter of the work on a 120 Hz screen
        trip += 1
        let this = trip
        mover.contents = image(board.block(due - 1), width: Grid.block)
        mover.position = CGPoint(x: x, y: bottom)
        mover.isHidden = false
        CATransaction.begin()
        CATransaction.setCompletionBlock { [weak self] in
            MainActor.assumeIsolated {
                guard let self, self.trip == this else { return }
                self.place(upTo: due)
                self.stopTrip()
                self.sleepUntilNextBlock()
            }
        }
        mover.add(path, forKey: "trip")
        CATransaction.commit()
    }

    private func stopTrip() {
        trip += 1
        mover.isHidden = true
        mover.removeAllAnimations()
    }

    private func place(upTo count: Int) {
        board?.place(upTo: count)
        draw()
    }

    private func draw() {
        guard let board else { return }
        picture.contents = image(board.pixels, width: board.grid.cols)
    }

    private func image(_ pixels: [UInt32], width: Int) -> CGImage? {
        let data = pixels.withUnsafeBytes { Data($0) }
        guard let provider = CGDataProvider(data: data as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        return CGImage(width: width, height: pixels.count / width, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4, space: space,
                       bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
    }
}
