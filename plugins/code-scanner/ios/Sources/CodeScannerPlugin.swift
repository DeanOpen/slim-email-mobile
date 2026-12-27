import AVFoundation
import SwiftRs
import Tauri
import UIKit
import WebKit

struct ScanArgs: Decodable {
  let hint: String
  let close: String
  let light: String
}

class CodeScannerPlugin: Plugin {
  @objc public func camera(_ invoke: Invoke) {
    guard Self.device != nil else { return invoke.resolve(["state": "none"]) }
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized: invoke.resolve(["state": "allowed"])
    case .notDetermined: invoke.resolve(["state": "ask"])
    default: invoke.resolve(["state": "denied"])
    }
  }

  @objc public func scan(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ScanArgs.self)
    AVCaptureDevice.requestAccess(for: .video) { allowed in
      DispatchQueue.main.async {
        guard allowed else { return invoke.resolve(["end": "denied"]) }
        guard let device = Self.device, let top = self.manager.viewController else { return invoke.resolve(["end": "none"]) }
        let scanner = ScannerController(device: device, words: args) { end, text in
          invoke.resolve(["end": end, "text": text ?? ""])
        }
        scanner.modalPresentationStyle = .fullScreen
        top.present(scanner, animated: true)
      }
    }
  }

  @objc public func settings(_ invoke: Invoke) {
    DispatchQueue.main.async {
      if let page = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(page) }
      invoke.resolve()
    }
  }

  static var device: AVCaptureDevice? {
    AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) ?? AVCaptureDevice.default(for: .video)
  }
}

/// The camera with a window to hold a code in. Closes by itself with what it read.
final class ScannerController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
  private let session = AVCaptureSession()
  private let queue = DispatchQueue(label: "email.slim.codescanner")
  private let device: AVCaptureDevice
  private let words: ScanArgs
  private var done: ((String, String?) -> Void)?
  private lazy var picture = AVCaptureVideoPreviewLayer(session: session)
  private let shade = CAShapeLayer()
  private let edge = CAShapeLayer()
  private var turns: NSKeyValueObservation?
  private var level: AnyObject?

  init(device: AVCaptureDevice, words: ScanArgs, done: @escaping (String, String?) -> Void) {
    self.device = device
    self.words = words
    self.done = done
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) { fatalError("not used") }

  override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .all }
  override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    let output = AVCaptureMetadataOutput()
    guard let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input), session.canAddOutput(output) else {
      return DispatchQueue.main.async { self.end("none") }
    }
    session.addInput(input)
    session.addOutput(output)
    output.setMetadataObjectsDelegate(self, queue: .main)
    output.metadataObjectTypes = [.qr]

    picture.videoGravity = .resizeAspectFill
    view.layer.addSublayer(picture)
    shade.fillRule = .evenOdd
    shade.fillColor = UIColor.black.withAlphaComponent(0.6).cgColor
    edge.fillColor = nil
    edge.strokeColor = UIColor.white.cgColor
    edge.lineWidth = 3
    view.layer.addSublayer(shade)
    view.layer.addSublayer(edge)
    addControls()
    followTurns()
    queue.async { [session] in session.startRunning() }
  }

  /// The system works out which way is up, for every way the device is held and for both screens of a folding one.
  private func followTurns() {
    if #available(iOS 17.0, *) {
      let coordinator = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: picture)
      level = coordinator
      turns = coordinator.observe(\.videoRotationAngleForHorizonLevelPreview, options: [.initial, .new]) { [weak self] now, _ in
        DispatchQueue.main.async {
          let angle = now.videoRotationAngleForHorizonLevelPreview
          guard let connection = self?.picture.connection, connection.isVideoRotationAngleSupported(angle) else { return }
          connection.videoRotationAngle = angle
        }
      }
    }
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    let area = view.bounds
    picture.frame = area
    let side = min(min(area.width, area.height) * 0.62, 320)
    let box = CGRect(x: area.midX - side / 2, y: area.midY - side / 2, width: side, height: side)
    let hole = UIBezierPath(roundedRect: box, cornerRadius: 28)
    let all = UIBezierPath(rect: area)
    all.append(hole)
    shade.path = all.cgPath
    edge.path = hole.cgPath
    CATransaction.commit()
  }

  func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
    guard done != nil, let text = objects.lazy.compactMap({ ($0 as? AVMetadataMachineReadableCodeObject)?.stringValue }).first else { return }
    UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    end("read", text)
  }

  private func end(_ why: String, _ text: String? = nil) {
    guard let done = done else { return }
    self.done = nil
    turns = nil
    queue.async { [session] in session.stopRunning() }
    dismiss(animated: true) { done(why, text) }
  }

  private func addControls() {
    let close = round("xmark", words.close) { [weak self] _ in self?.end("closed") }
    let light = round("bolt.fill", words.light) { [weak self] action in
      guard let device = self?.device, (try? device.lockForConfiguration()) != nil else { return }
      device.torchMode = device.torchMode == .on ? .off : .on
      device.unlockForConfiguration()
      (action.sender as? UIButton)?.configuration?.baseBackgroundColor = device.torchMode == .on ? UIColor(red: 0.43, green: 0.29, blue: 0.85, alpha: 1) : UIColor.black.withAlphaComponent(0.5)
    }
    light.isHidden = !device.hasTorch
    let hint = UILabel()
    hint.text = words.hint
    hint.textColor = .white
    hint.font = .preferredFont(forTextStyle: .body)
    hint.adjustsFontForContentSizeCategory = true
    hint.numberOfLines = 0
    hint.textAlignment = .center
    let safe = view.safeAreaLayoutGuide
    for item in [close, light, hint] {
      item.translatesAutoresizingMaskIntoConstraints = false
      view.addSubview(item)
    }
    NSLayoutConstraint.activate([
      close.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8),
      close.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 12),
      light.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8),
      light.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -12),
      hint.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -20),
      hint.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
      hint.widthAnchor.constraint(lessThanOrEqualToConstant: 420),
      hint.leadingAnchor.constraint(greaterThanOrEqualTo: safe.leadingAnchor, constant: 24),
    ])
  }

  private func round(_ symbol: String, _ label: String, _ tap: @escaping UIActionHandler) -> UIButton {
    var look = UIButton.Configuration.filled()
    look.image = UIImage(systemName: symbol)
    look.cornerStyle = .capsule
    look.baseBackgroundColor = UIColor.black.withAlphaComponent(0.5)
    look.baseForegroundColor = .white
    let button = UIButton(configuration: look, primaryAction: UIAction(handler: tap))
    button.accessibilityLabel = label
    button.widthAnchor.constraint(equalToConstant: 48).isActive = true
    button.heightAnchor.constraint(equalToConstant: 48).isActive = true
    return button
  }
}

@_cdecl("init_plugin_code_scanner")
func initPlugin() -> Plugin {
  CodeScannerPlugin()
}
