import { Ecran, EtatVide, Texte } from '../composants';

export interface OngletVideProps {
  titre: string;
  message: string;
}

/** Onglet de groupe dont la fonctionnalité n'existe pas encore. */
export function OngletVide({ titre, message }: OngletVideProps) {
  return (
    <Ecran>
      <Texte variante="titreEcran">{titre}</Texte>
      <EtatVide titre="Bientôt disponible" message={message} />
    </Ecran>
  );
}
