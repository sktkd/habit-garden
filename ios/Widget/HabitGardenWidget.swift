// The moving widget. made by skat3kid
//
// Widgets are still pictures. To make this one move, the frames are stacked and each is
// masked by an arc of a huge circle, then every mask is turned by the same hidden effect
// Apple's clock hands use. Technique from giljihun/KeyringWidget (MIT), effect through
// giljihun/ClockHandKit (MIT). It relies on private behaviour: if an iOS update breaks it,
// the widget shows one still frame.
import ClockHandKit
import SwiftUI
import UIKit
import WidgetKit

struct Moment: TimelineEntry {
    let date: Date
    let frames: [UIImage]
}

struct Gardener: TimelineProvider {
    func placeholder(in context: Context) -> Moment { Moment(date: Date(), frames: []) }

    func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) {
        completion(moment(context.family))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) {
        completion(Timeline(entries: [moment(context.family)], policy: .after(Date().addingTimeInterval(3600))))
    }

    private func moment(_ family: WidgetFamily) -> Moment {
        let size = family == .systemSmall ? "small" : family == .systemLarge ? "large" : "medium"
        return Moment(date: Date(), frames: Frames.load(size: size).compactMap { UIImage(data: $0) })
    }
}

private struct Arc: Shape {
    let start: Double
    let end: Double
    let radius: Double

    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.addArc(center: CGPoint(x: rect.midX, y: rect.midY), radius: radius,
                    startAngle: .degrees(start), endAngle: .degrees(end), clockwise: false)
        return path
    }
}

struct Loop: View {
    let frames: [UIImage]
    private let each = 0.22

    var body: some View {
        GeometryReader { space in
            let width = space.size.width, height = space.size.height
            let span = max(width, height)
            let radius = Double(span) * 50
            let slice = 360.0 / Double(frames.count)
            ZStack {
                picture(frames[0], width, height)
                ForEach(frames.indices, id: \.self) { index in
                    picture(frames[index], width, height)
                        .mask(
                            Arc(start: -slice * Double(index + 1), end: -slice * Double(index), radius: radius)
                                .stroke(style: StrokeStyle(lineWidth: span * 1.5, lineCap: .butt))
                                .frame(width: width, height: height)
                                .clockHandRotationEffect(period: .custom(each * Double(frames.count)))
                                .offset(y: radius)
                        )
                }
            }
        }
    }

    private func picture(_ image: UIImage, _ width: CGFloat, _ height: CGFloat) -> some View {
        fullColour(Image(uiImage: image).resizable().interpolation(.high))
            .scaledToFill()
            .frame(width: width, height: height)
            .clipped()
    }

    @ViewBuilder
    private func fullColour(_ image: Image) -> some View {
        if #available(iOS 18.0, *) {
            image.widgetAccentedRenderingMode(.fullColor)
        } else {
            image
        }
    }
}

struct GardenView: View {
    let moment: Moment

    var body: some View {
        Group {
            if moment.frames.isEmpty {
                Text("open HabitGarden\nto grow your widget ✿")
                    .font(.footnote)
                    .multilineTextAlignment(.center)
                    .foregroundColor(.black)
            } else {
                Loop(frames: moment.frames)
            }
        }
        .containerBackground(Color.white, for: .widget)
    }
}

@main
struct HabitGardenWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "HabitGarden", provider: Gardener()) { GardenView(moment: $0) }
            .configurationDisplayName("My garden")
            .description("Your plants, moving with the wind.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
            .contentMarginsDisabled()
    }
}
