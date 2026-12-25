// New versions install themselves. Each time the app opens it asks GitHub for this repo's releases. A newer Player Tracker is fetched and checked,
// takes this one's place, and the app opens again: a few seconds. When it takes longer than that you keep working, and the new version goes in
// when you quit. Without internet, or when anything about the download is not right, the app stays as it is.
//
// What is checked: the file against the SHA-256 that GitHub gives for it, that the app inside is Player Tracker in the version the file's name
// says and runs on this macOS, and that its signature fits its files. That signature is "ad hoc" (no Apple developer id), so what vouches for a
// new version is the repo: who can publish a release there can change this app.
//
// How a new version gets there: mac/release.sh. The test: mac/check_update.py, which mac/check.sh runs.
import AppKit
import CryptoKit
import Security

/// What went wrong, in words for you.
struct Trouble: LocalizedError {
    let errorDescription: String?
    init(_ words: String) { errorDescription = words }
}

/// A Player Tracker on GitHub.
struct Release {
    let version: String, file: URL, sum: String?, page: URL

    /// The newest one in GitHub's answer. The name of the .dmg says which version it is, such as Player-Tracker-1.3.dmg. A release without such a
    /// file belongs to the repo's other app.
    static func newest(in answer: Data) throws -> Release? {
        struct Item: Decodable {
            struct File: Decodable { let name: String, digest: String?, browser_download_url: URL }
            let draft: Bool, prerelease: Bool, html_url: URL, assets: [File]
        }
        let all = try JSONDecoder().decode([Item].self, from: answer).filter { !$0.draft && !$0.prerelease }
        return all.flatMap { item in
            item.assets.compactMap { file -> Release? in
                guard file.name.range(of: #"^Player-Tracker-[0-9]+(\.[0-9]+)*\.dmg$"#, options: .regularExpression) != nil else { return nil }
                return Release(version: String(file.name.dropFirst(15).dropLast(4)), file: file.browser_download_url, sum: file.digest, page: item.html_url)
            }
        }.max { $1.isNewer(than: $0.version) }
    }

    func isNewer(than other: String) -> Bool { version.compare(other, options: .numeric) == .orderedDescending }
}

@MainActor final class Updates: NSObject {
    static let mine = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"
    #if SELFTEST
    // The test build only looks where the test tells it to
    private static let list = ProcessInfo.processInfo.environment["TRACKER_RELEASES"].flatMap(URL.init(string:))
    private static let patience = Double(ProcessInfo.processInfo.environment["TRACKER_PATIENCE"] ?? "") ?? 15
    #else
    private static let list = URL(string: "https://api.github.com/repos/cnbville/mock-draft2027/releases?per_page=20")
    private static let patience = 15.0                // seconds after the start in which the app may open itself again
    #endif

    let card = Card()
    private(set) var busy = false
    private let started = Date()
    private var room: URL?                            // a folder of its own on the app's disk
    private var ready: Release?                       // the version that waits in it, checked
    private var fresh: URL { room!.appendingPathComponent(Bundle.main.bundleURL.lastPathComponent, isDirectory: true) }
    private var reopen = false

    /// Looks for a newer version. `asked`: you chose it in the menu. Then you hear about it as well when there is none, or when it didn't work.
    func look(asked: Bool = false) {
        guard !busy, let list = Self.list else { return }
        if ready != nil { return asked ? restart() : () }
        busy = true
        Task {
            defer { busy = false }
            do {
                guard let new = try await Self.find(list) else {
                    if asked { say("This is the newest version.", "You have Player Tracker \(Self.mine).") }
                    return
                }
                // The last try to get this very version left the old one in place: not again and again at every start
                let failed = UserDefaults.standard.string(forKey: "updating") == new.version
                if Self.fixed || (failed && !asked) {
                    card.show("Version \(new.version) is out", "This copy can't update itself. Get the new one and drag it into Applications.", button: "Get It") { NSWorkspace.shared.open(new.page) }
                    return card.hide(after: 30)
                }
                card.show("Version \(new.version) is here", "Player Tracker opens again by itself in a moment.", share: 0)
                do {
                    try await get(new)
                } catch {
                    card.hide()
                    drop()
                    log("\(new.version) did not go in: \(error.localizedDescription)")
                    if asked { say("Version \(new.version) could not be installed.", error.localizedDescription) }
                    return
                }
                ready = new
                if asked || Date().timeIntervalSince(started) < Self.patience { restart() } else { later() }
            } catch {
                if asked { say("Player Tracker could not look for a new version.", error.localizedDescription) }
            }
        }
    }

    @objc func lookNow() { look(asked: true) }

    private static func find(_ list: URL) async throws -> Release? {
        var question = URLRequest(url: list, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        question.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        let (answer, response) = try await URLSession.shared.data(for: question)
        try good(response)
        guard let new = try Release.newest(in: answer), new.isNewer(than: mine) else { return nil }
        return new
    }

    nonisolated private static func good(_ response: URLResponse?) throws {
        if let web = response as? HTTPURLResponse, web.statusCode != 200 { throw Trouble("GitHub answered with \(web.statusCode).") }
    }

    /// This copy can't be replaced: it runs from the .dmg, or from the hidden place where macOS puts an app that was never moved out of Downloads.
    private static var fixed: Bool {
        let app = Bundle.main.bundleURL, files = FileManager.default
        return app.path.contains("/AppTranslocation/") || !files.isWritableFile(atPath: app.path) || !files.isWritableFile(atPath: app.deletingLastPathComponent().path)
    }

    /// Fetches it and takes the app out of the .dmg, into `room`.
    private func get(_ new: Release) async throws {
        let room = try FileManager.default.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: Bundle.main.bundleURL, create: true)
        self.room = room
        let dmg = room.appendingPathComponent("new.dmg"), app = fresh
        var watch: NSKeyValueObservation?
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            let task = URLSession.shared.downloadTask(with: new.file) { file, response, error in
                do {
                    guard let file = file else { throw error ?? Trouble("Nothing arrived.") }
                    try Self.good(response)
                    try FileManager.default.moveItem(at: file, to: dmg)
                    done.resume()
                } catch { done.resume(throwing: error) }
            }
            watch = task.progress.observe(\.fractionCompleted) { [weak card = self.card] progress, _ in
                let share = progress.fractionCompleted
                DispatchQueue.main.async { card?.share = share }
            }
            task.resume()
        }
        watch?.invalidate()
        try await Task.detached(priority: .userInitiated) { try Self.unpack(new, dmg, to: app) }.value
    }

    nonisolated private static func unpack(_ new: Release, _ dmg: URL, to app: URL) throws {
        let files = FileManager.default
        if let sum = new.sum {
            let got = SHA256.hash(data: try Data(contentsOf: dmg)).map { String(format: "%02x", $0) }.joined()
            guard sum == "sha256:" + got else { throw Trouble("The download is not the file that GitHub describes.") }
        }
        let image = dmg.deletingLastPathComponent().appendingPathComponent("image", isDirectory: true)
        try files.createDirectory(at: image, withIntermediateDirectories: true)
        guard run("/usr/bin/hdiutil", "attach", dmg.path, "-nobrowse", "-readonly", "-quiet", "-mountpoint", image.path) else { throw Trouble("The .dmg does not open.") }
        defer {
            if !run("/usr/bin/hdiutil", "detach", image.path, "-quiet") { _ = run("/usr/bin/hdiutil", "detach", image.path, "-force", "-quiet") }
        }
        guard let inside = try files.contentsOfDirectory(at: image, includingPropertiesForKeys: nil).first(where: { $0.pathExtension == "app" }) else { throw Trouble("There is no app in the .dmg.") }
        try files.copyItem(at: inside, to: app)

        let info = NSDictionary(contentsOf: app.appendingPathComponent("Contents/Info.plist")) as? [String: Any] ?? [:]
        guard info["CFBundleShortVersionString"] as? String == new.version else { throw Trouble("The .dmg holds another version than its name says.") }
        let needs = ((info["LSMinimumSystemVersion"] as? String ?? "").split(separator: ".").map { Int($0) ?? 0 } + [0, 0]).prefix(2).map { $0 }
        guard ProcessInfo.processInfo.isOperatingSystemAtLeast(OperatingSystemVersion(majorVersion: needs[0], minorVersion: needs[1], patchVersion: 0)) else { throw Trouble("It needs macOS \(needs[0]).\(needs[1]).") }
        var found: SecStaticCode?, rule: SecRequirement?
        guard SecStaticCodeCreateWithPath(app as CFURL, [], &found) == errSecSuccess, let code = found,
              SecRequirementCreateWithString("identifier \"\(Bundle.main.bundleIdentifier ?? "")\"" as CFString, [], &rule) == errSecSuccess,
              SecStaticCodeCheckValidity(code, SecCSFlags(rawValue: kSecCSStrictValidate | kSecCSCheckAllArchitectures), rule) == errSecSuccess
        else { throw Trouble("The signature of the new app does not fit.") }
    }

    /// Runs a program and says whether it went well.
    nonisolated private static func run(_ program: String, _ arguments: String...) -> Bool {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: program)
        p.arguments = arguments
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        guard (try? p.run()) != nil else { return false }
        p.waitUntilExit()
        return p.terminationStatus == 0
    }

    /// Quits, and finish() does the rest. It comes back when new PFF data is still coming in and you chose to keep going.
    private func restart() {
        reopen = true
        NSApp.terminate(nil)
        reopen = false
        later()
    }

    private func later() {
        guard let new = ready else { return }
        card.show("Version \(new.version) is ready", "It goes in when you quit Player Tracker.", button: "Open It Now") { [weak self] in self?.restart() }
        card.hide(after: 15)
    }

    /// The last thing before the app is gone: the new version takes its place. On one disk that is a single step, so there is always a whole app.
    func finish() {
        guard let new = ready else { return drop() }
        let place = Bundle.main.bundleURL, memory = UserDefaults.standard
        memory.set(new.version, forKey: "updating")
        do {
            _ = try FileManager.default.replaceItemAt(place, withItemAt: fresh, backupItemName: nil, options: .usingNewMetadataOnly)
            memory.removeObject(forKey: "updating")
            log("\(new.version) took the place of \(Self.mine)")
        } catch {
            log("\(new.version) did not go in: \(error.localizedDescription)")
        }
        memory.synchronize()
        drop()
        if reopen { open(place) }
    }

    /// Opens the app at that place once this one is gone.
    private func open(_ place: URL) {
        var before: [String] = [], after: [String] = []
        #if SELFTEST
        before = ["-g", "-n"] + ProcessInfo.processInfo.environment.filter { $0.key.hasPrefix("TRACKER_") }.flatMap { ["--env", "\($0.key)=\($0.value)"] }
        after = ["--args"] + CommandLine.arguments.dropFirst()
        #endif
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/bin/sh")
        p.arguments = ["-c", "while kill -0 \"$0\" 2> /dev/null; do sleep 0.1; done; sleep 0.2; /usr/bin/open \"$@\" || { sleep 2; /usr/bin/open \"$@\"; }", String(getpid())] + before + [place.path] + after
        try? p.run()
    }

    private func drop() {
        if let room = room { try? FileManager.default.removeItem(at: room) }
        room = nil
    }

    /// One line for each version that came, in app-updates.txt next to the app's data.
    private func log(_ words: String) {
        let time = DateFormatter()
        time.locale = Locale(identifier: "en_US_POSIX")
        time.dateFormat = "yyyy-MM-dd HH:mm"
        let file = Place.home.appendingPathComponent("app-updates.txt")
        let old = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
        try? FileManager.default.createDirectory(at: Place.home, withIntermediateDirectories: true)
        try? (old + "\(time.string(from: Date()))  \(words)\n").write(to: file, atomically: true, encoding: .utf8)
    }

    private func say(_ title: String, _ words: String) {
        let a = NSAlert()
        a.messageText = title
        a.informativeText = words
        if let window = card.window { a.beginSheetModal(for: window) } else { a.runModal() }
    }
}

/// A small card at the bottom of the window, above the page. It is the app's own, so it works even when a version's page doesn't.
@MainActor final class Card: NSView {
    private let title = NSTextField(labelWithString: ""), words = NSTextField(wrappingLabelWithString: "")
    private let button = NSButton(title: "", target: nil, action: nil), track = NSView(), fill = NSView()
    private var filled: NSLayoutConstraint!
    private var action: () -> Void = {}
    private var round = 0                             // which text is up, so an old timer doesn't take away a new one

    /// What it says right now, or nothing.
    var said: String { isHidden ? "" : "\(title.stringValue). \(words.stringValue)" }

    /// How much of the download is here, 0 to 1.
    var share: Double = 0 {
        didSet {
            filled.isActive = false
            filled = fill.widthAnchor.constraint(equalTo: track.widthAnchor, multiplier: max(0.001, min(1, share)))
            filled.isActive = true
        }
    }

    init() {
        super.init(frame: .zero)
        func color(_ view: NSView, _ c: NSColor, _ radius: CGFloat) {
            view.wantsLayer = true
            view.layer?.backgroundColor = c.cgColor
            view.layer?.cornerRadius = radius
        }
        color(self, NSColor(srgbRed: 27 / 255, green: 30 / 255, blue: 38 / 255, alpha: 1), 14)
        layer?.borderWidth = 1
        layer?.borderColor = NSColor(white: 1, alpha: 0.14).cgColor
        color(track, NSColor(white: 1, alpha: 0.12), 2)
        color(fill, NSColor(srgbRed: 1, green: 214 / 255, blue: 10 / 255, alpha: 1), 2)
        title.font = .systemFont(ofSize: 14, weight: .semibold)
        title.textColor = .white
        words.font = .systemFont(ofSize: 13)
        words.textColor = NSColor(white: 1, alpha: 0.72)
        words.isSelectable = false
        words.preferredMaxLayoutWidth = 300
        button.bezelStyle = .rounded
        button.target = self
        button.action = #selector(press)
        track.addSubview(fill)
        let lines = NSStackView(views: [title, words, track])
        lines.orientation = .vertical
        lines.alignment = .leading
        lines.spacing = 4
        lines.setCustomSpacing(10, after: words)
        let row = NSStackView(views: [lines, button])
        row.spacing = 18
        row.edgeInsets = NSEdgeInsets(top: 14, left: 18, bottom: 14, right: 18)
        addSubview(row)
        for view in [self, row, track, fill] { view.translatesAutoresizingMaskIntoConstraints = false }
        filled = fill.widthAnchor.constraint(equalToConstant: 0)
        NSLayoutConstraint.activate([
            row.topAnchor.constraint(equalTo: topAnchor), row.bottomAnchor.constraint(equalTo: bottomAnchor),
            row.leadingAnchor.constraint(equalTo: leadingAnchor), row.trailingAnchor.constraint(equalTo: trailingAnchor),
            track.widthAnchor.constraint(equalToConstant: 300), track.heightAnchor.constraint(equalToConstant: 4),
            fill.leadingAnchor.constraint(equalTo: track.leadingAnchor), fill.topAnchor.constraint(equalTo: track.topAnchor), fill.bottomAnchor.constraint(equalTo: track.bottomAnchor), filled,
        ])
        isHidden = true
    }

    required init?(coder: NSCoder) { nil }

    /// Puts it over the page.
    func sit(on page: NSView) {
        page.addSubview(self)
        NSLayoutConstraint.activate([centerXAnchor.constraint(equalTo: page.centerXAnchor), bottomAnchor.constraint(equalTo: page.bottomAnchor, constant: -28)])
    }

    /// `share` gives it a bar, `button` a button.
    func show(_ name: String, _ text: String, share: Double? = nil, button label: String? = nil, _ action: @escaping () -> Void = {}) {
        round += 1
        title.stringValue = name
        words.stringValue = text
        track.isHidden = share == nil
        self.share = share ?? 0
        button.isHidden = label == nil
        button.title = label ?? ""
        self.action = action
        isHidden = false
        NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested, userInfo: [.announcement: "\(name). \(text)", .priority: NSAccessibilityPriorityLevel.high.rawValue])
    }

    func hide(after seconds: Double = 0) {
        let mine = round
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in if self?.round == mine { self?.isHidden = true } }
    }

    @objc private func press() {
        isHidden = true
        action()
    }
}
