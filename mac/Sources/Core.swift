import Foundation

/// The picture on the desktop as a grid of balls, built from 10x10 blocks.
struct Grid: Equatable {
    static let block = 10
    let cell: Int // points per ball
    let cols: Int
    let rows: Int

    /// The room is in points, `aspect` is the photo's width over its height.
    /// Whole photo: the largest grid of the photo's shape that fits in the room. Filling: covers the room, and what sticks out is cut off.
    init(width: Double, height: Double, cell: Int, aspect: Double, filling: Bool) {
        let side = Double(cell * Grid.block)
        self.cell = cell
        guard filling else {
            let w = min(width, height * aspect)
            cols = max(1, Int(w / side)) * Grid.block
            rows = max(1, Int(w / aspect / side)) * Grid.block
            return
        }
        cols = max(1, Int((width / side).rounded(.up))) * Grid.block
        rows = max(1, Int((height / side).rounded(.up))) * Grid.block
    }

    var blocks: Int { cols / Grid.block * (rows / Grid.block) }

    /// Top left ball of block `i`. Blocks go in from the bottom row up, left to right, as in the simulator.
    func origin(_ i: Int) -> (x: Int, y: Int) {
        let bands = cols / Grid.block
        return (i % bands * Grid.block, rows - (i / bands + 1) * Grid.block)
    }
}

/// Where a build is, worked out from the clock. Nothing has to run for it to move on.
struct Schedule: Codable, Equatable {
    var start: Date
    var duration: TimeInterval
    var pausedAt: Date?

    func progress(at now: Date) -> Double {
        min(1, max(0, (pausedAt ?? now).timeIntervalSince(start) / duration))
    }

    func placed(of blocks: Int, at now: Date) -> Int {
        min(blocks, Int(progress(at: now) * Double(blocks) + 1e-6))
    }

    /// How many of the shuttle's 10 rows are full for the block that is due next. It is full a little before it leaves.
    func rows(of blocks: Int, at now: Date) -> Int {
        let at = progress(at: now) * Double(blocks), next = placed(of: blocks, at: now)
        return next == blocks ? 0 : min(Grid.block, max(0, Int((at - Double(next)) / Schedule.rowShare + 1e-6)))
    }

    /// The next moment that something changes: a row of the shuttle, or a block that is due.
    func nextChange(of blocks: Int, after now: Date, rows showsRows: Bool) -> Date? {
        let next = placed(of: blocks, at: now), full = rows(of: blocks, at: now)
        guard pausedAt == nil, next < blocks else { return nil }
        let share = showsRows && full < Grid.block ? Double(full + 1) * Schedule.rowShare : 1
        return start.addingTimeInterval(duration * (Double(next) + share) / Double(blocks))
    }

    private static let rowShare = 0.09

    /// When block number `count` is in.
    func date(of count: Int, of blocks: Int) -> Date { start.addingTimeInterval(duration * Double(count) / Double(blocks)) }

    var end: Date { start.addingTimeInterval(duration) }

    mutating func pause(at now: Date) { if pausedAt == nil { pausedAt = now } }

    mutating func resume(at now: Date) {
        guard let paused = pausedAt else { return }
        start += now.timeIntervalSince(paused)
        pausedAt = nil
    }

    /// Another speed, at the same point of the build.
    mutating func change(duration new: TimeInterval, at now: Date) {
        let done = progress(at: now)
        start = (pausedAt ?? now).addingTimeInterval(-done * new)
        duration = new
    }
}

/// The picture on the desktop, one pixel per ball. Where balls are still missing it is plain dark.
struct Board {
    static let colors: [(UInt32, UInt32, UInt32)] = [(0, 0, 0), (255, 255, 255), (255, 0, 0), (0, 255, 0), (0, 0, 255), (0, 255, 255), (255, 0, 255), (255, 255, 0)]
    private static let full = colors.map { pack($0.0, $0.1, $0.2) }
    private static let empty = pack(13, 14, 17)
    private static func pack(_ r: UInt32, _ g: UInt32, _ b: UInt32) -> UInt32 { (r | g << 8 | b << 16 | 255 << 24).littleEndian }

    let grid: Grid
    let goal: [UInt8]
    private(set) var pixels: [UInt32]
    private(set) var placed = 0

    init(grid: Grid, goal: [UInt8]) {
        precondition(goal.count == grid.cols * grid.rows)
        self.grid = grid
        self.goal = goal
        pixels = Array(repeating: Board.empty, count: goal.count)
    }

    mutating func place(upTo count: Int) {
        if count < placed { pixels = Array(repeating: Board.empty, count: goal.count); placed = 0 }
        while placed < min(count, grid.blocks) {
            let o = grid.origin(placed)
            for y in o.y..<o.y + Grid.block { for x in o.x..<o.x + Grid.block { pixels[y * grid.cols + x] = Board.full[Int(goal[y * grid.cols + x])] } }
            placed += 1
        }
    }

    var finished: [UInt32] { goal.map { Board.full[Int($0)] } }

    func block(_ i: Int) -> [UInt32] {
        let o = grid.origin(i)
        return (0..<Grid.block * Grid.block).map { Board.full[Int(goal[(o.y + $0 / Grid.block) * grid.cols + o.x + $0 % Grid.block])] }
    }
}
