// Only in the test build (mac/build.sh --test). It opens the app as usual, waits until the app has looked for new PFF files, runs the script in
// $TRACKER_TEST inside the page (such as mac/selftest.js), writes what the script returns to result.json next to it, and quits. Files that the
// page saves land there too, without a panel. The script can call window.webkit.messageHandlers.tracker.postMessage({cmd: 'shot', name}) for a
// picture of the window (name.png) and one of the page alone (name-page.png), {cmd: 'hit', x, y} to learn which view a click there would
// reach, and {cmd: 'card', title, text, share, button} to see the card about a new version (without a title it goes away). Script errors on the
// page are collected in window.__errors.
import AppKit
import WebKit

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

    @MainActor static func run(_ tracker: Tracker) {
        guard !started, let script = try? String(contentsOf: file, encoding: .utf8) else { return }
        started = true
        Task { @MainActor in
            var calm = 0          // half seconds with nothing going on; the page loads again when data moves in
            let enough = ProcessInfo.processInfo.environment["TRACKER_RELEASES"] == nil ? 4 : 1
            while calm < enough, ProcessInfo.processInfo.environment["TRACKER_TEST_NOW"] == nil {      // set it to see the first start itself
                try? await Task.sleep(nanoseconds: 500_000_000)
                calm = tracker.state["phase"] as? String == "idle" && !tracker.web.isLoading && !tracker.updates.busy ? calm + 1 : 0
            }
            tracker.web.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { outcome in
                var answer: [String: Any] = ["state": tracker.state, "card": tracker.updates.card.said]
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
