import SwiftUI
import UIKit
import WebKit

/// Shows the simulator (the files in ../simulator, bundled with the app) and gives it the native features it needs.
struct SimulatorView: UIViewRepresentable {
    func makeCoordinator() -> NativeBridge { NativeBridge() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundledFiles(), forURLScheme: BundledFiles.scheme)
        config.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "native")
        if let url = Bundle.main.url(forResource: "bridge", withExtension: "js"),
           let source = try? String(contentsOf: url, encoding: .utf8) {
            config.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }

        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = UIColor(red: 0x16 / 255, green: 0x17 / 255, blue: 0x1C / 255, alpha: 1)
        view.scrollView.contentInsetAdjustmentBehavior = .never // the page handles the safe areas itself
        #if DEBUG
        view.isInspectable = true // Safari on the Mac: Develop > your iPhone
        #endif
        view.load(URLRequest(url: BundledFiles.start))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}
}

/// Answers the page's messages (see bridge.js). The link to the real display will go here too.
final class NativeBridge: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard let body = message.body as? [String: String] else { return (nil, "Unexpected message") }
        switch body["type"] {
        case "copy":
            UIPasteboard.general.string = body["text"] ?? ""
            return (true, nil)
        case "save":
            guard let name = body["name"], let data = Data(base64Encoded: body["data"] ?? "") else { return (nil, "Nothing to save") }
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            let file = folder.appendingPathComponent((name as NSString).lastPathComponent)
            defer { try? FileManager.default.removeItem(at: folder) }
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                try data.write(to: file)
            } catch {
                return (nil, error.localizedDescription)
            }
            await share(file, from: message.webView)
            return (true, nil)
        default:
            return (nil, "Unknown message")
        }
    }

    /// Opens the share sheet (Save to Files, AirDrop, Mail) and returns when it closes.
    @MainActor private func share(_ file: URL, from view: UIView?) async {
        guard let view, let presenter = view.window?.rootViewController else { return }
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = view // iPad
            sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            var finished = false
            sheet.completionWithItemsHandler = { activity, completed, _, _ in
                // cancelling one destination leaves the sheet open; it closes with no activity or a completed one
                guard !finished, completed || activity == nil else { return }
                finished = true
                done.resume()
            }
            presenter.present(sheet, animated: true)
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.load(URLRequest(url: BundledFiles.start)) // iOS can stop the page to free memory while the app is in the background
    }
}
