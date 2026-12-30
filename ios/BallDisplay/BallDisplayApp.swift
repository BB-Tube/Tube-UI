import SwiftUI

@main
struct BallDisplayApp: App {
    var body: some Scene {
        WindowGroup {
            SimulatorView()
                .ignoresSafeArea()
                .preferredColorScheme(.dark)
        }
    }
}
