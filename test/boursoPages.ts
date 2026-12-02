/**
 * Pages synthétiques du site client BoursoBank pour `boursobank.test.ts`. Elles reprennent le
 * balisage réel relevé sur un vrai compte (2026-12), anonymisé : identifiants de compte, montants,
 * jetons et hachage d'utilisateur sont inventés. Si BoursoBank change son HTML, mettre ces
 * gabarits à jour depuis une vraie page, pas depuis les expressions régulières du connecteur.
 */

/** Images (base64) des chiffres du clavier virtuel, telles que servies par BoursoBank. */
export const KEYPAD_SVGS: Record<number, string> = {
  0: 'PHN2ZyBlbmFibGUtYmFja2dyb3VuZD0ibmV3IDAgMCA0MiA0MiIgdmlld0JveD0iMCAwIDQyIDQyIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxwYXRoIGQ9Im0yMS41IDZjNC42IDAgNi40IDQuOCA2LjQgOC45cy0xLjggOC45LTYuNCA4LjljLTQuNyAwLTYuNC00LjgtNi40LTguOXMxLjgtOC45IDYuNC04Ljl6bTAgMS40Yy0zLjYgMC00LjggNC00LjggNy42IDAgMy41IDEuMiA3LjYgNC44IDcuNnM0LjgtNCA0LjgtNy42LTEuMi03LjYtNC44LTcuNnoiIGZpbGw9IiMwMDM4ODMiLz48L3N2Zz4=',
  1: 'PHN2ZyBlbmFibGUtYmFja2dyb3VuZD0ibmV3IDAgMCA0MiA0MiIgdmlld0JveD0iMCAwIDQyIDQyIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxwYXRoIGQ9Im0yMC44IDguMy0yLjggMy0uOS0xIDMuOC00aDEuM3YxNy4zaC0xLjV2LTE1LjN6IiBmaWxsPSIjMDAzODgzIi8+PC9zdmc+',
  2: 'PHN2ZyBlbmFibGUtYmFja2dyb3VuZD0ibmV3IDAgMCA0MiA0MiIgdmlld0JveD0iMCAwIDQyIDQyIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxnIGZpbGw9IiMwMDM4ODMiPjxnIGVuYWJsZS1iYWNrZ3JvdW5kPSJuZXciPjxwYXRoIGQ9Im0xMy45IDM1LjloLTMuNmwtLjYgMS42aC0xbDIuOS03LjJoMS4xbDIuOSA3LjJoLTF6bS0zLjMtLjhoM2wtMS41LTMuOXoiLz48cGF0aCBkPSJtMTguNyAzMC4zaDMuMmMxLjIgMCAyIC44IDIgMS44IDAgLjktLjYgMS41LTEuMyAxLjYuOC4xIDEuNC45IDEuNCAxLjggMCAxLjItLjggMS45LTIuMSAxLjloLTMuM3YtNy4xem0zIDMuMWMuOCAwIDEuMi0uNSAxLjItMS4yIDAtLjYtLjQtMS4yLTEuMi0xLjJoLTIuMnYyLjNoMi4yem0wIDMuM2MuOCAwIDEuMy0uNSAxLjMtMS4ycy0uNS0xLjItMS4zLTEuMmgtMi4ydjIuNWgyLjJ6Ii8+PHBhdGggZD0ibTI3LjMgMzMuOWMwLTIuMiAxLjYtMy43IDMuNy0zLjcgMS4zIDAgMi4yLjYgMi43IDEuNGwtLjguNGMtLjQtLjYtMS4yLTEtMi0xLTEuNiAwLTIuOCAxLjItMi44IDIuOXMxLjIgMi45IDIuOCAyLjljLjggMCAxLjYtLjQgMi0xbC44LjRjLS42LjgtMS41IDEuNC0yLjcgMS40LTIuMSAwLTMuNy0xLjUtMy43LTMuN3oiLz48L2c+PHBhdGggZD0ibTE1LjkgMjIuM2M1LjktNC43IDkuOC04LjEgOS44LTExLjQgMC0yLjUtMi0zLjUtMy45LTMuNS0yLjEgMC0zLjguOS00LjcgMi4zbC0xLS45YzEuMi0xLjggMy4zLTIuOCA1LjctMi44IDIuNSAwIDUuNCAxLjQgNS40IDQuOSAwIDMuOC00IDcuMy05IDExLjNoOS4xdjEuM2gtMTEuNHoiLz48L2c+PC9zdmc+',
  3: 'PHN2ZyBlbmFibGUtYmFja2dyb3VuZD0ibmV3IDAgMCA0MiA0MiIgdmlld0JveD0iMCAwIDQyIDQyIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxnIGZpbGw9IiMwMDM4ODMiPjxnIGVuYWJsZS1iYWNrZ3JvdW5kPSJuZXciPjxwYXRoIGQ9Im0xMC4yIDMwLjNoMi41YzIuMiAwIDMuNyAxLjYgMy43IDMuNnMtMS41IDMuNi0zLjcgMy42aC0yLjV6bTIuNSA2LjRjMS43IDAgMi44LTEuMiAyLjgtMi44IDAtMS41LTEtMi44LTIuOC0yLjhoLTEuNnY1LjZ6Ii8+PHBhdGggZD0ibTE5LjkgMzAuM2g0Ljd2LjhoLTMuOHYyLjNoMy43di44aC0zLjd2Mi41aDMuOHYuOGgtNC43eiIvPjxwYXRoIGQ9Im0yOC4xIDMwLjNoNC43di44aC0zLjh2Mi4zaDMuN3YuOGgtMy43djMuM2gtLjl6Ii8+PC9nPjxwYXRoIGQ9Im0xNi4zIDIwLjFjMSAxLjQgMi42IDIuNCA0LjggMi40IDIuNyAwIDQuMy0xLjQgNC4zLTMuNyAwLTIuNS0yLTMuNS00LjYtMy41LS43IDAtMS4zIDAtMS42IDB2LTEuM2gxLjZjMi4zIDAgNC40LTEgNC40LTMuMyAwLTIuMS0xLjktMy4zLTQuMS0zLjMtMiAwLTMuNC44LTQuNiAyLjJsLS45LS45YzEuMi0xLjUgMy4xLTIuNyA1LjYtMi43IDMgMCA1LjYgMS42IDUuNiA0LjYgMCAyLjYtMi4yIDMuOC0zLjcgNCAxLjUuMiA0IDEuNCA0IDQuM3MtMi4xIDQuOS01LjggNC45Yy0yLjggMC00LjktMS4zLTUuOS0yLjl6Ii8+PC9nPjwvc3ZnPg==',
  4: 'PHN2ZyBlbmFibGUtYmFja2dyb3VuZD0ibmV3IDAgMCA0MiA0MiIgdmlld0JveD0iMCAwIDQyIDQyIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxnIGZpbGw9IiMwMDM4ODMiPjxnIGVuYWJsZS1iYWNrZ3JvdW5kPSJuZXciPjxwYXRoIGQ9Im0xMy42IDMwLjJjMS4zIDAgMi4yLjYgMi44IDEuM2wtLjcuNWMtLjUtLjYtMS4yLTEtMi4xLTEtMS42IDAtMi44IDEuMi0yLjggMi45czEuMiAyLjkgMi44IDIuOWMuOSAwIDEuNi0uNCAxLjktLjh2LTEuNWgtMi41di0uOGgzLjR2Mi42Yy0uNy43LTEuNiAxLjItMi44IDEuMi0yIDAtMy43LTEuNS0zLjctMy43czEuNy0zLjYgMy43LTMuNnoiLz48cGF0aCBkPSJtMjUuMSAzNC4yaC00LjJ2My4zaC0uOXYtNy4yaC45djMuMWg0LjJ2LTMuMWguOXY3LjJoLS45eiIvPjxwYXRoIGQ9Im0yOS44IDMwLjNoLjl2Ny4yaC0uOXoiLz48L2c+PHBhdGggZD0ibTIzLjYgMTguOGgtOC4ydi0xLjNsNy43LTExLjJoMnYxMS4yaDIuNXYxLjNoLTIuNXY0LjdoLTEuNXptLTYuNy0xLjNoNi43di05Ljd6Ii8+PC9nPjwvc3ZnPg==',
  5: 'PHN2ZyBlbmFibGUtYmFja2dyb3VuZD0ibmV3IDAgMCA0MiA0MiIgdmlld0JveD0iMCAwIDQyIDQyIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxnIGZpbGw9IiMwMDM4ODMiPjxnIGVuYWJsZS1iYWNrZ3JvdW5kPSJuZXciPjxwYXRoIGQ9Im0xMS42IDM2LjFjLjMuNC43LjcgMS40LjcuOSAwIDEuNC0uNiAxLjQtMS41di01aC45djVjMCAxLjYtMSAyLjMtMi4zIDIuMy0uOCAwLTEuNC0uMi0xLjktLjh6Ii8+PHBhdGggZD0ibTIwLjcgMzQuMy0uNy44djIuNGgtLjl2LTcuMmguOXYzLjdsMy4yLTMuN2gxLjFsLTMgMy40IDMuMiAzLjhoLTEuMXoiLz48cGF0aCBkPSJtMjcuNyAzMC4zaC45djYuNGgzLjR2LjhoLTQuMnYtNy4yeiIvPjwvZz48cGF0aCBkPSJtMTcuNCAyMC4xYzEuMSAxLjYgMi42IDIuNSA0LjggMi41IDIuNSAwIDQuMy0xLjggNC4zLTQuMiAwLTIuNi0xLjgtNC4yLTQuMy00LjItMS42IDAtMi45LjUtNC4yIDEuN2wtMS0uNnYtOWgxMHYxLjNoLTguNXY2LjhjLjktLjggMi4zLTEuNiA0LjEtMS42IDIuOSAwIDUuNSAxLjkgNS41IDUuNSAwIDMuNC0yLjYgNS42LTUuOCA1LjYtMi45IDAtNC42LTEuMS01LjgtMi44eiIvPjwvZz48L3N2Zz4=',
  6: 'PHN2ZyBlbmFibGUtYmFja2dyb3VuZD0ibmV3IDAgMCA0MiA0MiIgdmlld0JveD0iMCAwIDQyIDQyIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxnIGZpbGw9IiMwMDM4ODMiPjxnIGVuYWJsZS1iYWNrZ3JvdW5kPSJuZXciPjxwYXRoIGQ9Im0xMy45IDMxLjYtMi40IDUuOWgtLjRsLTIuNC01Ljl2NS45aC0uOXYtNy4yaDEuM2wyLjIgNS40IDIuMi01LjRoMS4zdjcuMmgtLjl6Ii8+PHBhdGggZD0ibTE5LjUgMzEuOHY1LjdoLS45di03LjJoLjlsNC4xIDUuNnYtNS42aC45djcuMmgtLjl6Ii8+PHBhdGggZD0ibTMxLjcgMzAuMmMyLjEgMCAzLjYgMS42IDMuNiAzLjdzLTEuNCAzLjctMy42IDMuN2MtMi4xIDAtMy42LTEuNi0zLjYtMy43czEuNC0zLjcgMy42LTMuN3ptMCAuOGMtMS43IDAtMi43IDEuMi0yLjcgMi45czEgMi45IDIuNiAyLjkgMi42LTEuMiAyLjYtMi45Yy4xLTEuNy0uOS0yLjktMi41LTIuOXoiLz48L2c+PHBhdGggZD0ibTIyLjYgNmMyLjMgMCAzLjYuOSA0LjcgMi4ybC0uOSAxLjFjLS44LTEuMS0xLjktMS45LTMuOC0xLjktMy43IDAtNS4xIDMuOS01LjEgNy42di44Yy43LTEuMiAyLjctMi45IDUtMi45IDMuMSAwIDUuNiAxLjggNS42IDUuNSAwIDIuOC0yLjEgNS41LTUuOCA1LjUtNC43IDAtNi4zLTQuMy02LjMtOC45IDAtNC41IDEuOC05IDYuNi05em0tLjMgOC4yYy0xLjkgMC0zLjcgMS4yLTQuNyAzIC4yIDIuNCAxLjQgNS40IDQuNyA1LjQgMyAwIDQuMy0yLjMgNC4zLTQuMSAwLTIuOS0xLjgtNC4zLTQuMy00LjN6Ii8+PC9nPjwvc3ZnPg==',
  7: 'PHN2ZyBlbmFibGUtYmFja2dyb3VuZD0ibmV3IDAgMCA0MiA0MiIgdmlld0JveD0iMCAwIDQyIDQyIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxnIGZpbGw9IiMwMDM4ODMiPjxnIGVuYWJsZS1iYWNrZ3JvdW5kPSJuZXciPjxwYXRoIGQ9Im01IDMwLjRoMi45YzEuNCAwIDIuMiAxIDIuMiAyLjJzLS44IDIuMi0yLjIgMi4yaC0ydjIuOWgtLjl6bTIuOC44aC0xLjl2Mi44aDEuOWMuOSAwIDEuNC0uNiAxLjQtMS40cy0uNS0xLjQtMS40LTEuNHoiLz48cGF0aCBkPSJtMTkuMyAzNi43LjcuNy0uNi41LS43LS43Yy0uNS4zLTEuMi41LTEuOS41LTIuMSAwLTMuNi0xLjYtMy42LTMuN3MxLjQtMy43IDMuNi0zLjdjMi4xIDAgMy42IDEuNiAzLjYgMy43LS4xIDEuMS0uNCAyLTEuMSAyLjd6bS0xLjItLjEtMS0xLjEuNi0uNSAxIDEuMWMuNC0uNS43LTEuMi43LTIgMC0xLjctMS0yLjktMi42LTIuOXMtMi42IDEuMi0yLjYgMi45IDEgMi45IDIuNiAyLjljLjUtLjEuOS0uMiAxLjMtLjR6Ii8+PHBhdGggZD0ibTI2LjIgMzQuOGgtMS40djIuOWgtLjl2LTcuMmgyLjljMS4zIDAgMi4yLjggMi4yIDIuMiAwIDEuMy0uOSAyLTEuOSAyLjFsMS45IDIuOWgtMXptLjQtMy42aC0xLjl2Mi44aDEuOWMuOCAwIDEuNC0uNiAxLjQtMS40LjEtLjgtLjUtMS40LTEuNC0xLjR6Ii8+PHBhdGggZD0ibTMyLjcgMzUuOWMuNS41IDEuMiAxIDIuMyAxIDEuMyAwIDEuNy0uNyAxLjctMS4yIDAtLjktLjktMS4xLTEuOC0xLjQtMS4yLS4zLTIuNC0uNi0yLjQtMiAwLTEuMiAxLjEtMiAyLjUtMiAxLjEgMCAxLjkuNCAyLjUgMWwtLjcuN2MtLjUtLjYtMS4zLS45LTIuMS0uOS0uOSAwLTEuNS41LTEuNSAxLjEgMCAuNy44LjkgMS43IDEuMiAxLjIuMyAyLjUuNyAyLjUgMi4yIDAgMS0uNyAyLjEtMi42IDIuMS0xLjIgMC0yLjItLjUtMi44LTEuMXoiLz48L2c+PHBhdGggZD0ibTI0LjkgNy42aC05LjV2LTEuM2gxMS4zdjFsLTcuNCAxNi4yaC0xLjZ6Ii8+PC9nPjwvc3ZnPg==',
  8: 'PHN2ZyBlbmFibGUtYmFja2dyb3VuZD0ibmV3IDAgMCA0MiA0MiIgdmlld0JveD0iMCAwIDQyIDQyIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxnIGZpbGw9IiMwMDM4ODMiPjxnIGVuYWJsZS1iYWNrZ3JvdW5kPSJuZXciPjxwYXRoIGQ9Im0xMS44IDMxLjFoLTIuM3YtLjhoNS40di44aC0yLjN2Ni40aC0uOXYtNi40eiIvPjxwYXRoIGQ9Im0xOC4zIDMwLjNoLjl2NC40YzAgMS4zLjcgMi4xIDIgMi4xczItLjggMi0yLjF2LTQuNGguOXY0LjRjMCAxLjgtMSAyLjktMi45IDIuOXMtMi45LTEuMi0yLjktMi45eiIvPjxwYXRoIGQ9Im0yNy4yIDMwLjNoMWwyLjQgNi4yIDIuNC02LjJoMWwtMi45IDcuMmgtMS4xeiIvPjwvZz48cGF0aCBkPSJtMjAuMyAxNC43Yy0yLS41LTQtMS45LTQtNC4yIDAtMy4xIDIuOC00LjUgNS42LTQuNSAyLjcgMCA1LjYgMS40IDUuNiA0LjUgMCAyLjMtMiAzLjYtNCA0LjIgMi4yLjYgNC4zIDIuMiA0LjMgNC42IDAgMi44LTIuNSA0LjYtNS44IDQuNnMtNS45LTEuOC01LjktNC42Yy0uMS0yLjUgMi00LjEgNC4yLTQuNnptMS42LjZjLTEuMS4xLTQuNCAxLjItNC40IDMuOCAwIDIuMSAyLjEgMy40IDQuNCAzLjRzNC40LTEuMyA0LjQtMy40YzAtMi42LTMuNC0zLjYtNC40LTMuOHptMC03LjljLTIuMyAwLTQuMSAxLjItNC4xIDMuMyAwIDIuNCAzLjEgMy4yIDQuMSAzLjQgMS4xLS4yIDQuMS0xIDQuMS0zLjQgMC0yLjEtMS44LTMuMy00LjEtMy4zeiIvPjwvZz48L3N2Zz4=',
  9: 'PHN2ZyBlbmFibGUtYmFja2dyb3VuZD0ibmV3IDAgMCA0MiA0MiIgdmlld0JveD0iMCAwIDQyIDQyIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxnIGZpbGw9IiMwMDM4ODMiPjxnIGVuYWJsZS1iYWNrZ3JvdW5kPSJuZXciPjxwYXRoIGQ9Im03LjYgMzEuNy0xLjYgNS44aC0xbC0yLTcuMmgxbDEuNiA2IDEuNi02aC44bDEuNiA2IDEuNi02aDFsLTIgNy4yaC0xeiIvPjxwYXRoIGQ9Im0xOCAzNC40LTIuMyAzLjFoLTEuMWwyLjgtMy43LTIuNi0zLjVoMS4xbDIuMSAyLjkgMi4xLTIuOWgxLjFsLTIuNiAzLjUgMi44IDMuN2gtMS4xeiIvPjxwYXRoIGQ9Im0yNi42IDM0LjUtMi44LTQuMWgxbDIuMiAzLjMgMi4yLTMuM2gxbC0yLjggNC4xdjNoLS45di0zeiIvPjxwYXRoIGQ9Im0zMy4xIDM2LjggNC01LjZoLTR2LS44aDUuMnYuN2wtNCA1LjZoNC4xdi44aC01LjJ2LS43eiIvPjwvZz48cGF0aCBkPSJtMTcuNyAyMC42Yy44IDEuMSAxLjkgMS45IDMuOCAxLjkgMy44IDAgNS4xLTQgNS4xLTcuNnYtLjhjLS44IDEuMi0yLjcgMi45LTUuMSAyLjktMy4xIDAtNS42LTEuOC01LjYtNS41LjEtMi44IDIuMi01LjUgNS45LTUuNSA0LjcgMCA2LjMgNC4zIDYuMyA4LjkgMCA0LjQtMS44IDguOS02LjYgOC45LTIuMyAwLTMuNi0uOS00LjYtMi4yem00LjEtMTMuMmMtMyAwLTQuMyAyLjMtNC4zIDQuMSAwIDIuOCAxLjkgNC4yIDQuMyA0LjIgMS45IDAgMy43LTEuMiA0LjctMy0uMi0yLjMtMS40LTUuMy00LjctNS4zeiIvPjwvZz48L3N2Zz4=',
};

/** Ordre d'affichage relevé sur une vraie page : clé du bouton → chiffre dessiné. */
export const KEYPAD_LAYOUT: [string, number][] = [
  ['WFJ', 9],
  ['PXM', 6],
  ['ZLR', 5],
  ['BWE', 4],
  ['ZEF', 7],
  ['AEC', 2],
  ['EAE', 1],
  ['NXS', 3],
  ['WFQ', 0],
  ['GKY', 8],
];

export const BRS_MIT = 'e880d1ce10978a6caca120189e9edc40';
export const FORM_TOKEN = '0cbdee36bf720f27.79Vls9GeSH1dUfHekC6G_C4SuJacgPb5gjqGY';
export const CHALLENGE = '_1_D4l3k_eJwBkAFv_km3-mLb7md6R_WyQHEPeuXVTDZFljA4DJowQt7KT';
export const USER_HASH = '61d55b52615fbdf';
export const API_URL = 'https://api.boursobank.com/services/api/v1.7';
export const CAV_ID = 'e2f509c466f5294f15abd873dbbf8a62';
export const ORD_ID = 'd4e4fd4067b6d4d0b538a15e42238ef9';
export const PEA_ID = 'a22217240487004d13c8a6b5da422bbf';
export const LDD_ID = '0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e';

/** Première réponse de `/connexion/` : pose `__brs_mit` en JavaScript puis recharge. */
export function cookiePage(mit = BRS_MIT): string {
  return `<!DOCTYPE html>
<html>
    <head>
        <title>Espace Client et connexion Compte BoursoBank (ex-Boursorama Banque)</title>
        <script type="text/javascript">
        document.cookie="__brs_mit=${mit}; domain=." + window.location.hostname + "; path=/; ";
        window.location.reload();
        </script>
    </head>
    <body>
    </body>
</html>`;
}

function brsConfig(userHash: string | null): string {
  const hash = userHash ? `"USER_HASH": "${userHash}",` : '';
  return `<script>
    window.BRS_CONFIG = {"API_HOST": "api.boursobank.com","API_PATH": "\\/services\\/api\\/v1.7","API_URL": "${API_URL.replace(/\//g, '\\/')}","LOCALE": "fr-FR",${hash}"APPLICATION_NAME": "web_fr_front_20","MARKETING_NAME": "BoursoBank"};
    window.$defer = [];
</script>`;
}

/** Seconde réponse de `/connexion/` : formulaire avec son jeton CSRF. */
export function loginPage(token = FORM_TOKEN): string {
  return `<html><head>${brsConfig(null)}</head><body>
<form data-login-form-ajax-login-password-path="/connexion/saisie-mot-de-passe" data-login-form-ajax-login-check-path="/connexion/login-status">
<input  id="form_ajx" type="hidden" class="c-field__input" data-brs-text-input="data-brs-text-input" name="form[ajx]" value="1" >
<input  data-matrix-random-challenge="1" id="form_matrixRandomChallenge" type="hidden" class="c-field__input" data-brs-text-input="data-brs-text-input" name="form[matrixRandomChallenge]" value="" >
<input  id="form__token" type="hidden" class="c-field__input" data-brs-text-input="data-brs-text-input" name="form[_token]" value="${token}" >
<hx:include src="/connexion/clavier-virtuel"></hx:include>
</form></body></html>`;
}

/** Clavier virtuel (`/connexion/clavier-virtuel?_hinclude=1`). */
export function keypadPage(
  layout: [string, number][] = KEYPAD_LAYOUT,
  svgs: Record<number, string> = KEYPAD_SVGS,
  challenge: string | null = CHALLENGE
): string {
  const buttons = layout
    .map(
      ([key, digit], i) => `<li data-matrix-list-item data-matrix-list-item-index="${i}">
 <button type="button"
 data-matrix-key="${key}"
 class="sasmap__key"
 >
 <img alt="" class="sasmap__img" src="data:image/svg+xml;base64, ${svgs[digit]}">
 </button>
 </li>`
    )
    .join('\n');
  const script = challenge
    ? `<script>
 $(function () {
 $("[data-matrix-random-challenge]").val("${challenge}")
 })
 </script>`
    : '';
  return `<div class="login-matrix">
 <button role="switch" type="button" class="c-switch__button-wrapper" aria-checked="false"></button>
 <div class="sasmap" data-matrix data-matrix-random-challenge-selector="[data-matrix-random-challenge]" data-matrix-sound-path="/connexion/clavier-virtuel/son">
 <ul class="sasmap__list">
${buttons}
 </ul>
 ${script}
 </div>
</div>`;
}

/** Tableau de bord d'un client connecté. */
export function dashboardPage(userHash: string | null = USER_HASH): string {
  return `<html><head>${brsConfig(userHash)}</head><body>
<a class="c-link" href="/se-deconnecter" title="Se déconnecter">Déconnexion</a>
<hx:include src="/dashboard/liste-comptes?rumroute=dashboard.new_accounts"></hx:include>
</body></html>`;
}

/** Page d'accueil quand une validation est demandée (renvoi vers /securisation). */
export function securisationRedirectPage(): string {
  return `<html><head><meta http-equiv="refresh" content="0;url=/securisation"></head><body>
<a href="/securisation">Continuer</a></body></html>`;
}

/** Page `/securisation/validation` (défi « web to app » ou autre). */
export function validationPage(type: 'webtoapp' | 'sms' = 'webtoapp', withPayload = true): string {
  const payload = {
    challenges: [
      {
        type: `brs-otp-${type}`,
        parameters: {
          formScreen: {
            actions: {
              check: { api: { params: { resourceId: 'otp-1234', formState: 'state-abc' } } },
            },
          },
        },
      },
    ],
  };
  const attr = withPayload ? ` data-strong-authentication-payload="${JSON.stringify(payload).replace(/"/g, '&quot;')}"` : '';
  return `<html><head>${brsConfig(USER_HASH)}</head><body>
<div class="brs-otp-${type}"${attr}></div>
<form><input  id="form__token" type="hidden" name="form[_token]" value="mfa-token" ></form>
</body></html>`;
}

function accountItem(path: string, id: string, label: string, balance: string, bank = 'BoursoBank'): string {
  return `<li class="c-panel__item c-info-box__item" data-brs-filterable>
 <a class="c-info-box__link-wrapper" href="/compte/${path}/${id}/" aria-label="Détails du compte ${label} - Solde : ${balance}" title="${label}" >
 <span class="c-info-box__account">
 <span class="c-info-box__account-label" data-account-label="${id}" data-brs-list-item-label> ${label} </span>
 <span class="c-info-box__account-balance c-info-box__account-balance--positive c-info-box__account-balance--loaded"> ${balance} </span>
 </span>
 <span class="c-info-box__account-sub-label " data-brs-list-item-label> ${bank} </span>
 </a>
 </li>`;
}

function panel(summary: string, title: string, items: string): string {
  return `<div class="c-panel c-panel--primary o-vertical-interval-bottom-medium" id="panel-${summary}">
 <div class="c-panel__header"><div class="c-panel__header-content">
 <h2 class="c-panel__title"> ${title} </h2> <span class="c-panel__subtitle"> 1 234,56 € </span>
 </div></div>
 <div class="c-panel__body"><div class="c-panel__no-animation-glitch">
 <ul class="c-info-box " aria-label="${title} - Total : 1 234,56 €" role="list" data-brs-list-header data-summary-${summary}>
${items}
 </ul></div></div></div>`;
}

/** Liste des comptes (`/dashboard/liste-comptes`) : courant, épargne, titres, crédits, avantages. */
export function accountListPage(): string {
  const promo = `<li class="c-panel__item c-info-box__item is-active" data-brs-filterable>
 <a class="c-info-box__link-wrapper" href="/souscription/client/decouvert-autorise/domiciliation" aria-label="Découvrir Découvert autorisé - Solde : 0,00 €" title="Découvert autorisé" >
 <span class="c-info-box__account"><span class="c-info-box__account-label" data-brs-list-item-label> Découvert autorisé </span></span>
 <span class="c-info-box__account-sub-label c-info-box__account-before-sub-label" data-brs-list-item-label> Vous pouvez obtenir jusqu'à 10000 € </span>
 </a></li>`;
  return [
    panel(
      'bank',
      'Mon compte bancaire',
      [
        promo,
        accountItem('cav', CAV_ID, 'Compte courant', '20&nbsp;810,50 €'),
        // Compte d'une autre banque agrégé par BoursoBank : ignoré.
        accountItem('cav', '9999aaaa9999aaaa9999aaaa9999aaaa', 'Compte de chèques ****0102', '500,40 €', 'CIC'),
      ].join('\n')
    ),
    panel('savings', 'Mon épargne', accountItem('epargne/ldd', LDD_ID, 'LDD Solidaire', '11 010,00 €')),
    panel(
      'trading',
      'Mes placements financiers',
      [accountItem('ord', ORD_ID, 'Compte titres', '1 520,00 €'), accountItem('pea', PEA_ID, 'PEA', '30 250,75 €')].join('\n')
    ),
    panel('loan', 'Mes crédits', accountItem('credit/immo', 'c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0', 'Prêt immobilier', '−94 959,82 €')),
    `<script> $(function () { var $tradingPanel = $("[data-summary-trading]"); }); </script>`,
    // Le compte-titres est répété plus bas (encart publicitaire) : ne doit pas être dédoublé.
    `<div class="np6-left">${accountItem('ord', ORD_ID, 'Compte titres', '1 520,00 €')}</div>`,
  ].join('\n');
}

const money = (value: number, currency: string | null = 'EUR') =>
  currency ? { currency, decimals: 2, value } : { decimals: 2, value };

/** Position du résumé trading (forme relevée sur un vrai compte). */
export function position(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    actions: [],
    alerts: 0,
    amount: money(1_045),
    buyingPrice: money(95.2),
    currency: 'EUR',
    delay: 'D',
    exchangeCode: 'PAR',
    flags: ['tradable'],
    gainLoss: money(93),
    gainLossPercent: money(9.77, null),
    isin: 'FR0010315770',
    label: 'AMUNDI MSCI WORLD',
    last: money(104.5),
    lastMovementDate: '2024-10-24',
    permalink: 'https://bourse.boursobank.com/cours/1rTCW8/',
    quantity: { decimals: 0, value: 10 },
    symbol: '1rTCW8',
    var: money(0.4, null),
    ...over,
  };
}

/** Résumé d'un compte-titres / PEA (`trading/accounts/summary/<id>`). */
export function tradingSummary(
  positions: Record<string, unknown>[] = [position()],
  account: Record<string, unknown> = {}
): unknown[] {
  return [
    {
      id: 'account',
      label: '',
      account: {
        activationDate: '2022-02-18',
        balance: money(475),
        cash: money(475),
        contribution: 1_400,
        currency: 'EUR',
        name: 'Compte titres',
        reference: '00012345678',
        total: money(1_520),
        typeCategory: 'TRADING',
        valuation: money(1_045),
        ...account,
      },
    },
    { id: 'positions', label: 'Positions au comptant', count: positions.length, positions },
    { id: 'liquidations', label: 'Engagements en liquidation', count: 0, liquidations: [] },
  ];
}
