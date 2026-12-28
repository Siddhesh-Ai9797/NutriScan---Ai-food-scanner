import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

/// iOS 27 closes apps that open their window without a scene. Info.plist names this class.
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = MainViewController()
        window.makeKeyAndVisible()
        self.window = window
    }
}

/// Shows the live Platewink app full screen, so a change to the website reaches every phone without a new download.
final class MainViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private let host = Bundle.main.object(forInfoDictionaryKey: "SiteHost") as! String
    private var webView: WKWebView!
    private let offline = UIStackView()
    private var loaded = false

    override var preferredStatusBarStyle: UIStatusBarStyle { darkPage ? .lightContent : .darkContent }
    private var darkPage = false { didSet { setNeedsStatusBarAppearanceUpdate() } }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Background")

        let configuration = WKWebViewConfiguration()
        // The website looks for this name, so it never offers a card payment inside the iPhone app.
        configuration.applicationNameForUserAgent = "PlatewinkiOS/1.0"
        configuration.userContentController.add(self, name: "pageColor")
        configuration.userContentController.addUserScript(WKUserScript(
            source: Self.sendPageColor, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.alpha = 0
        webView.allowsBackForwardNavigationGestures = true
        pin(webView)

        buildOfflineScreen()
        load()
    }

    // The page colour changes with the time of day. The top and bottom of the screen follow it.
    private static let sendPageColor = """
        const send = () => {
          const rgb = (getComputedStyle(document.body).backgroundColor.match(/[0-9.]+/g) || []).map(Number);
          if (rgb.length === 3) webkit.messageHandlers.pageColor.postMessage(rgb);
        };
        send();
        addEventListener('load', send);
        new MutationObserver(send).observe(document.documentElement, { attributes: true, attributeFilter: ['data-day'] });
        """

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.securityOrigin.host == host,
              let rgb = message.body as? [Double], rgb.count == 3 else { return }
        view.backgroundColor = UIColor(red: rgb[0] / 255, green: rgb[1] / 255, blue: rgb[2] / 255, alpha: 1)
        darkPage = rgb.reduce(0, +) / 3 < 128
    }

    private func pin(_ child: UIView) {
        child.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(child)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            child.topAnchor.constraint(equalTo: safe.topAnchor),
            child.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            child.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            child.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
    }

    private func buildOfflineScreen() {
        let label = UILabel()
        label.text = "Platewink needs the internet.\nCheck your connection and try again."
        label.numberOfLines = 0
        label.textAlignment = .center
        label.font = .preferredFont(forTextStyle: .title3)
        label.textColor = UIColor(red: 0.2, green: 0.15, blue: 0.04, alpha: 1)

        var style = UIButton.Configuration.filled()
        style.title = "Try again"
        style.cornerStyle = .capsule
        style.buttonSize = .large
        style.baseBackgroundColor = label.textColor
        let button = UIButton(configuration: style, primaryAction: UIAction { [weak self] _ in self?.load() })

        offline.axis = .vertical
        offline.spacing = 24
        offline.alignment = .center
        offline.isHidden = true
        offline.addArrangedSubview(label)
        offline.addArrangedSubview(button)
        offline.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(offline)
        NSLayoutConstraint.activate([
            offline.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            offline.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 32),
            offline.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -32),
        ])
    }

    private func load() {
        offline.isHidden = true
        webView.load(URLRequest(url: URL(string: "https://\(host)/")!))
    }

    // MARK: Loading

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
        UIView.animate(withDuration: 0.25) { webView.alpha = 1 }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        if loaded { return }   // Keep the page that is already open.
        view.backgroundColor = UIColor(named: "Background")
        darkPage = false
        offline.isHidden = false
    }

    // iOS stops the page when the phone is low on memory. Open it again instead of showing a blank screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // MARK: Links

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, action.targetFrame?.isMainFrame != false else { return decisionHandler(.allow) }
        if url.host == host || url.scheme == "about" || url.scheme == "blob" { return decisionHandler(.allow) }
        // Email links and other websites open in their own app.
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }
}
