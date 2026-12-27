// swift-tools-version:5.5

import PackageDescription

let package = Package(
  name: "tauri-plugin-window-fold",
  platforms: [
    .macOS(.v10_13),
    .iOS(.v14),
  ],
  products: [
    .library(
      name: "tauri-plugin-window-fold",
      type: .static,
      targets: ["tauri-plugin-window-fold"])
  ],
  dependencies: [
    .package(name: "Tauri", path: "../.tauri/tauri-api")
  ],
  targets: [
    .target(
      name: "tauri-plugin-window-fold",
      dependencies: [
        .byName(name: "Tauri")
      ],
      path: "Sources")
  ]
)
