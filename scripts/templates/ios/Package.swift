// swift-tools-version: 5.9
import PackageDescription

// Isolated compile/test harness. The app generator uses only FeriaBridgeViewController.swift.
let package = Package(
    name: "MarkitNativeProbe",
    platforms: [.iOS("16.4")],
    products: [.library(name: "MarkitNativeProbe", targets: ["MarkitNativeProbe"])],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", exact: "8.5.3"),
        .package(path: "../../../plugins/feria-auth-storage"),
        .package(path: "../../../plugins/feria-file-preview"),
        .package(path: "../../../plugins/stallight-purchases")
    ],
    targets: [
        .target(
            name: "MarkitNativeProbe",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "FeriaCapacitorAuthStorage", package: "feria-auth-storage"),
                .product(name: "FeriaCapacitorFilePreview", package: "feria-file-preview"),
                .product(name: "StallightPurchases", package: "stallight-purchases")
            ],
            path: ".",
            exclude: ["Tests"],
            sources: ["FeriaBridgeViewController.swift"]
        ),
        .testTarget(name: "MarkitNativeProbeTests", dependencies: ["MarkitNativeProbe"], path: "Tests")
    ]
)
