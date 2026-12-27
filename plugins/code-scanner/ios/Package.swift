// swift-tools-version:5.5

import PackageDescription

let package = Package(
  name: "tauri-plugin-code-scanner",
  platforms: [
    .macOS(.v10_13),
    .iOS(.v14),
  ],
  products: [
    .library(
      name: "tauri-plugin-code-scanner",
      type: .static,
      targets: ["tauri-plugin-code-scanner"])
  ],
  dependencies: [
    .package(name: "Tauri", path: "../.tauri/tauri-api")
  ],
  targets: [
    .target(
      name: "tauri-plugin-code-scanner",
      dependencies: [
        .byName(name: "Tauri")
      ],
      path: "Sources")
  ]
)
