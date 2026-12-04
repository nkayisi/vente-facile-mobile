import { etatDuBilan, relireAuRetour, type BilanLu, type ReponseBilan } from "./etat-bilan";
import type { BilanCaisse } from "./rapport-caisse";

const BILAN = { label: "Octobre 2026" } as unknown as BilanCaisse;
const AUTRE = { label: "Octobre 2026, autre tri" } as unknown as BilanCaisse;

const TRI_A = '["octobre","alpha"]';
const TRI_B = '["octobre","montant"]';

const lu: BilanLu = { cleBilan: TRI_A, bilan: BILAN, luA: 1_000 };

function echec(cle: string, cleBilan: string, horsLigne = true): ReponseBilan {
  return { cle, cleBilan, bilan: null, erreur: { horsLigne, message: "Réseau injoignable" } };
}

describe("etatDuBilan", () => {
  it("montre le bilan frais d'une demande réussie", () => {
    const reponse: ReponseBilan = { cle: `${TRI_A}#0`, cleBilan: TRI_A, bilan: BILAN, erreur: null };
    expect(etatDuBilan({ cle: `${TRI_A}#0`, cleBilan: TRI_A, reponse, lu })).toEqual({
      bilan: BILAN,
      chargement: false,
      erreur: null,
      luA: null,
    });
  });

  it("garde le tableau lu quand la relecture du MÊME bilan échoue, et dit quand il a été lu", () => {
    const etat = etatDuBilan({
      cle: `${TRI_A}#1`,
      cleBilan: TRI_A,
      reponse: echec(`${TRI_A}#1`, TRI_A),
      lu,
    });
    expect(etat.bilan).toBe(BILAN);
    expect(etat.luA).toBe(1_000);
    expect(etat.erreur?.horsLigne).toBe(true);
  });

  it("ne montre jamais l'ancien tri sous un nouveau tri qui a échoué", () => {
    const etat = etatDuBilan({
      cle: `${TRI_B}#0`,
      cleBilan: TRI_B,
      reponse: echec(`${TRI_B}#0`, TRI_B),
      lu,
    });
    expect(etat.bilan).toBeNull();
    expect(etat.luA).toBeNull();
    expect(etat.erreur).not.toBeNull();
  });

  it("pendant un chargement, le dernier tableau lu reste, sans bandeau", () => {
    const etat = etatDuBilan({
      cle: `${TRI_B}#0`,
      cleBilan: TRI_B,
      reponse: { cle: `${TRI_A}#0`, cleBilan: TRI_A, bilan: AUTRE, erreur: null },
      lu,
    });
    expect(etat).toEqual({ bilan: BILAN, chargement: true, erreur: null, luA: null });
  });

  it("sans rien de lu, un échec n'a aucun tableau à garder", () => {
    const etat = etatDuBilan({
      cle: `${TRI_A}#0`,
      cleBilan: TRI_A,
      reponse: echec(`${TRI_A}#0`, TRI_A),
      lu: null,
    });
    expect(etat.bilan).toBeNull();
    expect(etat.luA).toBeNull();
  });
});

describe("relireAuRetour", () => {
  const cle = `${TRI_A}#0`;

  it("relit au retour du réseau, après un échec de la demande courante", () => {
    expect(relireAuRetour({ enLigne: true, etaitEnLigne: false, cle, reponse: echec(cle, TRI_A) })).toBe(true);
  });

  it("ne relit pas un bilan qui s'était bien chargé", () => {
    const reponse: ReponseBilan = { cle, cleBilan: TRI_A, bilan: BILAN, erreur: null };
    expect(relireAuRetour({ enLigne: true, etaitEnLigne: false, cle, reponse })).toBe(false);
  });

  it("une coupure ne relance rien", () => {
    expect(relireAuRetour({ enLigne: false, etaitEnLigne: true, cle, reponse: echec(cle, TRI_A) })).toBe(false);
  });

  it("l'échec d'une demande dépassée ne fait pas relire la courante", () => {
    expect(
      relireAuRetour({ enLigne: true, etaitEnLigne: false, cle, reponse: echec(`${TRI_B}#0`, TRI_B) })
    ).toBe(false);
  });
});
