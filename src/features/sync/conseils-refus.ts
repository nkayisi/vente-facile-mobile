/**
 * Ce qu'il faut FAIRE d'une opération refusée, selon le code du refus.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ LE MOTIF DIT POURQUOI, LE CONSEIL DIT QUOI FAIRE.                       │
 * │                                                                          │
 * │ Le serveur rend une phrase (« Consultation seule : l'entrepôt Nord ne    │
 * │ vous est pas assigné ») et un code. La phrase explique ; elle ne dit pas │
 * │ au caissier qu'il doit ressaisir l'opération ailleurs, ni que réessayer  │
 * │ ne servira à rien. Sans conseil, l'écran « Opérations à corriger » ne    │
 * │ laissait que « Abandonner », et le marchand ne savait pas s'il perdait   │
 * │ une vente ou s'en débarrassait d'un doublon.                             │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠ AUCUN CONSEIL NE PROPOSE « Synchronisez » NI « Réessayez ». Une opération
 * refusée ne repart jamais d'elle-même (verdict `rejected`) ; l'inviter à
 * synchroniser enverrait le marchand chercher du réseau pour une règle de
 * droit. Ce qui se refait se RESSAISIT.
 *
 * Module PUR, sans import : il s'éprouve seul.
 */

const CONSEILS: Record<string, string> = {
  consultation_seule:
    "Vous pouvez consulter cet entrepôt, pas y agir. Refaites l'opération depuis un entrepôt qui vous est affecté, ou demandez l'affectation au propriétaire.",
  entrepot_inactif:
    "Cet entrepôt a été désactivé : on n'y opère plus, sauf pour rejeter un ajustement ou annuler un inventaire. Refaites l'opération dans un entrepôt actif.",
  session_d_un_autre:
    "On ne vend que dans sa propre session de caisse. Ouvrez la vôtre, puis refaites la vente.",
  session_personnelle_ouverte:
    "Vous tenez déjà une session sur une autre caisse : clôturez-la avant d'en ouvrir une nouvelle.",
  stock_insuffisant:
    "Le stock ne couvrait pas cette opération quand le serveur l'a reçue. Vérifiez le disponible, enregistrez l'entrée de stock manquante, puis refaites-la.",
  not_own_sale:
    "Seul le vendeur de cette vente, ou un gérant, peut y ajouter un règlement. Demandez-lui de l'encaisser.",
  not_found:
    "L'élément visé n'existe plus, ou n'est plus dans votre périmètre. S'il s'agit d'un doublon, abandonnez cette opération.",
  reserve_au_proprietaire:
    "Seul le propriétaire peut faire cette modification. Demandez-la-lui, puis abandonnez cette opération.",
  article_indisponible:
    "Cet article n'est pas disponible dans cet entrepôt. Rendez-le disponible depuis sa fiche, ou demandez-le au gérant, puis refaites l'opération.",
  gestion_assortiment_refusee:
    "Vous ne gérez pas la disponibilité des articles dans cet entrepôt. Demandez-le au propriétaire ou au gérant, puis abandonnez cette opération.",
  lot_perime:
    "Une partie de ce stock est périmée et ne se vend pas. Retirez les lots périmés depuis Péremptions, puis refaites la vente sur ce qui reste.",
  lot_insuffisant:
    "Ce lot ne contenait plus assez quand le serveur a reçu l'opération. Ouvrez Péremptions pour voir ce qu'il reste, puis refaites l'opération.",
  date_peremption_requise:
    "Cet article est périssable : refaites l'entrée en indiquant sa date de péremption.",
  date_peremption_passee:
    "La date de péremption indiquée était déjà passée : une marchandise périmée ne s'entre pas en stock. Refaites l'entrée avec la bonne date.",
};

/**
 * Les refus d'ADMINISTRATION d'un entrepôt : ils ne naissent qu'au
 * back-office, ce terminal n'administrant pas les entrepôts. Un seul conseil
 * suffit, et il renvoie là où la décision se prend.
 */
const ADMINISTRATION_ENTREPOT = [
  "entrepot_principal",
  "session_ouverte",
  "transfert_en_route",
  "inventaire_en_cours",
  "seul_entrepot_actif",
  "stock_restant",
] as const;

const CONSEIL_ADMINISTRATION =
  "Cet entrepôt ne peut pas être modifié dans son état actuel. Voyez le motif ci-dessus et traitez-le depuis le back-office.";

for (const code of ADMINISTRATION_ENTREPOT) CONSEILS[code] = CONSEIL_ADMINISTRATION;

/**
 * Les mêmes codes, sur le RETRAIT d'un article d'un entrepôt : ce n'est pas
 * l'entrepôt qu'on modifie, c'est l'article qui y reste engagé. Le conseil de
 * l'administration enverrait au back-office pour rien.
 */
const BLOCAGES_DE_RETRAIT = [
  "stock_restant",
  "stock_reserve",
  "transfert_en_route",
  "inventaire_en_cours",
  // Un document encore ouvert qui attend l'article dans cet entrepôt : le
  // retrait le ferait refuser plus tard, devant le fournisseur ou le client.
  "commande_ouverte",
  "reception_en_attente",
  "ajustement_en_attente",
  "devis_ouvert",
  "requisition_ouverte",
] as const;

const CONSEIL_RETRAIT =
  "L'article est encore engagé dans cet entrepôt : traitez le motif ci-dessus, puis retirez-le de nouveau depuis sa fiche.";

/** Le geste à proposer pour ce code, ou `null` si on n'en connaît aucun. */
export function conseilDuRefus(
  code: string | null | undefined,
  acte?: string | null
): string | null {
  if (!code) return null;
  if (acte === "product.withdraw" && (BLOCAGES_DE_RETRAIT as readonly string[]).includes(code)) {
    return CONSEIL_RETRAIT;
  }
  return CONSEILS[code] ?? null;
}

/** Les codes qui ont un conseil : exposés pour le garde-fou. */
export const CODES_CONSEILLES: readonly string[] = Object.keys(CONSEILS);

/** Les codes qui bloquent un RETRAIT d'article : exposés pour le garde-fou. */
export const CODES_DE_RETRAIT: readonly string[] = BLOCAGES_DE_RETRAIT;
