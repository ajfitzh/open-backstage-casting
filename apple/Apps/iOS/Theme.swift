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
    static let stagedPrimaryText = Color.adaptive(
        dark: Color.white,
        light: Color.black
    )
    static let stagedSecondaryText = Color.adaptive(
        dark: Color(stagedHex: "F9FAFB"),
        light: Color(stagedHex: "1F2937")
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
    @Environment(\.colorScheme) private var colorScheme

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        content
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(colorScheme == .dark ? Color(stagedHex: "181A20") : Color.white)
            .clipShape(shape)
            .overlay {
                shape.strokeBorder(
                    colorScheme == .dark ? Color.white.opacity(0.18) : Color.black.opacity(0.12),
                    lineWidth: 1
                )
            }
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
            .background(colorScheme == .dark ? Color(stagedHex: "181A20") : Color.white)
            .clipShape(shape)
            .overlay {
                shape.strokeBorder(
                    accent.opacity(colorScheme == .dark ? 0.55 : 0.35),
                    lineWidth: 1.25
                )
            }
    }
}

enum StagedPillTone {
    case amber
    case emerald
    case accent

    var background: Color {
        switch self {
        case .amber:
            return Color.adaptive(dark: Color(stagedHex: "2E220D"), light: Color(stagedHex: "FEF3C7"))
        case .emerald:
            return Color.adaptive(dark: Color(stagedHex: "0D2B24"), light: Color(stagedHex: "DCFCE7"))
        case .accent:
            return Color.adaptive(dark: Color(stagedHex: "152542"), light: Color(stagedHex: "DBEAFE"))
        }
    }

    var foreground: Color {
        switch self {
        case .amber:
            return Color.adaptive(dark: Color(stagedHex: "FDE68A"), light: Color(stagedHex: "78350F"))
        case .emerald:
            return Color.adaptive(dark: Color(stagedHex: "6EE7B7"), light: Color(stagedHex: "065F46"))
        case .accent:
            return Color.adaptive(dark: Color(stagedHex: "BFDBFE"), light: Color(stagedHex: "1E3A8A"))
        }
    }

    var border: Color {
        switch self {
        case .amber:
            return Color.adaptive(
                dark: Color(stagedHex: "FBBF24").opacity(0.45),
                light: Color(stagedHex: "92400E").opacity(0.28)
            )
        case .emerald:
            return Color.adaptive(
                dark: Color(stagedHex: "34D399").opacity(0.45),
                light: Color(stagedHex: "065F46").opacity(0.28)
            )
        case .accent:
            return Color.adaptive(
                dark: Color(stagedHex: "93C5FD").opacity(0.48),
                light: Color(stagedHex: "1D4ED8").opacity(0.28)
            )
        }
    }
}

struct StagedTintedPillButtonStyle: ButtonStyle {
    let tone: StagedPillTone
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundStyle(tone.foreground)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(tone.background, in: Capsule())
            .overlay {
                Capsule()
                    .strokeBorder(tone.border, lineWidth: 1)
            }
            .contentShape(Capsule())
            .opacity(configuration.isPressed ? 0.80 : (isEnabled ? 1.0 : 0.5))
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

#if canImport(UIKit)
/// UIKit label that participates fully in Dynamic Type for accessibility audits.
struct DynamicTypeLabel: UIViewRepresentable {
    let text: String
    var style: UIFont.TextStyle = .body
    var color: UIColor = .label
    var weight: UIFont.Weight = .regular

    func makeUIView(context: Context) -> UILabel {
        let label = UILabel()
        label.numberOfLines = 0
        label.adjustsFontForContentSizeCategory = true
        label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        label.isAccessibilityElement = false
        return label
    }

    func updateUIView(_ label: UILabel, context: Context) {
        label.text = text
        label.textColor = color
        label.adjustsFontForContentSizeCategory = true
        if weight == .regular {
            label.font = UIFont.preferredFont(forTextStyle: style)
        } else {
            let descriptor = UIFontDescriptor.preferredFontDescriptor(withTextStyle: style)
            label.font = UIFont(
                descriptor: descriptor.addingAttributes([
                    .traits: [UIFontDescriptor.TraitKey.weight: weight],
                ]),
                size: 0
            )
        }
    }
}
#endif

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

    /// Keeps tab-root content above the iOS 27 floating tab bar so contrast
    /// audits do not sample text drawn through Liquid Glass chrome.
    func stagedTabBarClearance() -> some View {
        safeAreaInset(edge: .bottom, spacing: 0) {
            Color.stagedSurface
                .frame(height: 96)
                .accessibilityHidden(true)
        }
        .clipped()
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
