/**
 * Orélien Word — OAuth Device Token
 *
 * Cette route transmet à Clerk le code appareil.
 * Clerk délivre le jeton uniquement après
 * l'autorisation de l'utilisateur.
 */

export const runtime = "nodejs";

const production = process.env.NODE_ENV === "production";

const WORD_ORIGIN = production
  ? "https://word.orelien.fr"
  : "https://localhost:3000";

// Préserver l'environnement Development.
const LOCAL_CLERK_TOKEN_URL =
  "https://divine-fowl-6579.clerk.accounts.dev/oauth/token";

const CLERK_TOKEN_URL = production
  ? process.env.THELYSON_WORD_CLERK_TOKEN_URL
  : process.env.THELYSON_WORD_CLERK_TOKEN_URL || LOCAL_CLERK_TOKEN_URL;

const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

const corsHeaders = {
  "Access-Control-Allow-Origin": WORD_ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
  Vary: "Origin",
};

function json(data: object, status: number) {
  return Response.json(data, {
    status,
    headers: corsHeaders,
  });
}

// Valider l'URL du serveur OAuth.
function verifiedEndpoint(): string | null {
  if (!CLERK_TOKEN_URL) return null;

  try {
    const url = new URL(CLERK_TOKEN_URL);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.pathname !== "/oauth/token" ||
      url.search ||
      url.hash ||
      (production && url.hostname.endsWith(".clerk.accounts.dev"))
    ) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

export async function OPTIONS(request: Request) {
  if (request.headers.get("origin") !== WORD_ORIGIN) {
    return new Response(null, { status: 403 });
  }

  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
}

export async function POST(request: Request) {
  // 1. Vérifier l'origine Word.
  if (request.headers.get("origin") !== WORD_ORIGIN) {
    return new Response(null, { status: 403 });
  }

  const clientId = process.env.THELYSON_WORD_OAUTH_CLIENT_ID;
  const endpoint = verifiedEndpoint();

  if (!clientId || !endpoint) {
    return json({ error: "Configuration OAuth Word indisponible." }, 503);
  }

  // 2. Vérifier le format attendu par OAuth.
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/x-www-form-urlencoded")
  ) {
    return json({ error: "Format de requête invalide." }, 415);
  }

  try {
    const rawBody = await request.text();

    if (rawBody.length > 4096) {
      return json({ error: "Requête trop volumineuse." }, 413);
    }

    const params = new URLSearchParams(rawBody);

    const requestedClientId = params.get("client_id");
    const grantType = params.get("grant_type");
    const deviceCode = params.get("device_code");

    // 3. Le code et le Client ID doivent être valides.
    if (
      requestedClientId !== clientId ||
      grantType !== DEVICE_GRANT ||
      !deviceCode
    ) {
      return json({ error: "Paramètres OAuth invalides." }, 400);
    }

    // 4. Interroger Clerk.
    // Ne jamais afficher le deviceCode ni le jeton
    // d'accès dans les logs.
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: DEVICE_GRANT,
        client_id: clientId,
        device_code: deviceCode,
      }),
      cache: "no-store",
    });

    // Les erreurs authorization_pending,
    // slow_down et expired_token sont
    // transmises à Word pour traitement.
    return new Response(await response.text(), {
      status: response.status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });
  } catch {
    return json({ error: "Impossible de contacter Clerk." }, 502);
  }
}
