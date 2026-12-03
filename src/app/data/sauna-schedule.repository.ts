import { NewSaunaSchedule, SaunaSchedule } from './sauna-schedule.model';

/**
 * Kontrakt pro pravidelné zapínání saun.
 *  - verze 1: LocalSaunaScheduleRepository (lokální úložiště přes DataStorage)
 *  - verze 2: HttpSaunaScheduleRepository (backend, např. /saunas/{id}/schedules)
 */
export abstract class SaunaScheduleRepository {
  abstract getAll(): Promise<SaunaSchedule[]>;
  abstract create(data: NewSaunaSchedule): Promise<SaunaSchedule>;
  abstract delete(id: string): Promise<void>;
}
