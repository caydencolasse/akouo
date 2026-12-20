// akouo-apple-ai: a small helper that lets akouo use Apple's on-device language model
// (the Foundation Models framework, macOS 26+, Apple silicon with Apple Intelligence on).
//
//   akouo-apple-ai --status          prints {"available":true|false,"reason":"..."}
//   echo '{"instructions":"...","prompt":"..."}' | akouo-apple-ai
//                                    prints the model's answer
//
// Build: swiftc -O -parse-as-library native/apple-ai/main.swift -o bin/akouo-apple-ai
import Foundation
import FoundationModels

struct Request: Decodable {
    let instructions: String
    let prompt: String
}

func printJSON(_ object: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: object),
       let text = String(data: data, encoding: .utf8) {
        print(text)
    }
}

func fail(_ message: String, code: Int32) -> Never {
    FileHandle.standardError.write(Data(message.utf8))
    exit(code)
}

func unavailableReason() -> String? {
    switch SystemLanguageModel.default.availability {
    case .available:
        return nil
    case .unavailable(.deviceNotEligible):
        return "This Mac can't run Apple Intelligence. It needs Apple silicon (M1 or later)."
    case .unavailable(.appleIntelligenceNotEnabled):
        return "Apple Intelligence is turned off. Turn it on in System Settings → Apple Intelligence & Siri."
    case .unavailable(.modelNotReady):
        return "Apple's model is still downloading. Try again in a few minutes."
    case .unavailable:
        return "Apple's on-device model isn't available right now."
    }
}

@main
struct AppleAI {
    static func main() async {
        if CommandLine.arguments.contains("--status") {
            let reason = unavailableReason()
            printJSON(["available": reason == nil, "reason": reason ?? ""])
            return
        }
        if let reason = unavailableReason() { fail(reason, code: 3) }

        let input = FileHandle.standardInput.readDataToEndOfFile()
        guard let request = try? JSONDecoder().decode(Request.self, from: input) else {
            fail("Expected JSON with instructions and prompt on standard input.", code: 2)
        }
        let session = LanguageModelSession(instructions: request.instructions)
        do {
            let response = try await session.respond(
                to: request.prompt,
                options: GenerationOptions(temperature: 0.1)
            )
            print(response.content)
        } catch {
            fail("Apple's model could not answer: \(error.localizedDescription)", code: 1)
        }
    }
}
