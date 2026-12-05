// Where the app leaves the garden frames for the widget: a shared "App Group" folder.
// Sideloading tools may rename the group, so its name is looked up on the phone.
import Foundation

enum Frames {
    static let defaultGroup = "group.io.github.sktkd.habitgarden"

    static var folder: URL? {
        var names = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String] ?? []
        names += provisionedGroups()
        names.append(defaultGroup)
        for name in names {
            if let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: name) {
                return url.appendingPathComponent("frames", isDirectory: true)
            }
        }
        return nil
    }

    private static func provisionedGroups() -> [String] {
        let file = Bundle.main.bundleURL.appendingPathComponent("embedded.mobileprovision")
        guard let data = try? Data(contentsOf: file),
              let start = data.range(of: Data("<?xml".utf8)),
              let end = data.range(of: Data("</plist>".utf8)),
              start.lowerBound < end.upperBound,
              let plist = try? PropertyListSerialization.propertyList(
                from: data.subdata(in: start.lowerBound..<end.upperBound), options: [], format: nil),
              let root = plist as? [String: Any],
              let rights = root["Entitlements"] as? [String: Any]
        else { return [] }
        return rights["com.apple.security.application-groups"] as? [String] ?? []
    }

    static func save(_ pictures: [Data], size: String) -> Bool {
        guard ["small", "medium", "large"].contains(size), let folder = folder else { return false }
        let target = folder.appendingPathComponent(size, isDirectory: true)
        let fresh = folder.appendingPathComponent(size + ".new", isDirectory: true)
        let files = FileManager.default
        do {
            try? files.removeItem(at: fresh)
            try files.createDirectory(at: fresh, withIntermediateDirectories: true)
            for (index, picture) in pictures.enumerated() {
                try picture.write(to: fresh.appendingPathComponent(String(format: "%02d.png", index)))
            }
            try? files.removeItem(at: target)
            try files.moveItem(at: fresh, to: target)
            return true
        } catch {
            return false
        }
    }

    static func load(size: String) -> [Data] {
        guard let target = folder?.appendingPathComponent(size, isDirectory: true),
              let names = try? FileManager.default.contentsOfDirectory(atPath: target.path)
        else { return [] }
        return names.sorted().compactMap { try? Data(contentsOf: target.appendingPathComponent($0)) }
    }

    static func clear() {
        if let folder = folder { try? FileManager.default.removeItem(at: folder) }
    }
}
