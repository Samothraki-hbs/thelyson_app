"use client";

// Ce composant s'exécute dans le navigateur.
//
// Il doit pouvoir :
// - recevoir un fichier sélectionné par l'utilisateur ;
// - calculer son empreinte SHA-256 localement ;
// - afficher le résultat de la vérification.
//
// Aucun manuscrit n'est envoyé à notre serveur.

import { useState } from "react";
import Link from "next/link";

import {
  verifyDocumentHash,
  type HashVerification,
} from "@/app/actions/verify";

// ============================================================
// 1. CALCULER LE SHA-256 D'UN FICHIER
// ============================================================

async function calculateSHA256(file: File): Promise<string> {
  // Lire le contenu du fichier directement en mémoire,
  // dans le navigateur de l'utilisateur.
  const buffer = await file.arrayBuffer();

  // Utiliser l'API cryptographique native du navigateur.
  //
  // SHA-256 produit une empreinte de 256 bits.
  // Deux fichiers différents produisent, en pratique,
  // des empreintes différentes avec une probabilité
  // de collision extrêmement faible.
  const hash = await crypto.subtle.digest("SHA-256", buffer);

  // Convertir les octets du résultat en texte hexadécimal.
  //
  // Exemple de représentation :
  // "a3f4..." (64 caractères au total).
  //
  // C'est le même format que celui utilisé
  // par Orélien lors du dépôt du manuscrit.
  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

// ============================================================
// 2. COMPOSANT PRINCIPAL DE LA PAGE
// ============================================================

export default function VerifierPage() {
  // Indique si une vérification est en cours.
  // Cela permet de désactiver le choix du fichier
  // et d'afficher un message de progression.
  const [isVerifying, setIsVerifying] = useState(false);

  // Contient le résultat de la dernière vérification.
  //
  // null : aucune vérification terminée.
  // match : empreinte trouvée.
  // not-found : empreinte inconnue.
  // error : problème technique.
  const [result, setResult] = useState<HashVerification | null>(null);

  // ==========================================================
  // 3. TRAITER UN FICHIER SÉLECTIONNÉ
  // ==========================================================

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    // Récupérer le premier fichier sélectionné.
    const file = event.target.files?.[0];

    // Ne rien faire si l'utilisateur n'a rien sélectionné.
    if (!file) return;

    // Signaler le démarrage de l'opération.
    setIsVerifying(true);

    // Effacer le résultat précédent.
    setResult(null);

    try {
      // ------------------------------------------------------
      // A. Calculer localement l'empreinte du fichier
      // ------------------------------------------------------

      // Le document ne quitte pas le navigateur.
      const hash = await calculateSHA256(file);

      // ------------------------------------------------------
      // B. Interroger le serveur Orélien
      // ------------------------------------------------------

      // Nous envoyons uniquement la chaîne SHA-256.
      //
      // Le serveur recherchera cette empreinte dans
      // la table "versions" de Supabase.
      const verification = await verifyDocumentHash(hash);

      // ------------------------------------------------------
      // C. Enregistrer le résultat pour l'affichage
      // ------------------------------------------------------

      setResult(verification);
    } catch (error) {
      // Une erreur de lecture du fichier, de calcul
      // cryptographique ou de communication est possible.
      //
      // Nous ne devons pas afficher "aucune correspondance"
      // lorsqu'une opération technique a simplement échoué.
      console.error("Vérification indisponible :", error);

      setResult({ kind: "error" });
    } finally {
      // La vérification est terminée, avec ou sans succès.
      setIsVerifying(false);

      // Réinitialiser le champ pour permettre de sélectionner
      // à nouveau le même fichier.
      event.target.value = "";
    }
  };

  // ==========================================================
  // 4. AFFICHAGE DE LA PAGE
  // ==========================================================

  return (
    <main className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto mt-16 max-w-xl rounded-2xl border bg-white p-8">
        {/* ---------------------------------------------------
            A. Titre et explications
           --------------------------------------------------- */}

        <h1 className="text-2xl font-bold">
          Vérification d&apos;empreinte SHA-256
        </h1>

        <p className="mt-4 text-sm text-gray-600">
          Sélectionnez un PDF ou DOCX pour rechercher son empreinte dans
          Orélien. Le document reste sur votre appareil ; seule son empreinte
          est transmise au serveur.
        </p>

        {/* ---------------------------------------------------
            B. Sélection du document
           --------------------------------------------------- */}

        <label className="mt-8 block cursor-pointer rounded-xl border-2 border-dashed p-6 text-center">
          <span className="block font-medium">
            Choisir un document à vérifier
          </span>

          <span className="mt-2 block text-sm text-gray-500">PDF ou DOCX</span>

          <input
            type="file"
            // Le sélecteur propose les formats attendus.
            // Ce filtre est un confort d'interface,
            // pas une validation de sécurité serveur.
            accept=".pdf,.docx"
            // Déclencher le calcul après sélection.
            onChange={handleFileChange}
            // Éviter deux vérifications simultanées.
            disabled={isVerifying}
            className="mt-4 block w-full text-sm"
          />
        </label>

        {/* ---------------------------------------------------
            C. Message pendant le calcul
           --------------------------------------------------- */}

        {isVerifying && (
          <p role="status" className="mt-6 text-sm">
            Calcul et recherche de l&apos;empreinte...
          </p>
        )}

        {/* ---------------------------------------------------
            D. CAS 1 : correspondance trouvée
           --------------------------------------------------- */}

        {result?.kind === "match" && (
          <section
            role="status"
            className="mt-6 rounded-xl border border-green-200 p-5"
          >
            <h2 className="font-semibold">Correspondance SHA-256 trouvée</h2>

            {/* Nous confirmons une égalité d'empreintes,
                et non la qualité d'auteur ou une preuve
                blockchain juridiquement définitive. */}

            <p className="mt-2 text-sm">
              Une version enregistrée chez Orélien possède exactement la même
              empreinte que ce fichier. Cela ne démontre ni sa paternité ni une
              certification blockchain définitive.
            </p>

            {/* Date de création de la version dans Supabase.
                Il ne s'agit pas de l'heure d'une éventuelle
                confirmation de transaction blockchain. */}

            {result.registeredAt && (
              <p className="mt-3 text-sm">
                Date d&apos;enregistrement dans Orélien :{" "}
                {new Date(result.registeredAt).toLocaleString("fr-FR")}
              </p>
            )}

            {/* Si une référence blockchain existe,
                afficher un lien vers PolygonScan.
                Nous indiquons clairement qu'Amoy
                est un réseau de test. */}

            {result.txId ? (
              <div className="mt-4 text-sm">
                <p>
                  Transaction référencée sur Polygon Amoy (réseau de test). Sa
                  confirmation et son contenu ne sont pas vérifiés ici.
                </p>

                <a
                  href={`https://amoy.polygonscan.com/tx/${result.txId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 block break-all text-blue-700 underline"
                >
                  Consulter la transaction de test
                </a>
              </div>
            ) : (
              // Une version peut être enregistrée dans
              // Supabase sans posséder de transaction.
              // Le dépôt chiffré et l'ancrage sont
              // deux opérations indépendantes.

              <p className="mt-4 text-sm text-amber-700">
                Aucune référence de transaction blockchain n&apos;est
                enregistrée pour cette version.
              </p>
            )}
          </section>
        )}

        {/* ---------------------------------------------------
            E. CAS 2 : aucune empreinte identique trouvée
           --------------------------------------------------- */}

        {result?.kind === "not-found" && (
          <p
            role="status"
            className="mt-6 rounded-xl border border-gray-200 p-5 text-sm"
          >
            Aucune correspondance trouvée dans Orélien. Cela ne prouve pas que
            le document est faux ou qu&apos;il n&apos;existe pas ailleurs.
          </p>
        )}

        {/* ---------------------------------------------------
            F. CAS 3 : vérification techniquement impossible
           --------------------------------------------------- */}

        {result?.kind === "error" && (
          <p
            role="alert"
            className="mt-6 rounded-xl border border-red-200 p-5 text-sm"
          >
            Vérification indisponible pour le moment. Veuillez réessayer.
          </p>
        )}

        {/* ---------------------------------------------------
            G. Retour vers l'accueil
           --------------------------------------------------- */}

        <Link href="/" className="mt-8 block text-sm text-gray-600 underline">
          Retour à l&apos;accueil
        </Link>
      </div>
    </main>
  );
}
