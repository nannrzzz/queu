import Foundation
import Clerk
import TrainonIncCapacitorClerkNative

@MainActor
class ClerkBridgeImpl: NSObject, ClerkBridge {
    private let clerk = Clerk.shared

    func signIn(withEmail email: String, password: String, completion: @escaping (String?, Error?) -> Void) {
        Task { @MainActor in
            do {
                let signIn = try await SignIn.create(strategy: .identifier(email))
                let result = try await signIn.attemptFirstFactor(strategy: .password(password: password))
                if result.status == .complete {
                    if let user = clerk.user { completion(user.id, nil) }
                    else { completion(nil, NSError(domain: "ClerkBridge", code: -1, userInfo: [NSLocalizedDescriptionKey: "Sign in completed but no user found"])) }
                } else {
                    completion(nil, NSError(domain: "ClerkBridge", code: -1, userInfo: [NSLocalizedDescriptionKey: "Sign in not complete"]))
                }
            } catch { completion(nil, error) }
        }
    }

    func signInWithEmailCode(email: String, completion: @escaping (Error?) -> Void) {
        completion(NSError(domain: "ClerkBridge", code: -1, userInfo: [NSLocalizedDescriptionKey: "Email-code sign-in not used in spike"]))
    }

    func verifyEmailCode(code: String, completion: @escaping (Error?) -> Void) {
        completion(NSError(domain: "ClerkBridge", code: -1, userInfo: [NSLocalizedDescriptionKey: "Email-code verify not used in spike"]))
    }

    func signUp(withEmail email: String, password: String, completion: @escaping (String?, Error?) -> Void) {
        Task { @MainActor in
            do {
                _ = try await SignUp.create(strategy: .standard(emailAddress: email, password: password))
                if let user = clerk.user { completion(user.id, nil) }
                else { completion(nil, NSError(domain: "ClerkBridge", code: -1, userInfo: [NSLocalizedDescriptionKey: "Sign up completed but no user found"])) }
            } catch { completion(nil, error) }
        }
    }

    func signOut(completion: @escaping (Error?) -> Void) {
        Task { @MainActor in do { try await clerk.signOut(); completion(nil) } catch { completion(error) } }
    }

    func getToken(completion: @escaping (String?, Error?) -> Void) {
        Task { @MainActor in
            do {
                if let session = clerk.session {
                    if let token = try await session.getToken() { completion(token.jwt, nil) }
                    else { completion(nil, NSError(domain: "ClerkBridge", code: -1, userInfo: [NSLocalizedDescriptionKey: "No token available"])) }
                } else { completion(nil, NSError(domain: "ClerkBridge", code: -1, userInfo: [NSLocalizedDescriptionKey: "No active session"])) }
            } catch { completion(nil, error) }
        }
    }

    func getUser(completion: @escaping ([String: Any]?, Error?) -> Void) {
        Task { @MainActor in
            if let user = clerk.user {
                completion(["id": user.id, "firstName": user.firstName ?? NSNull(), "lastName": user.lastName ?? NSNull(), "emailAddress": user.primaryEmailAddress?.emailAddress ?? NSNull(), "imageUrl": user.imageUrl ?? NSNull(), "username": user.username ?? NSNull()], nil)
            } else { completion(nil, nil) }
        }
    }

    func isSignedIn(completion: @escaping (Bool, Error?) -> Void) {
        Task { @MainActor in completion(clerk.user != nil, nil) }
    }
}
