import { Injectable, inject } from '@angular/core';
import { DataStorage } from './data-storage';
import { NewSaunaSchedule, SaunaSchedule } from './sauna-schedule.model';
import { SaunaScheduleRepository } from './sauna-schedule.repository';

const SCHEDULES_KEY = 'sauna_schedules';

/** Verze 1: rozvrhy se ukládají lokálně v zařízení přes DataStorage. */
@Injectable()
export class LocalSaunaScheduleRepository extends SaunaScheduleRepository {
  private readonly storage = inject(DataStorage);

  async getAll(): Promise<SaunaSchedule[]> {
    return (await this.storage.get<SaunaSchedule[]>(SCHEDULES_KEY)) ?? [];
  }

  async create(data: NewSaunaSchedule): Promise<SaunaSchedule> {
    const schedule: SaunaSchedule = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      ...data,
    };
    await this.storage.set(SCHEDULES_KEY, [...(await this.getAll()), schedule]);
    return schedule;
  }

  async delete(id: string): Promise<void> {
    await this.storage.set(
      SCHEDULES_KEY,
      (await this.getAll()).filter((s) => s.id !== id),
    );
  }
}
