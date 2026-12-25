// Player Tracker for the Mac: one window around the web app in app/, with this Mac's own PFF data.
//
// The app hands out the page itself, under tracker://localhost/. There is no web server, so no other program can read the data.
//   /...          the web app in the bundle (Contents/Resources/app)
//   /local/...    what tracker/history.py made from the PFF files (~/Library/Application Support/Player Tracker/data)
//   /img/<url>    photos and logos from the web, kept on disk after the first load
// Two jobs run in the background: looking for new PFF files (each time the app opens) and getting new data from PFF (File menu, or
// the button on the page). The page hears about them through "tracker" events and calls the app through
// window.webkit.messageHandlers.tracker. Its side is app/js/platform.js and app/js/ui/pff-update.js.
// New versions of the app itself: mac/update.swift.
//
// Build: mac/build.sh. It needs only Apple's command line tools.
import AppKit
import CryptoKit
import WebKit

// MARK: - Where things are

enum Place {
    static let page = Bundle.main.resourceURL!.appendingPathComponent("app", isDirectory: true)
    static let scripts = Bundle.main.resourceURL!.appendingPathComponent("tracker", isDirectory: true)
    static let home = ProcessInfo.processInfo.environment["TRACKER_HOME"].map { URL(fileURLWithPath: $0, isDirectory: true) }
        ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Player Tracker", isDirectory: true)
    static let data = home.appendingPathComponent("data", isDirectory: true)
    static let board = home.appendingPathComponent("my-board.json")
    static let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        .appendingPathComponent(Bundle.main.bundleIdentifier ?? "com.cnbville.playertracker", isDirectory: true)

    /// The folder with the PFF files: Downloads/pff, until you choose another one.
    static var pff: URL {
        get { URL(fileURLWithPath: UserDefaults.standard.string(forKey: "folder") ?? NSHomeDirectory() + "/Downloads/pff", isDirectory: true) }
        set { UserDefaults.standard.set(newValue.path, forKey: "folder") }
    }

    /// What keeps this app from reading the PFF folder, or nil. The first time, macOS asks you whether the app may look into Downloads.
    /// This waits for the answer, so call it off the main thread.
    static func problem() -> String? {
        let folder = (pff.path as NSString).abbreviatingWithTildeInPath
        do {
            let inside = try FileManager.default.contentsOfDirectory(atPath: pff.path)
            let known = ["ncaa-fbs", "ncaa-fcs", "nfl", "weekly"]
            return inside.contains { known.contains($0) } ? nil : "There are no PFF tables in \(folder). Choose the right folder in the Player Tracker menu."
        } catch CocoaError.fileReadNoPermission {
            return "macOS does not let Player Tracker read \(folder). Allow it in System Settings, Privacy & Security, Files and Folders."
        } catch {
            return "The PFF folder \(folder) is not there. Choose it in the Player Tracker menu."
        }
    }

    /// The first tracker lived inside the PFF folder. Its data moves to the app's own folder, and what is left of it goes to the Trash.
    /// Says whether there was data to move.
    static func takeOver() -> Bool {
        let files = FileManager.default, old = pff.appendingPathComponent("tracker", isDirectory: true)
        guard files.fileExists(atPath: old.appendingPathComponent("serve.py").path) else { return false }
        try? files.createDirectory(at: home, withIntermediateDirectories: true)
        var moved = false
        // The draft model by itself as well: when the app has made its own data already, the older data stays, and only this can't be made again
        for name in ["data", "data/draft-model.json", "before-last-update", "update-log.txt"] {
            let from = old.appendingPathComponent(name), to = home.appendingPathComponent(name)
            if files.fileExists(atPath: from.path), !files.fileExists(atPath: to.path), (try? files.moveItem(at: from, to: to)) != nil { moved = true }
        }
        if !files.fileExists(atPath: old.appendingPathComponent("data").path) {
            var trashed: NSURL?
            try? files.trashItem(at: old, resultingItemURL: &trashed)
            #if SELFTEST
            print("In the Trash: \(trashed?.path ?? "nothing")")
            #endif
        }
        return moved
    }

    /// A Python 3.9 or newer that runs. Apple's own comes with the command line tools.
    static let python = ["/Library/Developer/CommandLineTools/usr/bin/python3", "/Applications/Xcode.app/Contents/Developer/usr/bin/python3",
                         "/opt/homebrew/bin/python3", "/usr/local/bin/python3"].first { path in
        guard FileManager.default.isExecutableFile(atPath: path) else { return false }
        let p = Process()
        p.executableURL = URL(fileURLWithPath: path)
        p.arguments = ["-c", "import sys; sys.exit(sys.version_info < (3, 9))"]
        p.standardError = FileHandle.nullDevice
        guard (try? p.run()) != nil else { return false }
        p.waitUntilExit()
        return p.terminationStatus == 0
    }
}

// MARK: - The page's files

enum Kinds {
    static let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "json": "application/json",
                        "ttf": "font/ttf", "webp": "image/webp", "png": "image/png", "svg": "image/svg+xml", "txt": "text/plain; charset=utf-8"]
    static let imageHosts: Set<String> = ["a.espncdn.com", "raw.githubusercontent.com", "github.com", "objects.githubusercontent.com", "upload.wikimedia.org"]

    /// The kind of image these bytes are, or nil when they aren't one.
    static func image(_ d: Data) -> String? {
        let b = [UInt8](d.prefix(12))
        if b.starts(with: [0x89, 0x50, 0x4E, 0x47]) { return "image/png" }
        if b.starts(with: [0xFF, 0xD8, 0xFF]) { return "image/jpeg" }
        if b.starts(with: Array("GIF8".utf8)) { return "image/gif" }
        if b.count == 12, b.starts(with: Array("RIFF".utf8)), b[8...].elementsEqual("WEBP".utf8) { return "image/webp" }
        let text = String(decoding: d.prefix(2048), as: UTF8.self).lowercased()
        return text.contains("<svg") && !text.contains("<html") ? "image/svg+xml" : nil
    }
}

/// A photo or logo from the web: the saved copy, else fetched and saved.
func loadImage(_ source: String, _ answer: @escaping (Int, String, Data) -> Void) {
    guard let url = URL(string: source), url.scheme == "https", Kinds.imageHosts.contains(url.host ?? "") else { return answer(403, "text/plain", Data()) }
    let name = SHA256.hash(data: Data(source.utf8)).map { String(format: "%02x", $0) }.joined()
    let folder = Place.caches.appendingPathComponent("img", isDirectory: true), file = folder.appendingPathComponent(name)
    if let d = try? Data(contentsOf: file), let type = Kinds.image(d) { return answer(200, type, d) }
    URLSession.shared.dataTask(with: url) { d, response, _ in
        guard let d = d, (response as? HTTPURLResponse)?.statusCode == 200, let type = Kinds.image(d) else { return answer(404, "text/plain", Data()) }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? d.write(to: file, options: .atomic)
        answer(200, type, d)
    }.resume()
}

final class Pages: NSObject, WKURLSchemeHandler {
    private var waiting = Set<ObjectIdentifier>()     // answering a request the page has dropped would crash the app

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!, id = ObjectIdentifier(task)
        waiting.insert(id)
        let answer = { (status: Int, type: String, data: Data) in
            DispatchQueue.main.async {
                guard self.waiting.remove(id) != nil else { return }
                let head = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-cache"]
                task.didReceive(HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: head)!)
                task.didReceive(data)
                task.didFinish()
            }
        }
        DispatchQueue.global(qos: .userInitiated).async {
            if let r = url.absoluteString.range(of: "://localhost/img/https") {       // the app's own pictures are under img/ too
                return loadImage(("https" + url.absoluteString[r.upperBound...]).removingPercentEncoding ?? "", answer)
            }
            let local = url.path.hasPrefix("/local/")
            let name = String(url.path.dropFirst(local ? 7 : 1))
            let file = (local ? Place.data : Place.page).appendingPathComponent(name.isEmpty ? "index.html" : name)
            guard !name.components(separatedBy: "/").contains(".."), let data = try? Data(contentsOf: file) else { return answer(404, "text/plain", Data()) }
            answer(200, Kinds.types[file.pathExtension] ?? "application/octet-stream", data)
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { waiting.remove(ObjectIdentifier(task)) }
}

// MARK: - Background jobs

/// One program in the background. `line` gets its output line by line and `end` its exit code, both on the main thread.
final class Job {
    private let process = Process()

    init(_ arguments: [String], _ environment: [String: String], line: @escaping (String) -> Void, end: @escaping (Int32) -> Void) {
        let output = Pipe(), process = self.process
        // Python starts the program in a process group of its own, so stop() reaches everything it started.
        process.executableURL = URL(fileURLWithPath: Place.python ?? "/usr/bin/false")
        process.arguments = ["-c", "import os, sys; os.setpgid(0, 0); os.execv(sys.argv[1], sys.argv[1:])"] + arguments
        process.environment = ProcessInfo.processInfo.environment.merging(environment) { $1 }
        process.standardInput = FileHandle.nullDevice
        process.standardOutput = output
        process.standardError = output
        DispatchQueue.global(qos: .userInitiated).async {
            guard (try? process.run()) != nil else { return DispatchQueue.main.async { end(127) } }
            var rest = Data()
            while case let piece = output.fileHandleForReading.availableData, !piece.isEmpty {
                rest.append(piece)
                while let at = rest.firstIndex(of: 10) {
                    let text = String(decoding: rest[..<at], as: UTF8.self)
                    rest = Data(rest[(at + 1)...])
                    DispatchQueue.main.async { line(text) }
                }
            }
            process.waitUntilExit()
            DispatchQueue.main.async { end(process.terminationStatus) }
        }
    }

    func stop() { if process.isRunning { kill(-process.processIdentifier, SIGTERM) } }
}

// MARK: - The app

final class Tracker: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuItemValidation, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var web: WKWebView!
    private let pages = Pages()
    private let tallBar = NSToolbar()                             // empty: it puts the window buttons in the middle of the page's top bar
    private var job: Job?
    private var lastLook = Date.distantPast
    @MainActor let updates = Updates()

    /// What the page shows: phase (idle, look, fetch or read), done and total while it works, and error, updated and failed once it is over.
    /// folder is true when the error is about the PFF folder, so the page offers to choose another one.
    private(set) var state: [String: Any] = ["phase": "idle"] {
        didSet {
            guard let web = web, let json = try? JSONSerialization.data(withJSONObject: state) else { return }
            web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('tracker', { detail: \(String(decoding: json, as: UTF8.self)) }))", completionHandler: nil)
        }
    }
    private var busy: Bool { state["phase"] as? String != "idle" }

    func applicationDidFinishLaunching(_ note: Notification) {
        NSApp.mainMenu = menu()
        let settings = WKWebViewConfiguration()
        settings.setURLSchemeHandler(pages, forURLScheme: "tracker")
        settings.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "tracker")
        greet(settings.userContentController)

        web = WKWebView(frame: .zero, configuration: settings)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.setValue(false, forKey: "drawsBackground")            // no white flash before the page is there
        web.pageZoom = max(0.5, min(2, UserDefaults.standard.object(forKey: "zoom") as? Double ?? 1))

        let room = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1440, height: 928)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: min(1440, room.width), height: min(900, room.height - 28)), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.title = "Player Tracker"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true                  // the page's own top bar is the title bar
        window.titlebarSeparatorStyle = .none
        window.toolbarStyle = .unified
        window.toolbar = tallBar
        window.delegate = self
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(srgbRed: 7 / 255, green: 8 / 255, blue: 11 / 255, alpha: 1)
        window.minSize = NSSize(width: 1100, height: 720)
        window.tabbingMode = .disallowed
        window.isReleasedWhenClosed = false
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("main")
        window.makeFirstResponder(web)
        #if SELFTEST
        // Someone may be at work on this Mac. So the window lies off the left edge of the screen but for a thin line, clicks go through that, and
        // the app takes neither the keyboard nor a place in the Dock (LSUIElement, mac/build.sh). A page out of sight would draw no fades: hence
        // the line, over everything, and no looking whether something covers it
        web.setValue(false, forKey: "windowOcclusionDetectionEnabled")
        let screen = NSScreen.screens.min { $0.frame.minX < $1.frame.minX }?.frame ?? .zero
        window.setFrameOrigin(NSPoint(x: screen.minX + 2 - window.frame.width, y: screen.midY - window.frame.height / 2))
        window.ignoresMouseEvents = true
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.level = .floating
        window.orderFrontRegardless()
        #else
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        #endif
        uncoverTopBar()
        web.load(URLRequest(url: URL(string: "tracker://localhost/")!))
        updates.card.sit(on: web)
        updates.look()
        look()
    }

    /// What the page knows from the start: the app's version, the PFF folder, and your board as last saved on disk, in case the page's own storage is
    /// ever emptied.
    private func greet(_ page: WKUserContentController) {
        let board = (try? String(contentsOf: Place.board, encoding: .utf8)) ?? ""
        let hello = try! JSONSerialization.data(withJSONObject: ["board": board, "folder": (Place.pff.path as NSString).abbreviatingWithTildeInPath, "version": Updates.mine])
        page.removeAllUserScripts()
        page.addUserScript(WKUserScript(source: "window.__TRACKER__ = \(String(decoding: hello, as: UTF8.self));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #if SELFTEST
        page.addUserScript(SelfTest.watch)
        #endif
    }

    // In full screen the window buttons are away, and an empty toolbar would leave a black strip.
    func windowWillEnterFullScreen(_ note: Notification) { window.toolbar = nil; dress(full: true) }
    func windowWillExitFullScreen(_ note: Notification) { window.toolbar = tallBar; uncoverTopBar(); dress(full: false) }
    func windowDidExitFullScreen(_ note: Notification) { uncoverTopBar() }

    /// The empty toolbar only has to make the title bar tall. Its view lies over the page's top bar and would keep every click on the tabs and
    /// the search field, so it is hidden. The title bar stays as tall. macOS makes that view again after full screen.
    private func uncoverTopBar() {
        func hide(_ view: NSView) {
            if String(describing: type(of: view)) == "NSToolbarView" { view.isHidden = true } else { view.subviews.forEach(hide) }
        }
        web.superview?.subviews.filter { $0 !== web }.forEach(hide)
    }

    /// Tells the page how much room the window buttons take (app/css/app.css).
    private func dress(full: Bool? = nil) {
        let full = full ?? window.styleMask.contains(.fullScreen)
        web.evaluateJavaScript("document.documentElement.classList.toggle('app-full', \(full)); document.documentElement.style.setProperty('--app-zoom', '\(web.pageZoom)')", completionHandler: nil)
    }

    /// Back in front after a while: there may be new files in the folder.
    func applicationDidBecomeActive(_ note: Notification) {
        if window != nil, Date().timeIntervalSince(lastLook) > 1800 { look() }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }

    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
        window.makeKeyAndOrderFront(nil)
        return true
    }

    func applicationShouldTerminate(_ app: NSApplication) -> NSApplication.TerminateReply {
        if state["phase"] as? String == "fetch" {
            let a = NSAlert()
            a.messageText = "New PFF data is still coming in."
            a.informativeText = "If you quit now, the files that are already here stay. You can get the rest later."
            a.addButton(withTitle: "Keep Going")
            a.addButton(withTitle: "Quit")
            if a.runModal() == .alertFirstButtonReturn {
                window.makeKeyAndOrderFront(nil)
                return .terminateCancel
            }
        }
        job?.stop()
        return .terminateNow
    }

    func applicationWillTerminate(_ note: Notification) { updates.finish() }

    // MARK: Looking for new files, and getting new data

    private var environment: [String: String] {
        ["TRACKER_HOME": Place.home.path, "PFF_ROOT": Place.pff.path, "PYTHON": Place.python ?? "", "PYTHONUNBUFFERED": "1",
         "PYTHONPYCACHEPREFIX": Place.caches.appendingPathComponent("python").path]      // nothing is written into the app itself
    }

    /// Runs `work` once the PFF folder can be read, else says why not.
    private func start(_ phase: String, _ work: @escaping () -> Void) {
        guard !busy else { return }
        state = ["phase": phase]
        DispatchQueue.global(qos: .userInitiated).async {
            let folder = Place.problem()
            let problem = folder ?? (Place.python == nil ? "Player Tracker needs Apple's command line tools to read the PFF files. Open Terminal and run: xcode-select --install" : nil)
            let moved = problem == nil && Place.takeOver()
            DispatchQueue.main.async {
                if moved { self.web.reload() }
                if let problem = problem { self.state = ["phase": "idle", "error": problem, "folder": folder != nil] } else { work() }
            }
        }
    }

    /// Reads the PFF files that are new or changed since the last time. A few seconds when nothing is, two minutes the first time.
    /// `fetched` is what getNew() brought in just before.
    private func look(_ fetched: [String: Any] = [:]) {
        lastLook = Date()
        start("look") {
            var last = "", done = 0, total = 0
            self.job = Job([Place.python!, Place.scripts.appendingPathComponent("history.py").path, Place.pff.path, "--out", Place.data.path,
                            "--prospects", Place.page.appendingPathComponent("data/prospects.json").path], self.environment) { line in
                if line.contains("league-seasons to read") {
                    total = Int(line.prefix { $0.isNumber }) ?? 0
                    self.state = ["phase": "read", "done": 0, "total": total]
                } else if line.contains(" done (") {
                    done += 1
                    self.state = ["phase": "read", "done": done, "total": total]
                }
                if !line.isEmpty { last = line }
            } end: { code in
                self.job = nil
                self.state = fetched.merging(code == 0 ? ["phase": "idle"] : ["phase": "idle", "error": "The PFF files could not be read. \(last)"]) { $1 }
            }
        }
    }

    @objc func lookAgain() { look() }

    /// Gets this season's new tables from PFF, then reads them.
    @objc func getNew() {
        start("fetch") {
            var last = "", problem: String?, done = 0, total = 0, updated = 0, failed = 0
            self.job = Job(["/bin/bash", Place.scripts.appendingPathComponent("get_new_data.sh").path], self.environment) { line in
                if line.hasPrefix("To fetch: ") { total = Int(line.dropFirst(10).prefix { $0.isNumber }) ?? 0 }
                if line.hasPrefix("No key given") { problem = "There is no PFF key in this Mac's Keychain." }
                if line.hasPrefix("The key was refused") { problem = "PFF did not answer, or it refused the key in your Keychain." }
                if line.hasPrefix("updated ") { updated += 1 } else if line.hasPrefix("failed ") { failed += 1 }
                if line.hasPrefix("updated ") || line.hasPrefix("failed ") || line.hasPrefix("no rows yet ") { done += 1 }
                if !line.isEmpty { last = line }
                self.state = ["phase": "fetch", "done": done, "total": total]
            } end: { code in
                self.job = nil
                self.state = code == 0 ? ["phase": "idle"] : ["phase": "idle", "error": problem ?? "PFF's data could not be fetched. \(last)"]
                if code == 0 { self.look(["fetched": true, "updated": updated, "failed": failed]) }
                if !NSApp.isActive { NSApp.requestUserAttention(.informationalRequest) }
            }
        }
    }

    @objc func chooseFolder() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.directoryURL = Place.pff
        panel.message = "Choose the folder with your PFF files."
        panel.prompt = "Choose"
        panel.beginSheetModal(for: window) { answer in
            guard answer == .OK, let folder = panel.url else { return }
            Place.pff = folder
            self.greet(self.web.configuration.userContentController)
            self.web.reload()                                     // it names the folder
            self.look()
        }
    }

    // MARK: Calls from the page

    @MainActor func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let m = message.body as? [String: Any] ?? [:], text = { (key: String) in m[key] as? String ?? "" }
        switch text("cmd") {
        case "state": replyHandler(state, nil)
        case "get": getNew(); replyHandler(true, nil)
        case "look": look(); replyHandler(true, nil)
        case "folder": if !busy { chooseFolder() }; replyHandler(true, nil)
        case "drag": if let press = NSApp.currentEvent { window.performDrag(with: press) }; replyHandler(true, nil)
        case "zoom": window.performZoom(nil); replyHandler(true, nil)
        case "board":
            do {
                try FileManager.default.createDirectory(at: Place.home, withIntermediateDirectories: true)
                try Data(text("text").utf8).write(to: Place.board, options: .atomic)
                replyHandler(true, nil)
            } catch { replyHandler(nil, error.localizedDescription) }
        case "save":
            guard let data = Data(base64Encoded: text("base64")) else { return replyHandler(nil, "The file did not arrive whole.") }
            #if SELFTEST
            replyHandler(SelfTest.save(data, text("name")), nil)              // nobody is there to answer a panel
            #else
            let panel = NSSavePanel()
            panel.nameFieldStringValue = text("name")
            panel.beginSheetModal(for: window) { answer in
                guard answer == .OK, let file = panel.url else { return replyHandler(NSNull(), nil) }
                do { try data.write(to: file, options: .atomic); replyHandler(file.lastPathComponent, nil) } catch { replyHandler(nil, error.localizedDescription) }
            }
            #endif
        #if SELFTEST
        case "shot": SelfTest.shot(self, text("name")) { replyHandler($0, nil) }
        case "hit": replyHandler(SelfTest.hit(self, m["x"] as? Double ?? 0, m["y"] as? Double ?? 0), nil)
        case "card":
            if m["title"] == nil { updates.card.hide() } else { updates.card.show(text("title"), text("text"), share: m["share"] as? Double, button: m["button"] as? String) }
            replyHandler(updates.card.frame.width, nil)
        #endif
        default: replyHandler(nil, "Unknown command")
        }
    }

    // MARK: The web view

    /// Links to other sites open in your browser. The window only ever shows the app's own page.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, url.scheme != "tracker" else { return decisionHandler(.allow) }
        if action.navigationType == .linkActivated, ["https", "http", "mailto"].contains(url.scheme) { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, ["https", "http"].contains(url.scheme) { NSWorkspace.shared.open(url) }
        return nil
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    @MainActor func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        dress()
        #if SELFTEST
        SelfTest.run(self)
        #endif
    }

    // MARK: Menu

    private func menu() -> NSMenu {
        func item(_ title: String, _ action: Selector, _ key: String = "", _ mask: NSEvent.ModifierFlags = .command, to target: AnyObject? = nil) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
            i.keyEquivalentModifierMask = mask
            i.target = target
            return i
        }
        func list(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
            let m = NSMenu(title: title), i = NSMenuItem()
            m.items = items
            i.submenu = m
            return i
        }
        let line = NSMenuItem.separator
        let bar = NSMenu()
        let windows = list("Window", [item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Zoom", #selector(NSWindow.performZoom(_:)))])
        bar.items = [
            list("Player Tracker", [
                item("About Player Tracker", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
                item("Check for Updates…", #selector(Updates.lookNow), to: updates), line(),
                item("Choose PFF Folder…", #selector(chooseFolder), to: self), line(),
                item("Hide Player Tracker", #selector(NSApplication.hide(_:)), "h"),
                item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
                item("Show All", #selector(NSApplication.unhideAllApplications(_:))), line(),
                item("Quit Player Tracker", #selector(NSApplication.terminate(_:)), "q")]),
            list("File", [
                item("Get New PFF Data", #selector(getNew), "u", to: self),
                item("Look for New Files", #selector(lookAgain), "u", [.command, .shift], to: self), line(),
                item("Close Window", #selector(NSWindow.performClose(_:)), "w")]),
            list("Edit", [
                item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), line(),
                item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste(_:)), "v"),
                item("Select All", #selector(NSText.selectAll(_:)), "a"), line(),
                item("Find Player or Team…", #selector(find), "f", to: self)]),
            list("View", [
                item("Back", #selector(back), "[", to: self), item("Forward", #selector(forward), "]", to: self),
                item("Reload", #selector(reload), "r", to: self), line(),
                item("Actual Size", #selector(actualSize), "0", to: self), item("Zoom In", #selector(zoomIn), "+", to: self), item("Zoom Out", #selector(zoomOut), "-", to: self), line(),
                item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])]),
            windows,
        ]
        NSApp.windowsMenu = windows.submenu
        return bar
    }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        switch item.action {
        case #selector(getNew), #selector(lookAgain), #selector(chooseFolder): return !busy
        case #selector(back): return web.canGoBack
        case #selector(forward): return web.canGoForward
        default: return true
        }
    }

    @objc func find() { web.evaluateJavaScript("document.dispatchEvent(new CustomEvent('md:search'))", completionHandler: nil) }
    @objc func back() { web.goBack() }
    @objc func forward() { web.goForward() }
    @objc func reload() { web.reload() }
    @objc func actualSize() { zoom(to: 1) }
    @objc func zoomIn() { zoom(to: web.pageZoom + 0.1) }
    @objc func zoomOut() { zoom(to: web.pageZoom - 0.1) }
    private func zoom(to size: Double) {
        web.pageZoom = max(0.5, min(2, size))
        UserDefaults.standard.set(Double(web.pageZoom), forKey: "zoom")
        dress()
    }
}

let app = NSApplication.shared
let tracker = Tracker()
app.delegate = tracker
#if !SELFTEST
app.setActivationPolicy(.regular)
#endif
app.run()
