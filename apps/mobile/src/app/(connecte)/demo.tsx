import { Redirect } from 'expo-router';

import { Ecran } from '../../composants';
import { DemoComposants } from '../../ecrans/DemoComposants';

/** Catalogue des composants (T12.3), réservé au développement. */
export default function Demo() {
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  return (
    <Ecran>
      <DemoComposants entete="Catalogue" />
    </Ecran>
  );
}
