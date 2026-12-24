import Foundation
import Capacitor
import WidgetKit

/// Bridges Today's lightweight task & focus snapshot from the Helm web layer into the shared iOS App Group
/// so the Home Screen & Lock Screen WidgetKit extension stays up to date immediately.
@objc(HelmWidgetBridge)
public class WidgetBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HelmWidgetBridge"
    public let jsName = "HelmWidgetBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saveSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSnapshot", returnType: CAPPluginReturnPromise),
    ]

    private let suiteName = "group.app.holdthehelm.ios"
    private let snapshotKey = "helm_widget_snapshot"

    @objc func saveSnapshot(_ call: CAPPluginCall) {
        guard let payload = call.getString("payload") else {
            call.reject("Missing snapshot payload")
            return
        }
        let defaults = UserDefaults(suiteName: suiteName)
        defaults?.set(payload, forKey: snapshotKey)
        defaults?.synchronize()
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve()
    }

    @objc func clearSnapshot(_ call: CAPPluginCall) {
        let defaults = UserDefaults(suiteName: suiteName)
        defaults?.removeObject(forKey: snapshotKey)
        defaults?.synchronize()
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve()
    }
}
