import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

enum AppThemeMode: String, CaseIterable, Identifiable {
    case system
    case light
    case dark

    var id: String { rawValue }

    var colorScheme: ColorScheme? {
        switch self {
        case .system:
            return nil
        case .light:
            return .light
        case .dark:
            return .dark
        }
    }

    var label: String {
        switch self {
        case .system:
            return "System"
        case .light:
            return "Light"
        case .dark:
            return "Dark"
        }
    }
}

extension Color {
    static let stagedSurface = Color.adaptive(
        dark: Color(stagedHex: "0E0F12"),
        light: Color(stagedHex: "F2F2F7")
    )
    static let stagedCard = Color.adaptive(
        dark: Color(stagedHex: "181A20"),
        light: Color.white
    )
    static let stagedAmber = Color.adaptive(
        dark: Color(stagedHex: "FBBF24"),
        light: Color(stagedHex: "92400E")
    )
    static let stagedEmerald = Color.adaptive(
        dark: Color(stagedHex: "34D399"),
        light: Color(stagedHex: "065F46")
    )
    static let stagedLiveRed = Color.adaptive(
        dark: Color(stagedHex: "FCA5A5"),
        light: Color(stagedHex: "B91C1C")
    )
    static let stagedSecondaryText = Color.adaptive(
        dark: Color(stagedHex: "D1D5DB"),
        light: Color(stagedHex: "4B5563")
    )
    static let stagedAccent = Color.adaptive(
        dark: Color(stagedHex: "93C5FD"),
        light: Color(stagedHex: "1D4ED8")
    )
    static let stagedAmberFill = Color(stagedHex: "92400E")
    static let stagedEmeraldFill = Color(stagedHex: "065F46")
    static let stagedAccentFill = Color(stagedHex: "1D4ED8")

    init(stagedHex: String) {
        let hex = stagedHex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var value: UInt64 = 0
        Scanner(string: hex).scanHexInt64(&value)
        let red = Double((value >> 16) & 0xFF) / 255
        let green = Double((value >> 8) & 0xFF) / 255
        let blue = Double(value & 0xFF) / 255
        self.init(.sRGB, red: red, green: green, blue: blue, opacity: 1)
    }

    static func adaptive(dark: Color, light: Color) -> Color {
        #if canImport(UIKit)
        Color(
            UIColor { traits in
                traits.userInterfaceStyle == .dark ? UIColor(dark) : UIColor(light)
            }
        )
        #else
        dark
        #endif
    }
}

struct StagedCardStyle: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.stagedCard)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

extension View {
    func stagedCardStyle() -> some View {
        modifier(StagedCardStyle())
    }

    func stagedScreenBackground() -> some View {
        background(Color.stagedSurface.ignoresSafeArea())
    }
}

struct StatusPill: View {
    let text: String
    let color: Color
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        Text(text)
            .font(.caption.weight(.semibold))
            .foregroundStyle(color)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(color.opacity(colorScheme == .dark ? 0.20 : 0.10))
            .clipShape(Capsule())
    }
}

enum RoleGate {
    static func isCrewOrStaff(role: String?, scope: String?) -> Bool {
        if scope?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "staff" {
            return true
        }
        let normalized = (role ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !normalized.isEmpty else { return false }
        let staffKeywords = [
            "admin",
            "executive director",
            "production coordinator",
            "education coordinator",
            "finance manager",
            "staff",
            "teacher",
            "director",
            "stage manager",
            "producer",
            "superadmin",
            "contractor",
            "crew",
        ]
        return staffKeywords.contains { normalized.contains($0) }
    }
}
