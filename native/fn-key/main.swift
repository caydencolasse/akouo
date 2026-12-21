// akouo-keys: tells akouo when the fn (🌐) key goes down and up.
// The keyboard library akouo uses can't see fn on a Mac, so this helper watches it with AppKit
// and prints one word per line: "ready", "down", "up", and "other" when another key is pressed
// while fn is held (fn + arrow keys and the like are shortcuts, not dictation).
// It needs the same Accessibility permission akouo already asks for.
import Cocoa

setvbuf(stdout, nil, _IOLBF, 0)
var fnDown = false

func say(_ word: String) {
    print(word)
    fflush(stdout)
}

NSEvent.addGlobalMonitorForEvents(matching: [.flagsChanged, .keyDown]) { event in
    if event.type == .flagsChanged {
        let down = event.modifierFlags.contains(.function)
        // fn reports keyCode 63; the globe key on newer keyboards 179. Other modifiers keep the flag as it was.
        if down != fnDown && (event.keyCode == 63 || event.keyCode == 179 || !down) {
            fnDown = down
            say(down ? "down" : "up")
        }
    } else if event.type == .keyDown && fnDown {
        say("other")
    }
}

// Quit when akouo does.
DispatchQueue.global().async {
    while readLine() != nil {}
    exit(0)
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
say("ready")
app.run()
