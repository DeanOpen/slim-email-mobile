import UIKit
import WebKit

/// A swipe in from the left edge goes back one step, as in every iPhone app. The
/// page knows what is on top: see `src/input/useBackButton.ts`.
final class BackSwipe: NSObject, UIGestureRecognizerDelegate {
  private weak var page: WKWebView?
  private let feedback = UIImpactFeedbackGenerator(style: .light)
  private var ready = false

  init(_ page: WKWebView) {
    self.page = page
    super.init()
    let swipe = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(swiped))
    swipe.edges = .left
    swipe.delegate = self
    page.addGestureRecognizer(swipe)
    // Rows slide sideways too: near the edge, going back comes first.
    page.scrollView.panGestureRecognizer.require(toFail: swipe)
  }

  @objc private func swiped(_ swipe: UIScreenEdgePanGestureRecognizer) {
    guard let page = page else { return }
    let far = swipe.translation(in: page).x
    switch swipe.state {
    case .began:
      ready = false
      feedback.prepare()
    case .changed:
      // One tick where letting go starts to count.
      if (far > 70) != ready {
        ready = far > 70
        if ready { feedback.impactOccurred() }
      }
    case .ended:
      if ready || (far > 24 && swipe.velocity(in: page).x > 500) {
        page.evaluateJavaScript("!!window.slimBack && window.slimBack()", completionHandler: nil)
      }
    default: break
    }
  }

  func gestureRecognizer(_ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
    true
  }
}
