// Draws the app's icon: OpenDive itself, looking out of a tile of light water. It is built together with native/Figure.swift.
// icon <art folder> <folder>: every size macOS wants. icon <art folder> <file.png> <pixels>: one picture, for Windows without the air around it.
import AppKit
import SwiftUI

@main struct Icon {
  @MainActor static func main() {
    let a = CommandLine.arguments
    Figure.folder = URL(fileURLWithPath: a[1])
    func save(_ px: Int, _ full: Bool, _ to: String) {
      let r = ImageRenderer(content: Tile(small: px < 64, full: full)); r.scale = CGFloat(px) / 1024
      try! NSBitmapImageRep(cgImage: r.cgImage!).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: to))
    }
    if a.count > 3 { return save(Int(a[3])!, true, a[2]) }
    for (name, px) in [("16x16", 16), ("16x16@2x", 32), ("32x32", 32), ("32x32@2x", 64), ("128x128", 128), ("128x128@2x", 256), ("256x256", 256), ("256x256@2x", 512), ("512x512", 512), ("512x512@2x", 1024)] { save(px, false, "\(a[2])/icon_\(name).png") }
  }
}

struct Tile: View {
  /// In the sizes of a menu there is only its head. `full`: the tile reaches the edges of the picture.
  let small: Bool, full: Bool
  var body: some View {
    Canvas { c, _ in
      let k: CGFloat = full ? 1024.0 / 824 * 0.985 : 1
      var c = c
      c.translateBy(x: 512, y: 512); c.scaleBy(x: k, y: k); c.translateBy(x: -512, y: -512)
      let box = CGRect(x: 100, y: 100, width: 824, height: 824), tile = Path(roundedRect: box, cornerRadius: 186, style: .continuous)
      if !full { var g = c; g.addFilter(.shadow(color: .black.opacity(0.28), radius: 12, y: 10)); g.fill(tile, with: .color(Color(.sRGB, red: 0.8, green: 0.9, blue: 1))) }
      // Water seen from below: light at the top, deeper towards the bottom.
      c.fill(tile, with: .linearGradient(Gradient(stops: [.init(color: .white, location: 0), .init(color: Color(.sRGB, red: 0.90, green: 0.965, blue: 1), location: 0.42), .init(color: Color(.sRGB, red: 0.62, green: 0.84, blue: 1), location: 1)]), startPoint: CGPoint(x: 512, y: 100), endPoint: CGPoint(x: 512, y: 924)))
      var inside = c
      inside.clip(to: tile)
      if !small {
        for (x, w) in [(CGFloat(240), CGFloat(70)), (470, 110), (740, 60)] {
          inside.fill(Path { $0.addLines([CGPoint(x: x, y: 90), CGPoint(x: x + w, y: 90), CGPoint(x: x + w * 2.4 - 150, y: 924), CGPoint(x: x - 210, y: 924)]); $0.closeSubpath() }, with: .linearGradient(Gradient(colors: [.white.opacity(0.75), .white.opacity(0)]), startPoint: CGPoint(x: 512, y: 100), endPoint: CGPoint(x: 512, y: 880)))
        }
        for (x, y, s) in [(CGFloat(196), CGFloat(330), CGFloat(54)), (232, 236, 34), (836, 250, 44)] { bubble(inside, x, y, s, edge: Color(.sRGB, red: 0.2, green: 0.6, blue: 1)) }
      }
      let unit: CGFloat = small ? 12.6 : 10.3, side = unit * 100
      var p = Figure.Pose()
      if !small { p.right = 76; p.lookX = 0.12 }
      inside.translateBy(x: 512 - 50 * unit, y: (small ? 520 : 508) - (small ? 41 : 42) * unit)
      Figure.draw(inside, side: side, p, Figure.parts(Figure.ocean, side: side, scale: 1), shadow: 0)
      c.stroke(Path(roundedRect: box.insetBy(dx: 3, dy: 3), cornerRadius: 183, style: .continuous), with: .linearGradient(Gradient(colors: [.white.opacity(0.95), .white.opacity(0.35)]), startPoint: CGPoint(x: 512, y: 100), endPoint: CGPoint(x: 512, y: 924)), lineWidth: 6)
    }.frame(width: 1024, height: 1024)
  }
}
