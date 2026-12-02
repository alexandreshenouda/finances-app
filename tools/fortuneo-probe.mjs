#!/usr/bin/env node
/**
 * Sonde Fortuneo — à lancer SUR SON PROPRE COMPTE pour vérifier les points du connecteur
 * (`src/lib/connectors/fortuneo.ts`) déduits du code web sans réponse réelle :
 *   1. la forme de `market-account/v2/accounts/{id}/portfolio` (positions PEA / CTO) ;
 *   2. le comportement des redirections (`authorize`, `authorization-code`) ;
 *   3. les cookies posés par `token` et la durée de session.
 *
 * Usage : node tools/fortuneo-probe.mjs [dossier-de-sortie]
 * Identifiant, mot de passe et code SMS sont demandés au clavier (jamais en argument).
 *
 * Sortie console : uniquement la STRUCTURE des réponses (clés et types, aucune valeur) —
 * c'est ce qu'il faut partager pour ajuster le connecteur. Les réponses complètes sont
 * écrites dans le dossier de sortie (par défaut un dossier temporaire) : elles contiennent
 * vos données personnelles, ne les publiez pas.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

const PORTAL = 'https://mabanque.fortuneo.fr';
const REDIRECT_URI = `${PORTAL}/mon-espace`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const outDir = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'fortuneo-probe-'));
mkdirSync(outDir, { recursive: true });
let rl = createInterface({ input: process.stdin, output: process.stdout });

/**
 * Saisie masquée (mot de passe, code SMS). readline réaffiche chaque touche même en pause : on le
 * ferme, on lit stdin en mode brut sans écho, puis on le rouvre.
 */
function askHidden(prompt) {
  rl.close();
  process.stdout.write(prompt);
  const stdin = process.stdin;
  const raw = !!stdin.isTTY;
  if (raw) stdin.setRawMode(true);
  return new Promise((resolve, reject) => {
    let value = '';
    const done = () => {
      stdin.off('data', onData);
      if (raw) stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write('\n');
      rl = createInterface({ input: process.stdin, output: process.stdout });
    };
    const onData = (buf) => {
      for (const ch of buf.toString('utf8')) {
        if (ch === '\r' || ch === '\n') {
          done();
          return resolve(value);
        }
        if (ch === '\u0003') {
          done();
          return reject(new Error('saisie annulée'));
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
    stdin.resume();
  });
}

/** Structure d'une valeur JSON (clés, types, longueur des tableaux), sans aucune donnée. */
function shape(v, depth = 0) {
  if (Array.isArray(v)) return v.length === 0 ? '[]' : `[${v.length}× ${shape(v[0], depth + 1)}]`;
  if (v && typeof v === 'object') {
    if (depth > 9) return '{…}';
    return `{ ${Object.entries(v).map(([k, x]) => `${k}: ${shape(x, depth + 1)}`).join(', ')} }`;
  }
  return v === null ? 'null' : typeof v;
}

const cookies = new Map();
function keepCookies(res) {
  for (const raw of res.headers.getSetCookie()) {
    const [pair] = raw.split(';');
    const eq = pair.indexOf('=');
    if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}
const cookieHeader = () => [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');

let env;
async function call(path, init = {}) {
  const url = path.startsWith('http') ? path : `${env.apigeeUrl}${path}`;
  const res = await fetch(url, {
    redirect: 'manual',
    ...init,
    headers: { 'User-Agent': UA, Origin: PORTAL, Referer: `${PORTAL}/`, apikey: env.apigeeApiKey, Cookie: cookieHeader(), ...init.headers },
  });
  keepCookies(res);
  return res;
}

function save(name, data) {
  writeFileSync(join(outDir, `${name}.json`), JSON.stringify(data, null, 2));
  console.log(`\n## ${name}\n${shape(data)}`);
}

const hashParams = (u) => new URLSearchParams((u ?? '').split('#')[1] ?? (u ?? '').split('?')[1] ?? '');

try {
  env = await (await fetch(`${PORTAL}/env.json`)).json();
  const verifier = randomBytes(32).toString('hex');
  const challenge = createHash('sha256').update(verifier).digest('base64');

  const auth = await call(
    `/oauth-pkce/authorize?client_id=${env.apigeeApiKey}&response_type=code&code_challenge_method=S256&code_challenge=${encodeURIComponent(challenge)}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&error_uri=${encodeURIComponent(REDIRECT_URI)}`
  );
  const sessionId = hashParams(auth.headers.get('location')).get('session_id');
  console.log(`authorize → HTTP ${auth.status}, session_id ${sessionId ? 'trouvé dans le fragment du Location' : 'ABSENT'}`);
  if (!sessionId) throw new Error('pas de session_id');

  const accessCode = (await rl.question('Identifiant Fortuneo : ')).trim();
  const password = await askHidden('Mot de passe : ');
  const post = (form) =>
    call(`/oauth-pkce/authorization-code?session_id=${sessionId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
    });

  let res = await post({ access_code: accessCode, password, space: 'PART' });
  console.log(`authorization-code → HTTP ${res.status}, Location ${res.headers.get('location') ? 'présent' : 'absent'}`);
  if (res.status === 403) {
    const sca = await res.json();
    console.log(`SCA : ${shape(sca)}`);
    const media = sca.sca_medias[0];
    const otp = await call('/security/operation/otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sca.sca_tmp_token}` },
      body: JSON.stringify({ operationId: sca.operationId, valueMedia: media.numero_crypte, typeMedia: media.type_media, template: 'FTOFROTP' }),
    });
    console.log(`otp → HTTP ${otp.status}`);
    const code = (await askHidden(`Code SMS (envoyé au ${media.numero_masque}) : `)).trim();
    res = await post({ access_code: accessCode, password: code, space: 'PART', authenticationMethod: media.type_media, operationId: sca.operationId });
    console.log(`authorization-code (SMS) → HTTP ${res.status}, Location ${res.headers.get('location') ? 'présent' : 'absent'}`);
  }
  const authCode = hashParams(res.headers.get('location')).get('code');
  if (!authCode) throw new Error(`pas de code (HTTP ${res.status}) : ${(await res.text()).slice(0, 300)}`);

  const token = await call('/oauth-pkce/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: authCode, rememberMe: 'false', client_id: env.apigeeApiKey, grant_type: 'authorization_code', redirect_uri: REDIRECT_URI, code_verifier: verifier }).toString(),
  });
  console.log(`token → HTTP ${token.status}, cookies : ${[...cookies.keys()].join(', ')}`);
  console.log(`set-cookie (attributs seuls) : ${token.headers.getSetCookie().map((c) => c.split(';').slice(1).join(';').trim()).join(' | ')}`);
  save('token', await token.json().catch(() => null));

  const gql = async (query, variables = {}) =>
    (await call('/account-items-bff/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) })).json();
  const ACC = 'accounts { id webId label accountNumber type { label value } balance { amount currency } }';
  const equipment = await gql(
    `query Equipment { equipment { financialPortfolio { lifeInsurance { ${ACC.replace(' webId', '')} } retirementSavingsPlan { ${ACC.replace(' webId', '')} } shareSavingsPlan { ${ACC} } ordinarySecurities { ${ACC.replace(' webId', '')} } cash { ${ACC.replace(' webId', '')} } } banking { current { ${ACC.replace(' webId', '')} } savings { ${ACC.replace(' webId', '')} } } } }`
  );
  save('equipment', equipment);

  const fp = equipment?.data?.equipment?.financialPortfolio ?? {};
  for (const a of [...(fp.lifeInsurance?.accounts ?? []), ...(fp.retirementSavingsPlan?.accounts ?? [])]) {
    const r = await call(`/life-insurance/v1/accounts/${a.id}`);
    save(`life-${a.type?.value}-${r.status}`, await r.json().catch(() => null));
  }
  for (const a of [...(fp.shareSavingsPlan?.accounts ?? []), ...(fp.ordinarySecurities?.accounts ?? [])]) {
    for (const id of new Set([a.id, a.webId].filter(Boolean))) {
      const r = await call(`/market-account/v2/accounts/${id}/portfolio`);
      save(`portfolio-${a.type?.value}-${id === a.id ? 'id' : 'webId'}-${r.status}`, await r.json().catch(async () => (await r.text()).slice(0, 500)));
    }
    save(`cash-of-${a.type?.value}`, await gql('query q($accountId: String!) { accountAdditionalInfos(accountId: $accountId) { associatedCashAccount } }', { accountId: a.id }));
  }
  console.log(`\nRéponses complètes (données personnelles) : ${outDir}`);
} catch (e) {
  console.error(`\nÉchec : ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  rl.close();
}
