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
        dark: Color(stagedHex: "E5E7EB"),
        light: Color(stagedHex: "4B5563")
    )
    static let stagedAccent = Color.adaptive(
        dark: Color(stagedHex: "93C5FD"),
        light: Color(stagedHex: "1D4ED8")
    )
    static let stagedAmberFill = Color(stagedHex: "92400E")
    static let stagedEmeraldFill = Color(stagedHex: "065F46")
    static let stagedAccentFill = Color(stagedHex: "1D4ED8")

    // Liquid Glass surface tokens
    static let stagedGlassStrokeTop = Color.adaptive(
        dark: Color.white.opacity(0.18),
        light: Color.black.opacity(0.08)
    )
    static let stagedGlassStrokeBottom = Color.adaptive(
        dark: Color.white.opacity(0.05),
        light: Color.black.opacity(0.04)
    )
    static let stagedGlassSheen = Color.adaptive(
        dark: Color.white.opacity(0.05),
        light: Color.white.opacity(0.65)
    )
    static let stagedGlassShadow = Color.adaptive(
        dark: Color.black.opacity(0.32),
        light: Color.black.opacity(0.07)
    )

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
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        content
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                ZStack {
                    Color.stagedCard
                    LinearGradient(
                        colors: [Color.stagedGlassSheen, .clear],
                        startPoint: .top,
                        endPoint: .center
                    )
                }
            }
            .clipShape(shape)
            .overlay {
                shape.strokeBorder(
                    LinearGradient(
                        colors: [Color.stagedGlassStrokeTop, Color.stagedGlassStrokeBottom],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    ),
                    lineWidth: 1
                )
            }
            .shadow(color: Color.stagedGlassShadow, radius: 10, x: 0, y: 4)
    }
}

struct StagedHeroCardStyle: ViewModifier {
    let accent: Color
    @Environment(\.colorScheme) private var colorScheme

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        content
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                ZStack {
                    Color.stagedCard
                    RadialGradient(
                        colors: [
                            accent.opacity(colorScheme == .dark ? 0.14 : 0.07),
                            .clear,
                        ],
                        center: .topTrailing,
                        startRadius: 8,
                        endRadius: 190
                    )
                    LinearGradient(
                        colors: [Color.stagedGlassSheen, .clear],
                        startPoint: .top,
                        endPoint: .center
                    )
                }
            }
            .clipShape(shape)
            .overlay {
                shape.strokeBorder(
                    LinearGradient(
                        colors: [Color.stagedGlassStrokeTop, Color.stagedGlassStrokeBottom],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    ),
                    lineWidth: 1
                )
            }
            .shadow(color: Color.stagedGlassShadow, radius: 10, x: 0, y: 4)
    }
}

struct StagedTintedPillButtonStyle: ButtonStyle {
    let tint: Color
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundStyle(tint)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background {
                Capsule()
                    .fill(Color.stagedCard.opacity(colorScheme == .dark ? 0.5 : 0.6))
                    .overlay {
                        Capsule()
                            .fill(tint.opacity(colorScheme == .dark ? 0.18 : 0.12))
                    }
            }
            .overlay {
                Capsule()
                    .strokeBorder(tint.opacity(colorScheme == .dark ? 0.42 : 0.28), lineWidth: 1)
            }
            .contentShape(Capsule())
            .opacity(configuration.isPressed ? 0.80 : (isEnabled ? 1.0 : 0.5))
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

extension View {
    func stagedCardStyle() -> some View {
        modifier(StagedCardStyle())
    }

    func stagedHeroCardStyle(accent: Color) -> some View {
        modifier(StagedHeroCardStyle(accent: accent))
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
            .overlay {
                Capsule()
                    .strokeBorder(color.opacity(colorScheme == .dark ? 0.34 : 0.22), lineWidth: 0.75)
            }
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
