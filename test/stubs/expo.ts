/** Bouchon de test pour `expo` (le paquet tire react-native, illisible sous Node) : seul
 *  `requireOptionalNativeModule` est utilisé par `src/lib`. Le faux module `NativeCookies`
 *  enregistre les cookies posés ; `__nativeModules` permet d'en retirer un (ancien build). */
export const __nativeCookies: { url: string; cookie: string }[] = [];

export const __nativeModules: Record<string, unknown> = {
  NativeCookies: {
    async setCookie(url: string, cookie: string): Promise<boolean> {
      __nativeCookies.push({ url, cookie });
      return true;
    },
  },
};

export function requireOptionalNativeModule<T>(name: string): T | null {
  return (__nativeModules[name] as T | undefined) ?? null;
}
