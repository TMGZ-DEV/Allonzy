import { creerApplication } from './application';
import { chargerConfig, ErreurConfiguration } from './config';
import { creerJournal } from './journal';

try {
  const config = chargerConfig(process.env);
  const logger = creerJournal(config);
  creerApplication(logger).listen(config.PORT, () => {
    logger.info({ port: config.PORT }, 'API démarrée');
  });
} catch (err) {
  // Refus de démarrer : message clair sur stderr, code de sortie non nul.
  const message = err instanceof ErreurConfiguration ? err.message : 'Démarrage impossible.';
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
