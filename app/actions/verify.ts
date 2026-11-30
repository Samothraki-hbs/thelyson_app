"use server";

// Cette directive indique à Next.js que les fonctions exportées
// ici s'exécutent côté serveur, et non dans le navigateur.
//
// C'est essentiel : nous utilisons la clé privilégiée Supabase
// (service_role), qui ne doit jamais être exposée à l'utilisateur.

import { createClient } from "@supabase/supabase-js";

// ============================================================
// 1. DÉFINITION DES RÉSULTATS POSSIBLES
// ============================================================

// Une vérification peut aboutir à trois situations :
//
// - "match" : une empreinte identique existe dans Supabase.
// - "not-found" : aucune empreinte identique n'a été trouvée.
// - "error" : la vérification n'a pas pu être effectuée.
//
// Nous distinguons volontairement une absence de correspondance
// d'une erreur technique. Une panne de Supabase ne doit pas
// faire croire que le manuscrit n'a jamais été enregistré.

export type HashVerification =
  | {
      kind: "match";

      // Date d'enregistrement de la version dans Orélien.
      // Ce n'est PAS une date de confirmation blockchain.
      registeredAt: string | null;

      // Référence éventuelle d'une transaction Polygon Amoy.
      // Sa présence ne garantit pas sa confirmation.
      txId: string | null;
    }
  | { kind: "not-found" }
  | { kind: "error" };

// ============================================================
// 2. FONCTION DE VÉRIFICATION
// ============================================================

// Cette fonction reçoit uniquement l'empreinte SHA-256
// du document, jamais le contenu du manuscrit.
//
// Elle est appelée depuis la page publique /verifier.

export async function verifyDocumentHash(
  fileHash: string,
): Promise<HashVerification> {
  // ----------------------------------------------------------
  // A. Vérifier la validité de l'empreinte reçue
  // ----------------------------------------------------------

  // Une empreinte SHA-256 représentée en hexadécimal
  // contient exactement 64 caractères.
  //
  // Le contrôle empêche de lancer une requête avec une
  // valeur vide ou mal formée.

  if (typeof fileHash !== "string" || !/^[a-f0-9]{64}$/i.test(fileHash)) {
    return { kind: "error" };
  }

  try {
    // --------------------------------------------------------
    // B. Créer une connexion privilégiée à Supabase
    // --------------------------------------------------------

    // La clé service_role contourne les politiques RLS.
    // Elle reste donc exclusivement dans cette action serveur.
    //
    // Cette fonction étant publique, nous devons limiter
    // strictement les informations qu'elle retourne.

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    // --------------------------------------------------------
    // C. Rechercher une empreinte identique
    // --------------------------------------------------------

    const { data, error } = await supabase
      .from("versions")

      // Nous ne récupérons que deux colonnes :
      // - la date d'enregistrement ;
      // - la référence blockchain éventuelle.
      //
      // Ni le fichier chiffré, ni les clés AES, ni les
      // informations d'identité ne sont retournés.

      .select("created_at, blockchain_tx_id")

      // Correspondance exacte avec l'empreinte calculée.
      // Les empreintes sont stockées en minuscules.

      .eq("file_hash", fileHash.toLowerCase())

      // Si plusieurs versions possèdent le même SHA-256,
      // nous retenons la première version enregistrée.
      //
      // Cela évite l'erreur de .single(), qui exige
      // exactement une ligne.

      .order("created_at", {
        ascending: true,
        nullsFirst: false,
      })

      .limit(1);

    // --------------------------------------------------------
    // D. Traiter les erreurs de Supabase
    // --------------------------------------------------------

    if (error) {
      // L'erreur détaillée reste dans les logs serveur.
      // Elle n'est pas exposée au visiteur.
      console.error("Erreur de vérification SHA-256 :", error);

      return { kind: "error" };
    }

    // --------------------------------------------------------
    // E. Gérer l'absence de correspondance
    // --------------------------------------------------------

    // Si aucune ligne n'est trouvée, cela signifie
    // simplement qu'Orélien ne connaît pas cette empreinte.
    //
    // Cela ne prouve rien sur l'authenticité du document.

    if (!data || data.length === 0) {
      return { kind: "not-found" };
    }

    // --------------------------------------------------------
    // F. Préparer les informations de la version trouvée
    // --------------------------------------------------------

    const version = data[0];

    // Nous n'acceptons un identifiant de transaction
    // que s'il respecte le format d'une transaction EVM :
    // "0x" suivi de 64 caractères hexadécimaux.
    //
    // ATTENTION : vérifier le FORMAT ne confirme pas
    // que la transaction existe ou qu'elle a réussi.

    const txId =
      typeof version.blockchain_tx_id === "string" &&
      /^0x[a-f0-9]{64}$/i.test(version.blockchain_tx_id)
        ? version.blockchain_tx_id
        : null;

    // --------------------------------------------------------
    // G. Retourner une réponse limitée au navigateur
    // --------------------------------------------------------

    return {
      kind: "match",
      registeredAt: version.created_at ?? null,
      txId,
    };
  } catch (error) {
    // Une exception inattendue ne doit jamais être confondue
    // avec une absence d'empreinte.

    console.error("Vérification indisponible :", error);

    return { kind: "error" };
  }
}
