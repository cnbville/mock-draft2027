// Only in the test build (mac/build.sh --test). It opens the app as usual, waits until the app has looked for new PFF files, runs the script in
// $TRACKER_TEST inside the page (such as mac/selftest.js), writes what the script returns to result.json next to it, and quits. Files that the
// page saves land there too, without a panel. The script can call window.webkit.messageHandlers.tracker.postMessage({cmd: 'shot', name}) for a
// picture of the window (name.png) and one of the page alone (name-page.png), {cmd: 'hit', x, y} to learn which view a click there would
// reach, and {cmd: 'card', title, text, share, button} to see the card about a new version (without a title it goes away). Script errors on the
// page are collected in window.__errors.
import AppKit
import WebKit

/// macOS pulls a window back onto the screen when it comes up. The test's window stays where it is put.
final class Window: NSWindow {
    override func constrainFrameRect(_ frame: NSRect, to screen: NSScreen?) -> NSRect { frame }
}

enum SelfTest {
    static let file = URL(fileURLWithPath: ProcessInfo.processInfo.environment["TRACKER_TEST"] ?? "/dev/null")
    static let folder = file.deletingLastPathComponent()
    static var started = false

    @MainActor static let watch = WKUserScript(source: """
        window.__errors = [];
        addEventListener('error', e => __errors.push(String(e.message || 'not loaded: ' + (e.target.src || e.target.href))), true);
        addEventListener('unhandledrejection', e => __errors.push('promise: ' + (e.reason && e.reason.stack || e.reason)));
        const was = console.error; console.error = (...a) => { __errors.push(a.map(String).join(' ')); was(...a); };
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true)

    /// Someone may be at work on this Mac, so the test copy takes neither the keyboard nor a place in the Dock (LSUIElement, mac/build.sh). The many
    /// short starts of mac/check_update.py have no window at all. For the pictures of the screens the page has to be drawn, so there the window comes
    /// up, off the left edge of all screens but for a thin line that lets clicks through. Should it lie anywhere else, nobody sees it: then the
    /// pictures of the window are empty, and those of the page alone remain.
    @MainActor static func show(_ tracker: Tracker) {
        guard ProcessInfo.processInfo.environment["TRACKER_UPDATES"] == nil, let window = tracker.window else { return }
        tracker.web.setValue(false, forKey: "windowOcclusionDetectionEnabled")               // a covered page draws no fades
        let screens = NSScreen.screens.map(\.frame), left = screens.min { $0.minX < $1.minX } ?? .zero
        window.alphaValue = 0
        window.ignoresMouseEvents = true
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.level = .floating
        window.setFrameOrigin(NSPoint(x: left.minX + 2 - window.frame.width, y: left.midY - window.frame.height / 2))
        window.orderFrontRegardless()
        if screens.allSatisfy({ $0.intersection(window.frame).width <= 2 }) { window.alphaValue = 1 }
    }

    @MainActor static func run(_ tracker: Tracker) {
        guard !started, let script = try? String(contentsOf: file, encoding: .utf8) else { return }
        started = true
        Task { @MainActor in
            var calm = 0          // half seconds with nothing going on; the page loads again when data moves in
            let enough = ProcessInfo.processInfo.environment["TRACKER_UPDATES"] == nil ? 4 : 1
            while calm < enough, ProcessInfo.processInfo.environment["TRACKER_TEST_NOW"] == nil {      // set it to see the first start itself
                try? await Task.sleep(nanoseconds: 500_000_000)
                calm = tracker.state["phase"] as? String == "idle" && !tracker.web.isLoading && !tracker.updates.busy ? calm + 1 : 0
            }
            tracker.web.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { outcome in
                var answer: [String: Any] = ["state": tracker.state, "card": tracker.updates.card.said]
                if let window = tracker.window, window.isVisible { answer["window"] = "\(NSStringFromRect(window.frame)), alpha \(window.alphaValue)" }
                switch outcome {
                case .success(let value): answer["result"] = value
                case .failure(let error): answer["failed"] = String(describing: error)
                }
                let data = (try? JSONSerialization.data(withJSONObject: answer, options: [.prettyPrinted, .sortedKeys])) ?? Data(String(describing: answer).utf8)
                try? data.write(to: folder.appendingPathComponent("result.json"))
                NSApp.terminate(nil)
            }
        }
    }

    /// What the page saves lands next to the script.
    static func save(_ data: Data, _ name: String) -> String {
        do { try data.write(to: folder.appendingPathComponent(name)); return name } catch { return "not saved: \(error.localizedDescription)" }
    }

    /// Which view a click lands on, that many points from the top left of the page. In the page's own top bar it has to be the page.
    @MainActor static func hit(_ tracker: Tracker, _ x: Double, _ y: Double) -> String {
        guard let frame = tracker.web.superview else { return "no window" }
        let inWindow = tracker.web.convert(NSPoint(x: x, y: tracker.web.isFlipped ? y : tracker.web.bounds.height - y), to: nil)
        guard let view = frame.hitTest(frame.superview?.convert(inWindow, from: nil) ?? inWindow) else { return "nothing" }
        return view.isDescendant(of: tracker.web) ? "page" : String(describing: type(of: view))
    }

    @MainActor static func shot(_ tracker: Tracker, _ name: String, _ done: @escaping (String) -> Void) {
        func write(_ image: CGImage?, _ file: String) -> String {
            guard let image = image, let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else { return "none" }
            try? png.write(to: folder.appendingPathComponent(file))
            return "\(image.width)x\(image.height)"
        }
        let whole = write(CGWindowListCreateImage(.null, .optionIncludingWindow, CGWindowID(tracker.window.windowNumber), [.boundsIgnoreFraming, .bestResolution]), name + ".png")
        tracker.web.takeSnapshot(with: nil) { image, _ in
            done("window \(whole), page \(write(image?.cgImage(forProposedRect: nil, context: nil, hints: nil), name + "-page.png"))")
        }
    }
}
