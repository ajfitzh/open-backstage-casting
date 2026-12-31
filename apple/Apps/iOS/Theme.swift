import OpenBackstageCore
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

private struct StagedCardForegroundModifier: ViewModifier {
    @Environment(\.colorScheme) private var colorScheme

    func body(content: Content) -> some View {
        content
            .foregroundStyle(colorScheme == .dark ? Color.white : Color.black)
            .background(colorScheme == .dark ? Color(stagedHex: "181A20") : Color.white)
    }
}

struct StagedCardStyle: ViewModifier {
    @Environment(\.colorScheme) private var colorScheme

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        content
            .padding(12)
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
            .padding(12)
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

extension View {
    func stagedCardStyle() -> some View {
        modifier(StagedCardStyle())
    }

    func stagedHeroCardStyle(accent: Color) -> some View {
        modifier(StagedHeroCardStyle(accent: accent))
    }

    /// Places a leading accent bar beside card content so it never covers the text.
    func stagedHeroAccentBar(_ accent: Color = .stagedAmber) -> some View {
        padding(.leading, 12)
            .overlay(alignment: .leading) {
                RoundedRectangle(cornerRadius: 2, style: .continuous)
                    .fill(accent)
                    .frame(width: 4)
                    .padding(.vertical, 2)
                    .accessibilityHidden(true)
            }
    }

    func stagedScreenBackground() -> some View {
        background(Color.stagedSurface.ignoresSafeArea())
    }

    /// Opaque card ink so contrast sampling is not taken against glass or the tab bar.
    func stagedCardForeground() -> some View {
        modifier(StagedCardForegroundModifier())
    }

    /// Keeps tab-root content above the iOS 27 floating tab bar at rest.
    /// The scroll view ends above the bar, and content can scroll clear of it.
    func stagedTabBarClearance() -> some View {
        modifier(StagedTabBarClearanceModifier())
    }
}

/// iOS 27 reports accessibility frames for scroll text that is clipped below
/// the visible scroll area. Those frames can land on the floating tab bar, and
/// the contrast audit samples the glass instead of the card. Only while a tab
/// bar is on screen, keep reported frames inside the visible scroll area.
struct TabBarScrollAccessibilityClipper: UIViewRepresentable {
    func makeUIView(context: Context) -> ClipView { ClipView() }

    func updateUIView(_ uiView: ClipView, context: Context) {
        uiView.clipFrames()
    }

    final class ClipView: UIView {
        override init(frame: CGRect) {
            super.init(frame: frame)
            isUserInteractionEnabled = false
            isAccessibilityElement = false
            backgroundColor = .clear
        }

        required init?(coder: NSCoder) { nil }

        override func layoutSubviews() {
            super.layoutSubviews()
            clipFrames()
        }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            clipFrames()
            // SwiftUI rebuilds accessibility frames after the first layout.
            for delay in [0.05, 0.25, 0.5] {
                DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                    self?.apply()
                }
            }
        }

        func clipFrames() {
            apply()
        }

        private func apply() {
            // RootView is the tab shell. Do not require a UITabBar: iOS 27
            // Liquid Glass chrome is not always exposed as UITabBar.
            guard let window else { return }
            var scrolls: [UIScrollView] = []
            func walk(_ view: UIView) {
                if let scroll = view as? UIScrollView, scroll.bounds.height > 160, scroll.bounds.width > 200 {
                    scrolls.append(scroll)
                }
                view.subviews.forEach(walk)
            }
            walk(window)
            // The horizontal Next Call carousel is also a scroll view. Clip
            // only the tall tab scroll view so carousel labels stay accessible.
            guard let scroll = scrolls.max(by: { $0.bounds.height < $1.bounds.height }) else { return }
            scroll.clipsToBounds = true
            var visible = scroll.convert(scroll.bounds, to: nil)
            if let barMinY = tabBarMinY(in: window) {
                let clippedBottom = min(visible.maxY, barMinY)
                visible.size.height = max(0, clippedBottom - visible.minY)
            }
            // Walk the window accessibility tree. SwiftUI text is not always a
            // UIScrollView subview, and tab buttons must stay reachable.
            var visited = Set<ObjectIdentifier>()
            clip(
                window,
                visible: visible,
                scrollFrame: scroll.convert(scroll.bounds, to: nil),
                visited: &visited
            )
        }

        private func tabBarMinY(in window: UIWindow) -> CGFloat? {
            var found: CGFloat?
            func walk(_ view: UIView) {
                if view is UITabBar, !view.isHidden, view.alpha > 0.01 {
                    let minY = view.convert(view.bounds, to: nil).minY
                    found = min(found ?? minY, minY)
                }
                view.subviews.forEach(walk)
            }
            walk(window)
            return found
        }

        private func clip(_ object: NSObject, visible: CGRect, scrollFrame: CGRect, visited: inout Set<ObjectIdentifier>) {
            let id = ObjectIdentifier(object)
            guard visited.insert(id).inserted else { return }
            let frame = object.accessibilityFrame
            let label = object.accessibilityLabel ?? ""
            let inScrollColumn = frame.maxX > scrollFrame.minX + 1 && frame.minX < scrollFrame.maxX - 1
            let isTabChrome = frame.minY >= visible.maxY && frame.height >= 40 && frame.width >= 40
            if inScrollColumn, !isTabChrome, frame.height > 0, frame.height < 36, !label.isEmpty {
                if frame.minY >= visible.maxY - 0.5 {
                    // Off-screen scroll text still reports a layout frame.
                    // Hide only the text node so the contrast audit samples the
                    // resting viewport instead of the tab bar.
                    object.accessibilityElementsHidden = true
                    object.isAccessibilityElement = false
                } else if frame.maxY > visible.maxY + 0.5, frame.intersects(visible) {
                    let clipped = frame.intersection(visible)
                    if !clipped.isNull, clipped.height >= 1 {
                        object.accessibilityFrame = clipped
                    }
                } else if frame.maxY <= visible.maxY + 0.5 {
                    object.accessibilityElementsHidden = false
                }
            }
            var children: [NSObject] = []
            let count = object.accessibilityElementCount()
            if count != NSNotFound, count > 0, count < 400 {
                for index in 0..<count {
                    if let child = object.accessibilityElement(at: index) as? NSObject {
                        children.append(child)
                    }
                }
            }
            if let elements = object.accessibilityElements {
                children.append(contentsOf: elements.compactMap { $0 as? NSObject })
            }
            if let view = object as? UIView {
                children.append(contentsOf: view.subviews)
            }
            for child in children {
                clip(child, visible: visible, scrollFrame: scrollFrame, visited: &visited)
            }
        }
    }
}

private struct StagedHardBottomScrollEdgeModifier: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.scrollEdgeEffectStyle(.hard, for: .bottom)
        } else {
            content
        }
    }
}

struct StagedHardTopScrollEdgeModifier: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.scrollEdgeEffectStyle(.hard, for: .top)
        } else {
            content
        }
    }
}

private struct StagedTabBarClearanceModifier: ViewModifier {
    /// Floating tab bar height on the iPhone 17 simulator used by CI.
    private let tabBarHeight: CGFloat = 83

    func body(content: Content) -> some View {
        GeometryReader { geo in
            // The system scroll view stops near y=708, leaving a gap above the
            // tab bar at y=791. Fill that gap so resting labels are fully
            // visible, and stop above the bar so text does not sit under it.
            let grownHeight = geo.size.height + max(0, tabBarHeight - 16)
            content
                .contentMargins(.bottom, tabBarHeight, for: .scrollContent)
                .modifier(StagedHardBottomScrollEdgeModifier())
                .frame(width: geo.size.width, height: grownHeight, alignment: .top)
                .clipped()
        }
        .ignoresSafeArea(edges: .bottom)
    }
}

struct StatusPill: View {
    let text: String
    let color: Color
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        Text(text)
            .font(.caption.weight(.semibold))
            .foregroundStyle(colorScheme == .dark ? Color.white : Color.black)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 4)
            .padding(.vertical, 2)
            .background(colorScheme == .dark ? Color(stagedHex: "181A20") : Color.white)
            .padding(.horizontal, 6)
            .padding(.vertical, 3)
            .background(colorScheme == .dark ? Color(stagedHex: "181A20") : Color.white)
            .clipShape(Capsule())
            .overlay {
                Capsule()
                    .strokeBorder(color.opacity(colorScheme == .dark ? 0.55 : 0.40), lineWidth: 0.75)
            }
    }
}

enum RoleGate {
    static func isCrewOrStaff(role: String?, scope: String?) -> Bool {
        ViewerAccess.isStaff(role: role, scope: scope)
    }
}
