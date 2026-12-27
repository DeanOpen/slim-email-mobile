import SwiftRs
import Tauri
import UIKit
import WebKit

struct Size: Encodable, Equatable {
  let width: Double
  let height: Double

  init(_ size: CGSize) {
    width = Double(size.width)
    height = Double(size.height)
  }
}

struct Box: Encodable, Equatable {
  let x: Double
  let y: Double
  let width: Double
  let height: Double

  init(_ rect: CGRect) {
    x = Double(rect.minX)
    y = Double(rect.minY)
    width = Double(rect.width)
    height = Double(rect.height)
  }
}

struct FoldFact: Encodable, Equatable {
  let vertical: Bool
  let half: Bool
  let separating: Bool
  let covers: Bool
  let x: Double
  let y: Double
  let width: Double
  let height: Double
}

/// The same facts the Android side sends. `src/layout/screen.ts` decides what they mean.
struct Facts: Encodable, Equatable {
  var seq = 0
  var ready = false
  var folds: [FoldFact] = []
  var taken: [Box] = []
  /// The edge the system puts bars along, "left" or "right". Nil: they go across, as everywhere else.
  var bars: String?
  var hinge = false
  /// Only a hinge that says it is closed or open tells the screens apart. Nil means it can't.
  var closed: Bool?
  var builtIn = true
  var view = Size(.zero)
  var window = Size(.zero)
  var screen = Size(.zero)
}

/// Lies over the page without taking touches. The system runs `updateConstraints`
/// again whenever a region that was read there changes.
final class FoldWatcher: UIView {
  var onChange: (() -> Void)?
  private(set) var folds: [FoldFact] = []
  /// Where the camera, the clock and the like sit. They take a corner, while the safe area gives up the whole edge.
  private(set) var taken: [Box] = []
  private(set) var bars: String?

  override func updateConstraints() {
    super.updateConstraints()
    if #available(iOS 27.1, *) {
      // Inactive ones too: the fold of a flat screen is where the panes meet.
      folds = reservedRegions(kind: .division, options: .includeInactive).map { region in
        FoldFact(
          vertical: region.frame.height > region.frame.width,
          half: region.isActive,
          separating: region.isActive,
          covers: false,
          x: Double(region.frame.minX),
          y: Double(region.frame.minY),
          width: Double(region.frame.width),
          height: Double(region.frame.height))
      }
      taken = reservedRegions(kind: .occlusion).map { Box($0.frame) }
      let leftToRight = effectiveUserInterfaceLayoutDirection == .leftToRight
      switch traitCollection.verticalBarEdge {
      case .leading: bars = leftToRight ? "left" : "right"
      case .trailing: bars = leftToRight ? "right" : "left"
      default: bars = nil
      }
    }
    onChange?()
  }

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    setNeedsUpdateConstraints()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    setNeedsUpdateConstraints()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    setNeedsUpdateConstraints()
  }
}

class WindowFoldPlugin: Plugin {
  private let watcher = FoldWatcher()
  private var backSwipe: BackSwipe?
  private var last = Facts()
  private var hinge = false
  private var closed: Bool?

  @objc public override func load(webview: WKWebView) {
    watcher.frame = webview.bounds
    watcher.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    watcher.isUserInteractionEnabled = false
    watcher.isAccessibilityElement = false
    watcher.backgroundColor = .clear
    watcher.onChange = { [weak self] in self?.report() }
    webview.addSubview(watcher)
    backSwipe = BackSwipe(webview)

    if #available(iOS 27.1, *) {
      // Which screen is on, nothing else. Where the panes go comes from the regions.
      watcher.addInteraction(UIHingeInteraction { [weak self] _, update in
        guard let self = self else { return }
        self.hinge = update.hinge != nil
        switch update.hinge?.status {
        case .closed: self.closed = true
        case .partiallyOpen, .fullyOpen: self.closed = false
        default: self.closed = nil
        }
        self.watcher.setNeedsUpdateConstraints()
        self.report()
      })
    }
    watcher.setNeedsUpdateConstraints()
  }

  @objc public func current(_ invoke: Invoke) {
    DispatchQueue.main.async {
      self.report()
      invoke.resolve(self.last)
    }
  }

  /// Every state gets a number, so the web side can drop one that arrives late.
  private func report() {
    var now = Facts()
    let window = watcher.window
    now.seq = last.seq
    now.ready = window != nil
    now.folds = watcher.folds
    now.taken = watcher.taken
    now.bars = watcher.bars
    now.hinge = hinge
    now.closed = closed
    now.builtIn = window == nil || window?.screen === UIScreen.main
    now.view = Size(watcher.bounds.size)
    now.window = Size(window?.bounds.size ?? .zero)
    now.screen = Size(window?.screen.bounds.size ?? .zero)
    if now == last { return }
    now.seq += 1
    last = now
    #if DEBUG
    NSLog("window-fold %@ safe %@", String(describing: now), NSCoder.string(for: watcher.safeAreaInsets))
    #endif
    try? trigger("change", data: now)
  }
}

@_cdecl("init_plugin_window_fold")
func initPlugin() -> Plugin {
  return WindowFoldPlugin()
}
