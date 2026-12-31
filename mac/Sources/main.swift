import AppKit
import ServiceManagement
import UniformTypeIdentifiers

@MainActor final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private static let speeds: [(String, TimeInterval)] = [("Slow (4 hours)", 14400), ("Medium (1 hour)", 3600), ("Fast (15 minutes)", 900)]
    private static let sizes: [(String, Int)] = [("Tiny", 3), ("Small", 5), ("Medium", 8), ("Large", 12)]
    private static let rest: TimeInterval = 600 // a finished picture stays this long

    private let defaults = UserDefaults.standard
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    private let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("BallDesktop/Photos", isDirectory: true)
    private var windows: [DesktopWindow] = []
    private var schedule = Schedule(start: Date(), duration: 14400, pausedAt: nil)
    private var photo: String? // file name in `folder`; nil is the built-in sunset
    private var endTimer: Timer?
    private var finishedTimer: Timer? // runs while the desktop shows the finished picture
    private var awake = true
    private var loading = 0

    private var cell: Int { defaults.object(forKey: "cell") as? Int ?? 5 }
    private var filling: Bool { defaults.bool(forKey: "filling") }
    private var dimmed: Bool { defaults.object(forKey: "dimmed") as? Bool ?? true }

    func applicationDidFinishLaunching(_ notification: Notification) {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        item.button?.image = NSImage(systemSymbolName: "circle.grid.3x3.fill", accessibilityDescription: "Ball Desktop")
        let menu = NSMenu()
        menu.delegate = self
        item.menu = menu

        if let data = defaults.data(forKey: "schedule"), let saved = try? JSONDecoder().decode(Schedule.self, from: data) {
            schedule = saved
            if !Self.speeds.contains(where: { $0.1 == saved.duration }) { schedule.change(duration: Self.speeds[0].1, at: Date()) }
            photo = defaults.string(forKey: "photo")
        } else {
            photo = photos().randomElement()
        }
        let center = NSWorkspace.shared.notificationCenter
        center.addObserver(self, selector: #selector(screensSlept), name: NSWorkspace.screensDidSleepNotification, object: nil)
        center.addObserver(self, selector: #selector(screensWoke), name: NSWorkspace.screensDidWakeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(screensChanged), name: NSApplication.didChangeScreenParametersNotification, object: nil)
        rebuild()
    }

    // MARK: Screens

    @objc private func screensSlept() { awake = false; refresh() }
    @objc private func screensWoke() { awake = true; refresh() }
    @objc private func screensChanged() { if windows.map(\.screenFrame) != NSScreen.screens.map(\.frame) { rebuild() } }

    private func rebuild() {
        if finishedTimer != nil { toggleFinished() }
        windows.forEach { $0.close() }
        windows = NSScreen.screens.map { DesktopWindow(screen: $0) }
        for window in windows {
            window.setDimmed(dimmed)
            window.visibilityChanged = { [weak self] in self?.refresh() }
        }
        loadPicture()
    }

    // MARK: The build

    private func photos() -> [String] {
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil, options: .skipsHiddenFiles)) ?? []
        return files.filter { UTType(filenameExtension: $0.pathExtension)?.conforms(to: .image) ?? false }.map(\.lastPathComponent).sorted()
    }

    /// Makes the picture for each screen in the background, then shows it.
    private func loadPicture() {
        loading += 1
        let this = loading, url = photo.map { folder.appendingPathComponent($0) }, cell = cell, filling = filling, rooms = windows.map { $0.room(filling: filling) }
        DispatchQueue.global(qos: .utility).async {
            let pictures = rooms.map { Picture.balls(photo: url, room: $0, cell: cell, filling: filling) ?? Picture.balls(photo: nil, room: $0, cell: cell, filling: filling) }
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    guard this == self.loading else { return }
                    for (window, picture) in zip(self.windows, pictures) { if let picture { window.show(picture.balls, in: picture.grid, filling: filling) } }
                    self.refresh()
                }
            }
        }
    }

    /// Brings every screen up to date with the clock. Runs only when something happens, never on a fixed beat.
    private func refresh() {
        endTimer?.invalidate()
        endTimer = nil
        let visible = awake && windows.contains(where: \.isVisible)
        if visible, schedule.pausedAt == nil {
            let next = schedule.end.addingTimeInterval(Self.rest)
            if next <= Date() { startNext(); return }
            let timer = Timer(fire: next, interval: 0, repeats: false) { [weak self] _ in MainActor.assumeIsolated { self?.refresh() } }
            timer.tolerance = 30
            RunLoop.main.add(timer, forMode: .common)
            endTimer = timer
        }
        windows.forEach { $0.update(schedule, awake: awake) }
    }

    private func startNext() {
        let all = photos(), others = all.filter { $0 != photo }
        if finishedTimer != nil { toggleFinished() }
        photo = others.randomElement() ?? all.first
        schedule = Schedule(start: Date(), duration: schedule.duration, pausedAt: nil)
        save()
        loadPicture()
    }

    private func save() {
        defaults.set(try? JSONEncoder().encode(schedule), forKey: "schedule")
        defaults.set(photo, forKey: "photo")
    }

    // MARK: Menu

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        func add(_ title: String, _ action: Selector, to target: NSMenu, tag: Int = 0, on: Bool = false) {
            let entry = NSMenuItem(title: title, action: action, keyEquivalent: "")
            entry.target = self
            entry.tag = tag
            entry.state = on ? .on : .off
            target.addItem(entry)
        }
        func submenu(_ title: String) -> NSMenu {
            let entry = NSMenuItem(title: title, action: nil, keyEquivalent: ""), sub = NSMenu(title: title)
            entry.submenu = sub
            menu.addItem(entry)
            return sub
        }
        let status = NSMenuItem(title: "\(Int(schedule.progress(at: Date()) * 100))% built", action: nil, keyEquivalent: "")
        status.isEnabled = false
        if let picture = windows.first?.finished { // what it will look like, without having to uncover the desktop
            let scale = min(240 / CGFloat(picture.width), 200 / CGFloat(picture.height)), size = NSSize(width: CGFloat(picture.width) * scale, height: CGFloat(picture.height) * scale)
            let view = NSImageView(image: NSImage(cgImage: picture, size: size)), holder = NSView(frame: NSRect(x: 0, y: 0, width: 268, height: size.height + 12))
            view.frame = NSRect(x: (268 - size.width) / 2, y: 6, width: size.width, height: size.height)
            view.setAccessibilityLabel("The finished picture")
            holder.addSubview(view)
            let preview = NSMenuItem()
            preview.view = holder
            menu.addItem(preview)
        }
        menu.addItem(status)
        add("Show Finished Picture", #selector(toggleFinished), to: menu, on: finishedTimer != nil)
        add(schedule.pausedAt == nil ? "Pause" : "Resume", #selector(togglePause), to: menu)
        add("Next Picture", #selector(next), to: menu)
        menu.addItem(.separator())
        add("Add Photos…", #selector(addPhotos), to: menu)
        add("Show Photos Folder", #selector(showFolder), to: menu)
        menu.addItem(.separator())
        let speed = submenu("Speed")
        for (i, s) in Self.speeds.enumerated() { add(s.0, #selector(setSpeed), to: speed, tag: i, on: s.1 == schedule.duration) }
        let size = submenu("Ball Size")
        for s in Self.sizes { add(s.0, #selector(setSize), to: size, tag: s.1, on: s.1 == cell) }
        add("Fill the Screen (Crops Photos)", #selector(toggleFilling), to: menu, on: filling)
        add("Dim the Picture", #selector(toggleDim), to: menu, on: dimmed)
        add("Open at Login", #selector(toggleLogin), to: menu, on: SMAppService.mainApp.status == .enabled)
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Quit Ball Desktop", action: #selector(NSApplication.terminate), keyEquivalent: "q"))
    }

    @objc private func togglePause() {
        if schedule.pausedAt == nil { schedule.pause(at: Date()) } else { schedule.resume(at: Date()) }
        save()
        refresh()
    }

    /// Shows the finished picture on the desktop for 10 seconds, or goes back to the build at once.
    @objc private func toggleFinished() {
        let on = finishedTimer == nil
        finishedTimer?.invalidate()
        finishedTimer = on ? Timer.scheduledTimer(withTimeInterval: 10, repeats: false) { [weak self] _ in MainActor.assumeIsolated { self?.toggleFinished() } } : nil
        windows.forEach { $0.setShowsFinished(on) }
    }

    @objc private func next() { startNext() }

    @objc private func addPhotos() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.image]
        panel.allowsMultipleSelection = true
        NSApp.activate(ignoringOtherApps: true)
        guard panel.runModal() == .OK else { return }
        for url in panel.urls {
            let name = url.deletingPathExtension().lastPathComponent, ext = url.pathExtension
            var target = folder.appendingPathComponent(url.lastPathComponent), n = 2
            while FileManager.default.fileExists(atPath: target.path) { target = folder.appendingPathComponent("\(name) \(n).\(ext)"); n += 1 }
            do { try FileManager.default.copyItem(at: url, to: target) } catch { NSAlert(error: error).runModal() }
        }
        if photo == nil, !photos().isEmpty { startNext() } // the sunset gives way to your own photos at once
    }

    @objc private func showFolder() { NSWorkspace.shared.open(folder) }

    @objc private func setSpeed(_ sender: NSMenuItem) {
        schedule.change(duration: Self.speeds[sender.tag].1, at: Date())
        save()
        refresh()
    }

    @objc private func setSize(_ sender: NSMenuItem) { defaults.set(sender.tag, forKey: "cell"); loadPicture() }

    @objc private func toggleFilling() { defaults.set(!filling, forKey: "filling"); loadPicture() }

    @objc private func toggleDim() { defaults.set(!dimmed, forKey: "dimmed"); windows.forEach { $0.setDimmed(dimmed) } }

    @objc private func toggleLogin() {
        do {
            if SMAppService.mainApp.status == .enabled { try SMAppService.mainApp.unregister() } else { try SMAppService.mainApp.register() }
        } catch { NSAlert(error: error).runModal() }
    }
}

// this file starts on the main thread, which the compiler has to be told
MainActor.assumeIsolated {
    let app = NSApplication.shared, delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(.accessory) // a menu bar icon, nothing in the Dock
    withExtendedLifetime(delegate) { app.run() } // the app doesn't keep its delegate alive by itself
}
