// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "OpenBackstageCore",
    platforms: [
        .iOS(.v17),
        .tvOS(.v17),
        .macOS(.v13),
    ],
    products: [
        .library(name: "OpenBackstageCore", targets: ["OpenBackstageCore"]),
    ],
    targets: [
        .target(name: "OpenBackstageCore"),
        .testTarget(name: "OpenBackstageCoreTests", dependencies: ["OpenBackstageCore"]),
    ]
)
