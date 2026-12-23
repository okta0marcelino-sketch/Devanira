import SwiftUI

private func pair(_ light: UInt32, _ dark: UInt32) -> Color {
    func ui(_ v: UInt32) -> UIColor { UIColor(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1) }
    return Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? ui(dark) : ui(light) })
}

extension Color {
    static let canvas = pair(0xF8F7F4, 0x111715), surface = pair(0xFFFFFF, 0x18201D), line = pair(0xE2DFD6, 0x2E3934)
    static let ink = pair(0x151918, 0xEEECE5), slate = pair(0x56615D, 0xA9B4AF), brand = pair(0x193C33, 0xA9CFC0), onBrand = pair(0xFFFFFF, 0x10211B)
    static let gold = pair(0xCEAF75, 0xD6BA85), goldSoft = pair(0xF6EEDD, 0x332C1D), wine = pair(0x713E49, 0xE5A9B5), wineSoft = pair(0xF5E9EC, 0x35232A)
    static let greenSoft = pair(0xE4EDE9, 0x20322B), sunken = pair(0xF0EEE8, 0x1F2925)
}

extension Font {
    // The system serif scales with the reader's text size.
    static let editorial = Font.system(.largeTitle, design: .serif, weight: .medium), chapter = Font.system(.title3, design: .serif, weight: .medium)
}

struct Primary: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.body.weight(.medium)).frame(maxWidth: .infinity, minHeight: 50).foregroundStyle(Color.onBrand)
            .background(Color.brand.opacity(enabled ? (configuration.isPressed ? 0.85 : 1) : 0.4), in: RoundedRectangle(cornerRadius: 8))
    }
}

struct Quiet: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.body.weight(.medium)).padding(.horizontal, 16).frame(minHeight: 44)
            .background(configuration.isPressed ? Color.sunken : .clear, in: RoundedRectangle(cornerRadius: 8))
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.slate.opacity(0.6)))
    }
}

struct Tag: View {
    let text: String
    var paper = Color.sunken
    var ink = Color.ink
    var body: some View { Text(text).font(.caption.weight(.medium)).padding(.horizontal, 7).padding(.vertical, 3).foregroundStyle(ink).background(paper, in: RoundedRectangle(cornerRadius: 6)) }
}

struct Note: View {
    let text: String
    var bad = false
    var body: some View {
        HStack(spacing: 14) { Rectangle().fill(bad ? Color.wine : .gold).frame(width: 2); Text(text).font(.subheadline).foregroundStyle(bad ? Color.wine : .slate) }
            .fixedSize(horizontal: false, vertical: true)
    }
}
