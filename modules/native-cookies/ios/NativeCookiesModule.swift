import ExpoModulesCore
import Foundation

/// Pose un cookie dans HTTPCookieStorage.shared, le magasin utilisé par `fetch` (NSURLSession
/// de React Native). Équivalent iOS du module Android.
public class NativeCookiesModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NativeCookies")

    AsyncFunction("setCookie") { (url: String, cookie: String) -> Bool in
      guard let target = URL(string: url) else { return false }
      let cookies = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": cookie], for: target)
      for item in cookies {
        HTTPCookieStorage.shared.setCookie(item)
      }
      return !cookies.isEmpty
    }
  }
}
