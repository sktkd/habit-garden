// HabitGarden for iPhone. made by skat3kid
// The app is your web garden. Whenever the garden changes, the page draws a short loop
// of it and hands it over for the home screen widget.
import SwiftUI
import UIKit
import WebKit
import WidgetKit

private let home = URL(string: "https://sktkd.github.io/habit-garden/")!

@main
struct HabitGardenApp: App {
    @State private var trouble = false

    var body: some Scene {
        WindowGroup {
            Garden(trouble: $trouble)
                .ignoresSafeArea()
                .preferredColorScheme(.light)
                .alert("The widget can’t see your garden", isPresented: $trouble) {
                    Button("OK") {}
                } message: {
                    Text("The shared folder (App Group) is missing. Install again with Sideloadly and keep app extensions.")
                }
        }
    }
}

struct Garden: UIViewRepresentable {
    @Binding var trouble: Bool

    func makeCoordinator() -> Keeper { Keeper(trouble: $trouble) }

    func makeUIView(context: Context) -> WKWebView {
        let setup = WKWebViewConfiguration()
        setup.userContentController.addUserScript(WKUserScript(
            source: "window.HABIT_WIDGET=" + sizes(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        setup.userContentController.add(context.coordinator, name: "garden")
        let web = WKWebView(frame: .zero, configuration: setup)
        web.navigationDelegate = context.coordinator
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.load(URLRequest(url: home, cachePolicy: .reloadRevalidatingCacheData))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}

    /// Widget sizes in screen pixels, by screen height.
    private func sizes() -> String {
        let screen = UIScreen.main.nativeBounds.size
        let wide = Int(min(screen.width, screen.height)), tall = Int(max(screen.width, screen.height))
        let known: [Int: (Int, Int, Int)] = [
            2532: (474, 1014, 1062), 2556: (474, 1017, 1062), 2622: (486, 1032, 1098),
            2796: (510, 1092, 1146), 2868: (510, 1092, 1146)]
        let (small, medium, large) = known[tall] ?? (wide * 41 / 100, wide * 87 / 100, wide * 91 / 100)
        return "{small:{w:\(small),h:\(small)},medium:{w:\(medium),h:\(small)},large:{w:\(medium),h:\(large)}}"
    }

    final class Keeper: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        @Binding var trouble: Bool
        private var warned = false

        init(trouble: Binding<Bool>) { _trouble = trouble }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.securityOrigin.host == home.host,
                  let body = message.body as? [String: Any] else { return }
            if body["clear"] as? Bool == true {
                Frames.clear()
            } else if let size = body["size"] as? String, let frames = body["frames"] as? [String] {
                if !Frames.save(frames.compactMap { Data(base64Encoded: $0) }, size: size), !warned {
                    warned = true
                    trouble = true
                }
            }
            WidgetCenter.shared.reloadAllTimelines()
        }

        /// Only the garden opens inside the app. Other links go to Safari.
        func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard action.targetFrame?.isMainFrame ?? true, let url = action.request.url else {
                return decisionHandler(.allow)
            }
            if url.host == home.host { return decisionHandler(.allow) }
            if url.scheme == "https" { UIApplication.shared.open(url) }
            decisionHandler(.cancel)
        }
    }
}
