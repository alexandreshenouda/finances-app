/**
 * Accès au module natif local `modules/native-cookies` : pose un cookie dans le magasin de
 * cookies natif que `fetch` utilise (CookieManager d'Android, HTTPCookieStorage d'iOS).
 *
 * Nécessaire quand un site pose un cookie en JavaScript (`document.cookie`) et l'exige ensuite à
 * chaque requête : sur Android, OkHttp remplace un en-tête `Cookie` écrit à la main dès que son
 * cookie jar connaît l'hôte. Absent sur le web et dans un ancien build natif (le module n'y est
 * pas compilé) → `setNativeCookie` lève une erreur explicite.
 */
import { requireOptionalNativeModule } from 'expo';
import i18next from './i18n';

interface NativeCookiesModule {
  setCookie(url: string, cookie: string): Promise<boolean>;
}

/** Le module est-il présent dans ce build natif ? */
export function nativeCookiesAvailable(): boolean {
  return requireOptionalNativeModule<NativeCookiesModule>('NativeCookies') != null;
}

/** Pose `cookie` (syntaxe d'un en-tête `Set-Cookie`) pour `url`. */
export async function setNativeCookie(url: string, cookie: string): Promise<void> {
  const mod = requireOptionalNativeModule<NativeCookiesModule>('NativeCookies');
  if (!mod) throw new Error(i18next.t('errors.module_cookies_absent'));
  const ok = await mod.setCookie(url, cookie);
  if (!ok) throw new Error(i18next.t('errors.cookie_refuse', { url }));
}
