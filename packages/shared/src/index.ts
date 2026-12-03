// Point d'entrée unique de @allonzy/shared : ne ré-exporter que ce qui est public.
export { type InfosApplication, NOM_APPLICATION, decrireApplication } from './application';
export {
  schemaCodePays,
  schemaDevise,
  schemaInstantUtc,
  schemaJour,
  schemaMontantCentimes,
} from './formats';
