package expo.modules.nativecookies

import android.webkit.CookieManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Pose un cookie dans le CookieManager d'Android, celui que lit le cookie jar d'OkHttp
 * utilisé par `fetch` (ForwardingCookieHandler de React Native). Un en-tête `Cookie` écrit à la
 * main est remplacé par OkHttp dès que le jar a un cookie pour l'hôte : c'est la seule façon
 * d'ajouter un cookie posé côté navigateur par du JavaScript (`__brs_mit` de BoursoBank).
 */
class NativeCookiesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NativeCookies")

    AsyncFunction("setCookie") { url: String, cookie: String ->
      val manager = CookieManager.getInstance()
      manager.setCookie(url, cookie)
      manager.flush()
      true
    }
  }
}
