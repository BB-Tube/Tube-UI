// Tests for Core.swift: ./test.sh
import Foundation

var passed = 0
func ok(_ name: String, _ test: () -> Bool) {
    guard test() else { print("FAILED", name); exit(1) }
    passed += 1
    print("ok", name)
}
let grid = Grid(width: 1728, height: 1117, cell: 10), t0 = Date(timeIntervalSince1970: 0)

ok("grid covers the screen in whole blocks") {
    [(1728.0, 1117.0), (1440, 900), (2560, 1440), (100, 100)].allSatisfy { w, h in [6, 10, 16].allSatisfy { cell in
        let g = Grid(width: w, height: h, cell: cell)
        return Double(g.cols * cell) >= w && Double(g.rows * cell) >= h && Double((g.cols - 10) * cell) < w && Double((g.rows - 10) * cell) < h
    } }
}
ok("blocks go in from the bottom left and cover every ball once") {
    var seen = Set<Int>()
    for i in 0..<grid.blocks { let o = grid.origin(i); for y in 0..<10 { for x in 0..<10 { seen.insert((o.y + y) * grid.cols + o.x + x) } } }
    return grid.origin(0) == (0, grid.rows - 10) && seen.count == grid.cols * grid.rows && seen.max() == grid.cols * grid.rows - 1
}
ok("each block is due exactly at its time") {
    let s = Schedule(start: t0, duration: 5400, pausedAt: nil)
    return (1...grid.blocks).allSatisfy { let d = s.date(of: $0, of: grid.blocks); return s.placed(of: grid.blocks, at: d) == $0 && s.placed(of: grid.blocks, at: d - 1) == $0 - 1 }
        && s.placed(of: grid.blocks, at: t0 + 1e6) == grid.blocks && s.placed(of: grid.blocks, at: t0 - 100) == 0
}
ok("pause, resume and speed keep the place in the build") {
    var s = Schedule(start: t0, duration: 1000, pausedAt: nil)
    s.pause(at: t0 + 400)
    guard s.progress(at: t0 + 900) == 0.4 else { return false }
    s.change(duration: 100, at: t0 + 900)
    guard abs(s.progress(at: t0 + 900) - 0.4) < 1e-9 else { return false }
    s.resume(at: t0 + 900)
    return abs(s.progress(at: t0 + 900) - 0.4) < 1e-9 && abs(s.progress(at: t0 + 930) - 0.7) < 1e-9
}
ok("a build ends with the whole picture, also after going back") {
    let goal = (0..<grid.cols * grid.rows).map { UInt8($0 * 7 % 8) }
    var step = Board(grid: grid, goal: goal), jump = step
    let empty = step.pixels
    for n in 1...grid.blocks { step.place(upTo: n) }
    jump.place(upTo: grid.blocks)
    guard step.pixels == jump.pixels, zip(step.pixels, empty).allSatisfy({ $0 != $1 }), step.block(3)[0] == step.pixels[(grid.rows - 10) * grid.cols + 30] else { return false }
    jump.place(upTo: 0)
    return jump.pixels == empty
}
print("\(passed) tests passed")
