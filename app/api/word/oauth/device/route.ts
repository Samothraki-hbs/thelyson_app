/**
 * Orélien Word — OAuth Device Authorization
 *
 * Cette route demande un code appareil à Clerk.
 * Elle ne délivre aucun jeton sans autorisation
 * ultérieure de l'utilisateur.
 */

export const runtime = "nodejs";

// Deux origines strictement distinctes.
const production = process.env.NODE_ENV === "production";

const WORD_ORIGIN = production
  ? "https://word.orelien.fr"
  : "https://localhost:3000";

// Conserver le fonctionnement local existant.
// En Production, l'URL doit venir de Vercel.
const LOCAL_CLERK_DEVICE_URL =
  "https://divine-fowl-6579.clerk.accounts.dev/oauth/device_authorization";

const CLERK_DEVICE_URL = production
  ? process.env.THELYSON_WORD_CLERK_DEVICE_URL
  : process.env.THELYSON_WORD_CLERK_DEVICE_URL || LOCAL_CLERK_DEVICE_URL;

// Autoriser uniquement le complément Word prévu.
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

// Vérifier que l'URL Clerk est sûre et correcte.
function verifiedEndpoint(): string | null {
  if (!CLERK_DEVICE_URL) return null;

  try {
    const url = new URL(CLERK_DEVICE_URL);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.pathname !== "/oauth/device_authorization" ||
      url.search ||
      url.hash ||
      // Ne jamais utiliser Clerk Development
      // depuis notre serveur Production.
      (production && url.hostname.endsWith(".clerk.accounts.dev"))
    ) {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

// Répondre aux requêtes CORS préliminaires.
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
  // 1. Refuser toute origine inattendue.
  if (request.headers.get("origin") !== WORD_ORIGIN) {
    return new Response(null, { status: 403 });
  }

  // 2. Exiger une configuration OAuth explicite.
  const clientId = process.env.THELYSON_WORD_OAUTH_CLIENT_ID;
  const endpoint = verifiedEndpoint();

  if (!clientId || !endpoint) {
    return json({ error: "Configuration OAuth Word indisponible." }, 503);
  }

  // 3. Limiter le format et la taille de la requête.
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

    // Refuser tout autre Client ID ou scope.
    if (
      params.get("client_id") !== clientId ||
      params.get("scope") !== "openid profile"
    ) {
      return json({ error: "Application OAuth ou scopes invalides." }, 400);
    }

    // 4. Demander le code à Clerk.
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: clientId,
        scope: "openid profile",
      }),
      cache: "no-store",
    });

    // Transmettre les informations sans les journaliser.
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
