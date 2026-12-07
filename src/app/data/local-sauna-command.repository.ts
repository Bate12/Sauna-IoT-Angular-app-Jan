import { Injectable, inject } from '@angular/core';
import { DataStorage } from './data-storage';
import { NewSaunaCommand, SaunaCommand } from './sauna-command.model';
import { SaunaCommandRepository } from './sauna-command.repository';

const COMMANDS_KEY = 'sauna_commands';

/** Verze 1: příkazy se ukládají lokálně v zařízení přes DataStorage. */
@Injectable()
export class LocalSaunaCommandRepository extends SaunaCommandRepository {
  private readonly storage = inject(DataStorage);

  async getAll(): Promise<SaunaCommand[]> {
    return (await this.storage.get<SaunaCommand[]>(COMMANDS_KEY)) ?? [];
  }

  async create(data: NewSaunaCommand): Promise<SaunaCommand> {
    const command: SaunaCommand = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      ...data,
    };
    await this.storage.set(COMMANDS_KEY, [...(await this.getAll()), command]);
    return command;
  }

  async delete(id: string): Promise<void> {
    await this.storage.set(
      COMMANDS_KEY,
      (await this.getAll()).filter((c) => c.id !== id),
    );
  }
}
