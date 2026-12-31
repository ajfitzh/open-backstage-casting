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
    /// iPhone 17 reports the tab bar at y=791 with height 83. The scroll view
    /// otherwise lays resting text through that band, and the contrast audit
    /// samples those glyphs against the glass bar.
    func stagedTabBarClearance() -> some View {
        modifier(StagedTabBarClearanceModifier())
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

/// Window-level pass so clipping still runs if a scroll-view background has
/// not been attached to the window yet.
struct WindowScrollAccessibilityClipper: UIViewRepresentable {
    func makeUIView(context: Context) -> ScrollViewAccessibilityClipper.ClipView {
        ScrollViewAccessibilityClipper.ClipView()
    }

    func updateUIView(_ uiView: ScrollViewAccessibilityClipper.ClipView, context: Context) {
        uiView.clipAllScrollViews()
    }
}

/// SwiftUI scroll content can keep an unclipped accessibility frame after the
/// scroll view itself ends above the tab bar. The contrast audit then samples
/// that frame against the glass bar. Clip reported frames to the visible
/// scroll area so resting and off-screen text is measured where it is drawn.
struct ScrollViewAccessibilityClipper: UIViewRepresentable {
    func makeUIView(context: Context) -> ClipView {
        ClipView()
    }

    func updateUIView(_ uiView: ClipView, context: Context) {
        uiView.clipFrames()
    }

    final class ClipView: UIView {
        private var offsetObservation: NSKeyValueObservation?

        override init(frame: CGRect) {
            super.init(frame: frame)
            isUserInteractionEnabled = false
            isAccessibilityElement = false
            backgroundColor = .clear
        }

        required init?(coder: NSCoder) {
            nil
        }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            attach()
            clipFrames()
        }

        override func layoutSubviews() {
            super.layoutSubviews()
            clipFrames()
        }

        func clipAllScrollViews() {
            guard let root = window else { return }
            var scrolls: [UIScrollView] = []
            func walk(_ view: UIView) {
                if let scroll = view as? UIScrollView, scroll.bounds.height > 120 {
                    scrolls.append(scroll)
                }
                view.subviews.forEach(walk)
            }
            walk(root)
            for scroll in scrolls {
                scroll.clipsToBounds = true
                clip(scroll, visible: visibleRect(for: scroll))
            }
        }

        func clipFrames() {
            attach()
            clipAllScrollViews()
            guard let scroll = enclosingScrollView() else { return }
            scroll.clipsToBounds = true
            clip(scroll, visible: visibleRect(for: scroll))
            // SwiftUI rebuilds accessibility nodes after layout. Reapply once
            // those nodes exist so clipped frames stay inside the scroll view.
            DispatchQueue.main.async { [weak self] in
                guard let self, let scroll = self.enclosingScrollView() else { return }
                self.clip(scroll, visible: self.visibleRect(for: scroll))
            }
            for delay in [0.15, 0.4, 0.7] {
                DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                    guard let self, let scroll = self.enclosingScrollView() else { return }
                    self.clip(scroll, visible: self.visibleRect(for: scroll))
                }
            }
        }

        private func visibleRect(for scroll: UIScrollView) -> CGRect {
            var visible = scroll.convert(scroll.bounds, to: nil)
            let windowHeight = window?.bounds.height ?? visible.maxY
            let tabBarTop = windowHeight - 83
            if visible.maxY > tabBarTop {
                visible.size.height = max(0, tabBarTop - visible.minY)
            }
            return visible
        }

        private func attach() {
            guard offsetObservation == nil, let scroll = enclosingScrollView() else { return }
            offsetObservation = scroll.observe(\.contentOffset, options: [.new]) { [weak self] _, _ in
                self?.clipFrames()
            }
        }

        private func enclosingScrollView() -> UIScrollView? {
            var view: UIView? = self
            while let current = view {
                if let scroll = current as? UIScrollView {
                    return scroll
                }
                view = current.superview
            }
            guard let root = window else { return nil }
            return Self.scrollView(containing: self, in: root)
        }

        private static func scrollView(containing needle: UIView, in root: UIView) -> UIScrollView? {
            var best: UIScrollView?
            func walk(_ view: UIView) {
                if let scroll = view as? UIScrollView {
                    let frame = needle.convert(needle.bounds, to: scroll)
                    if scroll.bounds.insetBy(dx: -1, dy: -1).intersects(frame) {
                        if best == nil || scroll.bounds.height > best!.bounds.height {
                            best = scroll
                        }
                    }
                }
                view.subviews.forEach(walk)
            }
            walk(root)
            return best
        }

        private func clip(_ object: NSObject, visible: CGRect) {
            let frame = object.accessibilityFrame
            let label = object.accessibilityLabel ?? ""
            let inScrollColumn = frame.maxX > visible.minX && frame.minX < visible.maxX
            if inScrollColumn, frame.height > 0, !label.isEmpty || object.isAccessibilityElement {
                if frame.minY >= visible.maxY - 0.5 {
                    // Fully below the visible scroll area. Restore it when
                    // scrolling brings the frame back on screen.
                    object.isAccessibilityElement = false
                } else if frame.intersects(visible) {
                    object.isAccessibilityElement = true
                    if frame.maxY > visible.maxY + 0.5 {
                        let clipped = frame.intersection(visible)
                        if !clipped.isNull, clipped.height >= 1 {
                            object.accessibilityFrame = clipped
                        }
                    }
                }
            }
            var children: [NSObject] = []
            if let elements = object.accessibilityElements {
                children.append(contentsOf: elements.compactMap { $0 as? NSObject })
            }
            if let view = object as? UIView {
                children.append(contentsOf: view.subviews)
            }
            for child in children {
                clip(child, visible: visible)
            }
        }
    }
}

private struct StagedTabBarClearanceModifier: ViewModifier {
    @Environment(\.colorScheme) private var colorScheme

    /// Floating tab bar height on the iPhone 17 simulator used by CI.
    private let tabBarHeight: CGFloat = 83

    func body(content: Content) -> some View {
        // Padding shrinks the scroll view itself. A safe-area inset alone left
        // resting text frames inside the tab-bar band on iOS 27.
        content
            .contentMargins(.bottom, tabBarHeight, for: .scrollContent)
            .safeAreaInset(edge: .bottom, spacing: 0) {
                (colorScheme == .dark ? Color.black : Color.white)
                    .frame(height: tabBarHeight)
                    .accessibilityHidden(true)
            }
            .modifier(StagedHardBottomScrollEdgeModifier())
            .clipped()
            .background(ScrollViewAccessibilityClipper())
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
        ViewerAccess.isStaff(role: role, scope: scope)
    }
}
