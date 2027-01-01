// Run locally on macOS. Never put a token in arguments, logs, or the browser.
import AppKit
import Security

guard CommandLine.arguments.count == 3 else { exit(1) }
let action = CommandLine.arguments[1]
let site = CommandLine.arguments[2]
let key: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "OfferFlow Web Analytics",
    kSecAttrAccount as String: site
]

switch action {
case "read":
    guard isatty(STDOUT_FILENO) == 0 else { exit(1) }
    var query = key
    query[kSecReturnData as String] = true
    var item: CFTypeRef?
    let result = SecItemCopyMatching(query as CFDictionary, &item)
    if result == errSecItemNotFound { exit(3) }
    guard result == errSecSuccess, let bytes = item as? Data else { exit(4) }
    FileHandle.standardOutput.write(bytes)
case "save":
    let bytes = FileHandle.standardInput.readDataToEndOfFile()
    guard !bytes.isEmpty, bytes.count < 512 else { exit(1) }
    let update = [kSecValueData as String: bytes]
    var result = SecItemUpdate(key as CFDictionary, update as CFDictionary)
    if result == errSecItemNotFound {
        var record = key
        record[kSecValueData as String] = bytes
        record[kSecAttrLabel as String] = "OfferFlow Web Analytics (\(site))"
        record[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        result = SecItemAdd(record as CFDictionary, nil)
    }
    guard result == errSecSuccess else { exit(4) }
case "prompt":
    guard isatty(STDOUT_FILENO) == 0 else { exit(1) }
    let app = NSApplication.shared
    app.setActivationPolicy(.regular)
    app.finishLaunching()
    let dialog = NSAlert()
    dialog.messageText = "连接 OfferBloom 网站访问统计"
    dialog.informativeText = "站点  \(site)\n请粘贴 Cloudflare 的 Account Analytics 只读令牌。验证后将存入这台 Mac 的登录钥匙串。"
    let field = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 340, height: 26))
    field.placeholderString = "Cloudflare API Token"
    dialog.accessoryView = field
    dialog.addButton(withTitle: "验证并保存")
    dialog.addButton(withTitle: "取消").keyEquivalent = "\u{1b}"
    let menu = NSMenu()
    let editMenu = NSMenu(title: "Edit")
    editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    menu.addItem(withTitle: "Edit", action: nil, keyEquivalent: "").submenu = editMenu
    app.mainMenu = menu
    dialog.window.initialFirstResponder = field
    app.activate(ignoringOtherApps: true)
    guard dialog.runModal() == .alertFirstButtonReturn else { exit(2) }
    let token = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !token.isEmpty else { exit(2) }
    FileHandle.standardOutput.write(Data(token.utf8))
default: exit(1)
}
