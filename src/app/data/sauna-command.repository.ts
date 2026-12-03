import { NewSaunaCommand, SaunaCommand } from './sauna-command.model';

/**
 * Kontrakt pro naplánované příkazy saun.
 *  - verze 1: LocalSaunaCommandRepository (lokální úložiště přes DataStorage)
 *  - verze 2: HttpSaunaCommandRepository (backend, např. POST /saunas/{id}/commands)
 */
export abstract class SaunaCommandRepository {
  abstract create(data: NewSaunaCommand): Promise<SaunaCommand>;
}
