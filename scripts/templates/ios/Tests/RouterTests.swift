import Foundation
import XCTest
@testable import MarkitNativeProbe

final class RouterTests: XCTestCase {
    private var root: URL!
    private var router = FeriaStaticRouter()

    override func setUpWithError() throws {
        root = FileManager.default.temporaryDirectory
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        for relative in ["index.html", "404.html", "markets/index.html",
                         "markets/detail/index.html", "products/detail/index.html",
                         "_next/static/app.js", "markets/__next.markets.txt"] {
            let file = root.appendingPathComponent(relative)
            try FileManager.default.createDirectory(at: file.deletingLastPathComponent(),
                                                    withIntermediateDirectories: true)
            try Data(relative.utf8).write(to: file)
        }
        router.basePath = root.path
    }

    override func tearDownWithError() throws {
        if let root, FileManager.default.fileExists(atPath: root.path) {
            try FileManager.default.removeItem(at: root)
        }
    }

    private func check(_ path: String, _ expected: String, file: StaticString = #filePath, line: UInt = #line) {
        let resolved = router.route(for: path)
        XCTAssertEqual(resolved, root.appendingPathComponent(expected).standardizedFileURL.path, file: file, line: line)
        XCTAssertEqual(try String(contentsOfFile: resolved, encoding: .utf8), expected, file: file, line: line)
    }

    func testColdLaunchAndDetailPages() {
        check("/", "index.html")
        check("/markets", "markets/index.html")
        check("/markets/", "markets/index.html")
        check("/markets/detail/", "markets/detail/index.html")
        check("/products/detail", "products/detail/index.html")
    }

    func testStaticResources() {
        check("/_next/static/app.js", "_next/static/app.js")
        check("/markets/__next.markets.txt", "markets/__next.markets.txt")
    }

    func testUnknownRouteNeverServesHome() {
        check("/missing/", "404.html")
        check("/api/health", "404.html")
        check("/markets/../", "404.html")
    }
}
