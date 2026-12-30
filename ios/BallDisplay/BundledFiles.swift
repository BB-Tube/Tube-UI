import Foundation
import WebKit

/// Serves the simulator from the app itself, so it works with no network.
final class BundledFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "balldisplay"
    static let start = URL(string: "balldisplay://app/index.html")!
    private static let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url,
              let type = Self.types[url.pathExtension],
              let file = Bundle.main.url(forResource: url.deletingPathExtension().lastPathComponent, withExtension: url.pathExtension),
              var data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        if url.pathExtension == "html", let page = String(data: data, encoding: .utf8) {
            // the web font is the page's only outside request: leave it out, the system font takes over
            data = Data(page.components(separatedBy: "\n").filter { !$0.contains("fonts.googleapis.com") }.joined(separator: "\n").utf8)
        }
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-store"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {} // answered at once, so there is never anything to stop
}
