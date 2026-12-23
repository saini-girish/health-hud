import AppKit
import CoreBluetooth
import WebKit
import UniformTypeIdentifiers

// macOS desktop companion for the ESP32 Health HUD.
// Continuous UI/heartbeat rendering runs in WKWebView; sensor acquisition is native.
@main
final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var statusItem: NSStatusItem!
    private var pinMenuItem: NSMenuItem!
    private let normalWindowStyle: NSWindow.StyleMask = [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView]
    private var webView: WKWebView!
    private var heartMonitor: HeartMonitor!
    private var tick: Timer?
    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 4
        config.timeoutIntervalForResource = 5
        return URLSession(configuration: config)
    }()
    private var remoteBase = UserDefaults.standard.string(forKey: "remoteBase") ?? ""
    private var remoteReading: Reading?
    private var remoteCheckInFlight = false
    private var lastRemoteRequest = Date.distantPast
    private var desktopMode = (UserDefaults.standard.object(forKey: "wallpaperPinnedV012") as? Bool) ?? true
    private var pageReady = false
    // Battery Saver is the default: a lower canvas frame rate does NOT lower BLE sampling.
    private var performanceMode = UserDefaults.standard.string(forKey: "hudPerformanceMode") ?? "eco"
    private var performanceMenuItems: [String: NSMenuItem] = [:]
    private var lastPublishedSignature: String?
    private var screenAwake = true
    // Injury exports stay on this Mac. Never sent to the ESP32 or remote health API.
    private var importedInjuryJSON: Data?
    private var importMenuItem: NSMenuItem!

    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        app.run()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        configureMenu()
        loadStoredInjuries()
        let content = WKWebViewConfiguration()
        content.preferences.javaScriptCanOpenWindowsAutomatically = false
        content.userContentController.add(self, name: "healthBridge")
        // The included anatomical images and heart frame atlas are bundled locally.
        webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 730, height: 424), configuration: content)
        webView.navigationDelegate = self
        // The bundled HTML supplies the opaque HUD background.
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 730, height: 424),
                          styleMask: normalWindowStyle,
                          backing: .buffered, defer: false)
        window.title = "Health HUD · Desktop"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.backgroundColor = NSColor(calibratedRed: 0.008, green: 0.02, blue: 0.055, alpha: 1)
        window.isMovableByWindowBackground = true
        window.minSize = NSSize(width: 590, height: 350)
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.contentView = webView
        // Restore the last user-selected position or start near the desktop's right edge.
        if let saved = UserDefaults.standard.string(forKey: "healthHUDWindowFrameV012") {
            window.setFrame(NSRectFromString(saved), display: false)
        } else if let desktop = NSScreen.main?.visibleFrame {
            window.setFrameOrigin(NSPoint(x: desktop.maxX - window.frame.width - 24,
                                          y: desktop.maxY - window.frame.height - 24))
        } else {
            window.center()
        }
        window.delegate = self
        configureStatusItem()
        setDesktopMode(desktopMode)

        if let file = Bundle.main.url(forResource: "widget", withExtension: "html", subdirectory: "Web"),
           let folder = Bundle.main.url(forResource: "Web", withExtension: nil) {
            webView.loadFileURL(file, allowingReadAccessTo: folder)
        }
        heartMonitor = HeartMonitor()
        heartMonitor.onStateChange = { [weak self] in self?.publish() }
        // No high-frequency timer: readings arrive asynchronously from CoreBluetooth.
        tick = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { [weak self] _ in
            self?.pollRemoteIfNeeded()
            self?.publish()
        }
        if let tick = tick { RunLoop.main.add(tick, forMode: .common) }
        let nc = NSWorkspace.shared.notificationCenter
        nc.addObserver(self, selector: #selector(screensDidSleep(_:)), name: NSWorkspace.screensDidSleepNotification, object: nil)
        nc.addObserver(self, selector: #selector(screensDidWake(_:)), name: NSWorkspace.screensDidWakeNotification, object: nil)
        heartMonitor.start()
    }

    func applicationWillTerminate(_ notification: Notification) {
        tick?.invalidate()
        NSWorkspace.shared.notificationCenter.removeObserver(self)
        heartMonitor?.stop()
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "healthBridge")
    }

    @objc private func screensDidSleep(_ notification: Notification) { setDisplayAwake(false) }
    @objc private func screensDidWake(_ notification: Notification) { setDisplayAwake(true) }

    private func setDisplayAwake(_ awake: Bool) {
        screenAwake = awake
        guard pageReady else { return }
        webView.evaluateJavaScript("window.healthHudSetDisplayActive(\(awake ? "true" : "false"));", completionHandler: nil)
        if awake { lastPublishedSignature = nil; publish() }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func windowDidMove(_ notification: Notification) { saveWindowFrame() }
    func windowDidResize(_ notification: Notification) { saveWindowFrame() }
    private func saveWindowFrame() {
        guard window != nil, !desktopMode else { return }
        UserDefaults.standard.set(NSStringFromRect(window.frame), forKey: "healthHUDWindowFrameV012")
    }

    private func configureStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            button.image = NSImage(systemSymbolName: "heart.text.square", accessibilityDescription: "Health HUD")
            button.toolTip = "Health HUD · wallpaper controls"
        }
        let menu = NSMenu(title: "Health HUD")
        pinMenuItem = NSMenuItem(title: "Move / Resize HUD…", action: #selector(toggleDesktopMode), keyEquivalent: "")
        pinMenuItem.target = self
        menu.addItem(pinMenuItem)
        let rescanItem = NSMenuItem(title: "Reconnect Helio Strap", action: #selector(rescanFromMenu), keyEquivalent: "")
        rescanItem.target = self
        menu.addItem(rescanItem)
        let performanceMenu = NSMenu(title: "Power Usage")
        for (name, value) in [("Battery Saver · 10 FPS", "eco"),
                              ("Balanced · 18 FPS", "balanced"),
                              ("Smooth · 30 FPS", "smooth")] {
            let item = NSMenuItem(title: name, action: #selector(changePerformance(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = value
            item.state = performanceMode == value ? .on : .off
            performanceMenu.addItem(item)
            performanceMenuItems[value] = item
        }
        let performanceParent = NSMenuItem(title: "Power Usage", action: nil, keyEquivalent: "")
        performanceParent.submenu = performanceMenu
        menu.addItem(performanceParent)
        menu.addItem(.separator())
        importMenuItem = NSMenuItem(title: "Import Injuries JSON…", action: #selector(importInjuriesFromMenu), keyEquivalent: "")
        importMenuItem.target = self
        menu.addItem(importMenuItem)
        let clearItem = NSMenuItem(title: "Clear Imported Injury Markers…", action: #selector(clearImportedInjuries), keyEquivalent: "")
        clearItem.target = self
        menu.addItem(clearItem)
        let fullItem = NSMenuItem(title: "Open Full Dashboard", action: #selector(openDashboardFromMenu), keyEquivalent: "")
        fullItem.target = self
        menu.addItem(fullItem)
        menu.addItem(.separator())
        let quitItem = NSMenuItem(title: "Quit Health HUD", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        quitItem.target = NSApp
        menu.addItem(quitItem)
        statusItem.menu = menu
    }

    @objc private func changePerformance(_ sender: NSMenuItem) {
        guard let mode = sender.representedObject as? String,
              ["eco", "balanced", "smooth"].contains(mode) else { return }
        performanceMode = mode
        UserDefaults.standard.set(mode, forKey: "hudPerformanceMode")
        for (key, item) in performanceMenuItems { item.state = key == mode ? .on : .off }
        applyPerformanceMode()
    }

    private func applyPerformanceMode() {
        guard pageReady else { return }
        // Value comes only from the fixed internal three-option menu.
        webView.evaluateJavaScript("window.healthHudSetPowerMode('\(performanceMode)');", completionHandler: nil)
        webView.evaluateJavaScript("window.healthHudSetDisplayActive(\(screenAwake ? "true" : "false"));", completionHandler: nil)
    }

    @objc private func rescanFromMenu() { heartMonitor?.rescan() }
    @objc private func openDashboardFromMenu() { openFullDashboard() }
    private func openFullDashboard() {
        let address = remoteBase.isEmpty ? "http://healthhud.local/" : remoteBase
        if let safe = permittedRemoteBase(address), let url = URL(string: safe + "/") {
            NSWorkspace.shared.open(url)
        }
    }

    private func configureMenu() {
        let menu = NSMenu()
        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(NSMenuItem(title: "Quit Health HUD", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        appMenuItem.submenu = appMenu
        menu.addItem(appMenuItem)
        let widgetItem = NSMenuItem()
        let widgetMenu = NSMenu(title: "Widget")
        let desktopItem = NSMenuItem(title: "Toggle Wallpaper Pin", action: #selector(toggleDesktopMode), keyEquivalent: "d")
        desktopItem.target = self
        widgetMenu.addItem(desktopItem)
        widgetItem.submenu = widgetMenu
        menu.addItem(widgetItem)
        NSApp.mainMenu = menu
    }

    @objc private func toggleDesktopMode() {
        setDesktopMode(!desktopMode)
        publish()
    }

    private func setDesktopMode(_ enabled: Bool) {
        let wasPinned = desktopMode
        desktopMode = enabled
        UserDefaults.standard.set(enabled, forKey: "wallpaperPinnedV012")
        guard window != nil else { return }
        let frameBeforeChange = window.frame
        if enabled {
            // The desktop wallpaper level is lower than the Finder desktop icon level.
            // Desktop-layer windows on macOS 26 may not receive mouse events; the menu
            // bar status item is the reliable way to unlock and reposition the HUD.
            window.styleMask = [.borderless]
            window.setFrame(frameBeforeChange, display: false)
            window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1)
            window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
            window.isMovableByWindowBackground = false
            window.ignoresMouseEvents = true
            window.hasShadow = false
            window.orderFrontRegardless()
            NSApp.setActivationPolicy(.accessory) // Keep menu bar icon but no Dock/⌘Tab item.
        } else {
            window.level = .normal
            window.ignoresMouseEvents = false
            window.styleMask = normalWindowStyle
            window.setFrame(frameBeforeChange, display: false)
            window.titleVisibility = .hidden
            window.titlebarAppearsTransparent = true
            window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
            window.isMovableByWindowBackground = true
            window.hasShadow = true
            NSApp.setActivationPolicy(.regular)
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        if wasPinned && !enabled { saveWindowFrame() }
        pinMenuItem?.title = enabled ? "Move / Resize HUD…" : "Pin HUD to Wallpaper"
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pageReady = true
        applyPerformanceMode()
        publishImportedInjuries()
        publish()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let cmd = message.body as? [String: Any], let type = cmd["type"] as? String else { return }
        switch type {
        case "setRemote":
            let urlText = (cmd["value"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if urlText.isEmpty || permittedRemoteBase(urlText) != nil {
                remoteBase = urlText
                remoteReading = nil
                UserDefaults.standard.set(remoteBase, forKey: "remoteBase")
                lastRemoteRequest = .distantPast
            }
            publish()
        case "openDashboard":
            openFullDashboard()
        case "desktopMode":
            setDesktopMode(!desktopMode)
            publish()
        case "reconnectBLE":
            heartMonitor.rescan()
            publish()
        default: break
        }
    }


    // MARK: - Local injury import (ESP32 Health HUD Injuries → Backup → JSON export)
    private func injuriesFileURL() -> URL? {
        guard let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else { return nil }
        let folder = appSupport.appendingPathComponent("HealthHUDDesktop", isDirectory: true)
        return folder.appendingPathComponent("injuries.json")
    }

    private func loadStoredInjuries() {
        guard let url = injuriesFileURL(), let data = try? Data(contentsOf: url),
              (try? validatedInjuryData(data)) != nil else { return }
        importedInjuryJSON = data
    }

    private enum InjuryImportError: LocalizedError {
        case badJSON, badRecords, oversized
        var errorDescription: String? {
            switch self {
            case .badJSON: return "Choose a JSON export from Health HUD → Injuries → Backup. The file must contain an items array (or be an array)."
            case .badRecords: return "No valid injuries were found. Each record needs an id and anatomical target t."
            case .oversized: return "The injury file is larger than 2 MB. Export injuries only, not the entire health history."
            }
        }
    }

    private func validatedInjuryData(_ input: Data) throws -> Data {
        guard input.count <= 2_000_000 else { throw InjuryImportError.oversized }
        let raw: Any
        do { raw = try JSONSerialization.jsonObject(with: input) }
        catch { throw InjuryImportError.badJSON }
        let records: [[String: Any]]
        if let dictionary = raw as? [String: Any], let array = dictionary["items"] as? [[String: Any]] {
            records = array
        } else if let array = raw as? [[String: Any]] {
            records = array
        } else { throw InjuryImportError.badJSON }
        var normalized: [[String: Any]] = []
        var indexOfID: [String: Int] = [:]
        for record in records {
            guard let id = record["id"] as? String, !id.isEmpty, id.count <= 200,
                  let target = record["t"] as? String, !target.isEmpty, target.count <= 200 else { continue }
            let status = record["s"] as? String ?? "active"
            guard ["active", "recovering", "healed"].contains(status) else { continue }
            if let index = indexOfID[id] { normalized[index] = record }
            else { indexOfID[id] = normalized.count; normalized.append(record) }
        }
        guard records.isEmpty || !normalized.isEmpty else { throw InjuryImportError.badRecords }
        return try JSONSerialization.data(withJSONObject: ["ver": 1, "items": normalized], options: [])
    }

    @objc private func importInjuriesFromMenu() {
        let panel = NSOpenPanel()
        panel.title = "Import Health HUD Injuries"
        panel.message = "Select an Injuries JSON export. This updates only the local Mac widget."
        panel.allowedContentTypes = [.json]
        panel.allowsOtherFileTypes = false
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.allowsMultipleSelection = false
        NSApp.activate(ignoringOtherApps: true)
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            let fileSize = (try url.resourceValues(forKeys: [.fileSizeKey])).fileSize ?? 0
            guard fileSize <= 2_000_000 else { throw InjuryImportError.oversized }
            let data = try validatedInjuryData(Data(contentsOf: url))
            guard let destination = injuriesFileURL() else { throw InjuryImportError.badJSON }
            try FileManager.default.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: destination, options: .atomic)
            try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: destination.path)
            importedInjuryJSON = data
            publishImportedInjuries()
            let result = (try JSONSerialization.jsonObject(with: data)) as? [String: Any]
            let count = (result?["items"] as? [Any])?.count ?? 0
            showInjuryNotice(title: "Injuries Imported", detail: "Loaded \(count) injury records into the Mac HUD. Active injuries glow red; recovering injuries glow amber. Your ESP32 records were not changed.")
        } catch {
            showInjuryNotice(title: "Import Failed", detail: error.localizedDescription)
        }
    }

    @objc private func clearImportedInjuries() {
        let alert = NSAlert()
        alert.messageText = "Clear local injury highlights?"
        alert.informativeText = "This only deletes the imported Mac copy. Your ESP32 injury records are unaffected."
        alert.addButton(withTitle: "Clear Mac Copy")
        alert.addButton(withTitle: "Cancel")
        NSApp.activate(ignoringOtherApps: true)
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        if let url = injuriesFileURL() { try? FileManager.default.removeItem(at: url) }
        importedInjuryJSON = nil
        publishImportedInjuries()
    }

    private func showInjuryNotice(title: String, detail: String) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = detail
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }

    private func publishImportedInjuries() {
        guard pageReady else { return }
        let json = importedInjuryJSON.flatMap { String(data: $0, encoding: .utf8) } ?? "{\"items\":[]}"
        webView.evaluateJavaScript("window.healthHudSetInjuries(\(json));", completionHandler: nil)
    }

    // Only HTTPS or local/private/Tailscale-addressed HTTP. No public, unencrypted endpoints.
    private func permittedRemoteBase(_ input: String) -> String? {
        guard let components = URLComponents(string: input),
              let host = components.host?.lowercased(),
              let scheme = components.scheme?.lowercased(),
              (scheme == "http" || scheme == "https"),
              components.user == nil, components.password == nil,
              components.query == nil, components.fragment == nil,
              components.path.isEmpty || components.path == "/" else { return nil }
        if scheme == "http" {
            let octets = host.split(separator: ".").compactMap { UInt8($0) }
            let privIP = octets.count == 4 && (
                octets[0] == 10 ||
                (octets[0] == 172 && (16...31).contains(octets[1])) ||
                (octets[0] == 192 && octets[1] == 168) ||
                (octets[0] == 100 && (64...127).contains(octets[1])) ||
                octets[0] == 127)
            guard privIP || host.hasSuffix(".local") || host.hasSuffix(".ts.net") else { return nil }
        }
        var output = components
        output.path = ""
        return output.url?.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    }

    private func pollRemoteIfNeeded() {
        guard screenAwake, !remoteBase.isEmpty, !heartMonitor.hasFreshReading, !remoteCheckInFlight,
              Date().timeIntervalSince(lastRemoteRequest) >= (performanceMode == "eco" ? 10 : (performanceMode == "balanced" ? 6 : 3)),
              let base = permittedRemoteBase(remoteBase),
              let endpoint = URL(string: base + "/api/live") else { return }
        remoteCheckInFlight = true
        lastRemoteRequest = Date()
        session.dataTask(with: endpoint) { [weak self] data, response, error in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.remoteCheckInFlight = false
                guard error == nil, let reply = response as? HTTPURLResponse,
                      (200...299).contains(reply.statusCode), let data = data,
                      let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                      obj["connected"] as? Bool == true,
                      let bpm = obj["bpm"] as? Int, (25...240).contains(bpm),
                      let age = obj["age_s"] as? Double, age >= 0 && age < 8 else {
                    self.remoteReading = nil
                    self.publish()
                    return
                }
                self.remoteReading = Reading(bpm: bpm, capturedAt: Date().addingTimeInterval(-age), source: "ESP32 · Tailscale")
                self.publish()
            }
        }.resume()
    }

    private func publish() {
        guard pageReady, screenAwake else { return }
        let selected: Reading? = heartMonitor.currentReading ?? {
            guard let r = remoteReading, Date().timeIntervalSince(r.capturedAt) < 8 else { return nil }
            return r
        }()
        // Don't invoke WebKit when BPM, source and connection state are unchanged.
        // Freshness expiry is still checked by the slow native timer.
        let signature = "\(selected?.bpm ?? -1)|\(selected?.source ?? "")|\(heartMonitor.status)|\(remoteBase)|\(desktopMode)"
        guard signature != lastPublishedSignature else { return }
        lastPublishedSignature = signature
        let payload: [String: Any] = [
            "bpm": selected?.bpm ?? NSNull(),
            "source": selected?.source ?? "No live signal",
            "fresh": selected != nil,
            "bluetooth": heartMonitor.status,
            "remote": remoteBase,
            "desktopMode": desktopMode,
            "updated": Date().timeIntervalSince1970
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let string = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.healthHudUpdate(\(string));", completionHandler: nil)
    }
}

private struct Reading {
    let bpm: Int
    let capturedAt: Date
    let source: String
}

private final class HeartMonitor: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    var onStateChange: (() -> Void)?
    private var manager: CBCentralManager!
    private var peripheral: CBPeripheral?
    private var sample: Reading?
    private var wantsScanning = true
    private var scanStopTimer: Timer?
    private var scanRetryTimer: Timer?
    private let hrService = CBUUID(string: "180D")
    private let hrCharacteristic = CBUUID(string: "2A37")
    var status = "Starting Bluetooth"

    var hasFreshReading: Bool { currentReading != nil }
    var currentReading: Reading? {
        guard let item = sample, Date().timeIntervalSince(item.capturedAt) < 7 else { return nil }
        return item
    }

    func start() {
        wantsScanning = true
        manager = CBCentralManager(delegate: self, queue: .main,
                                   options: [CBCentralManagerOptionShowPowerAlertKey: true])
    }

    func stop() {
        wantsScanning = false
        cancelScanTimers()
        if let p = peripheral { manager.cancelPeripheralConnection(p) }
        manager.stopScan()
    }

    private func cancelScanTimers() {
        scanStopTimer?.invalidate(); scanStopTimer = nil
        scanRetryTimer?.invalidate(); scanRetryTimer = nil
    }

    private func scheduleScan() {
        guard wantsScanning, manager.state == .poweredOn, peripheral == nil else { return }
        cancelScanTimers()
        status = "Scanning for Helio Strap"
        manager.stopScan()
        manager.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        onStateChange?()
        // A discovery scan need not run forever if the strap is out of range.
        scanStopTimer = Timer.scheduledTimer(withTimeInterval: 14, repeats: false) { [weak self] _ in
            guard let self = self, self.peripheral == nil else { return }
            self.manager.stopScan()
            self.status = "Strap not nearby · will retry"
            self.onStateChange?()
            self.scanRetryTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: false) { [weak self] _ in
                self?.scheduleScan()
            }
        }
    }

    func rescan() {
        sample = nil
        status = "Rescanning for Helio Strap"
        cancelScanTimers()
        manager.stopScan()
        if let p = peripheral { manager.cancelPeripheralConnection(p) }
        peripheral = nil
        centralManagerDidUpdateState(manager)
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        guard wantsScanning else { return }
        switch central.state {
        case .poweredOn:
            if peripheral == nil { scheduleScan() }
        case .poweredOff: status = "Enable Bluetooth on your Mac"
        case .unauthorized: status = "Grant Bluetooth permission in System Settings"
        case .unsupported: status = "Bluetooth LE unavailable"
        default: status = "Bluetooth initializing"
        }
        onStateChange?()
    }

    func centralManager(_ central: CBCentralManager, didDiscover p: CBPeripheral,
                        advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let name = ((advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? p.name ?? "").lowercased()
        let remembered = UserDefaults.standard.string(forKey: "helioPeripheralID")
        guard name.contains("helio") || (name.contains("amazfit") && name.contains("strap")) ||
                (remembered != nil && p.identifier.uuidString == remembered) else { return }
        cancelScanTimers()
        manager.stopScan()
        peripheral = p
        p.delegate = self
        status = "Connecting to \(p.name ?? "Helio Strap")"
        manager.connect(p, options: nil)
        onStateChange?()
    }

    func centralManager(_ central: CBCentralManager, didConnect p: CBPeripheral) {
        UserDefaults.standard.set(p.identifier.uuidString, forKey: "helioPeripheralID")
        status = "Connected · discovering heart-rate service"
        p.discoverServices([hrService])
        onStateChange?()
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        status = "Connection failed · rescanning"
        peripheral = nil
        centralManagerDidUpdateState(central)
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        sample = nil
        peripheral = nil
        status = "Strap disconnected · rescanning"
        onStateChange?()
        centralManagerDidUpdateState(central)
    }

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        guard error == nil, let service = p.services?.first(where: { $0.uuid == hrService }) else {
            status = "Heart-rate service not exposed"
            onStateChange?()
            return
        }
        p.discoverCharacteristics([hrCharacteristic], for: service)
    }

    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard error == nil, let c = service.characteristics?.first(where: { $0.uuid == hrCharacteristic }) else {
            status = "Heart-rate notifications unavailable"
            onStateChange?()
            return
        }
        p.setNotifyValue(true, for: c)
        status = "Connected · waiting for BPM"
        onStateChange?()
    }

    func peripheral(_ p: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard error == nil, characteristic.uuid == hrCharacteristic,
              let bytes = characteristic.value, bytes.count >= 2 else { return }
        let raw = [UInt8](bytes)
        let is16Bit = (raw[0] & 1) != 0
        guard !is16Bit || raw.count >= 3 else { return }
        let bpm = is16Bit ? Int(raw[1]) | (Int(raw[2]) << 8) : Int(raw[1])
        guard (25...240).contains(bpm) else { return }
        sample = Reading(bpm: bpm, capturedAt: Date(), source: "Mac · Bluetooth")
        status = "Connected · live"
        onStateChange?()
    }
}
