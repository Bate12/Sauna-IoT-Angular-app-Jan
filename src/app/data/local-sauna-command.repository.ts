import { Injectable, inject } from '@angular/core';
import { DataStorage } from './data-storage';
import { NewSaunaCommand, SaunaCommand } from './sauna-command.model';
import { SaunaCommandRepository } from './sauna-command.repository';

const COMMANDS_KEY = 'sauna_commands';

/** Verze 1: příkazy se ukládají lokálně v zařízení přes DataStorage. */
@Injectable()
export class LocalSaunaCommandRepository extends SaunaCommandRepository {
  private readonly storage = inject(DataStorage);

  async create(data: NewSaunaCommand): Promise<SaunaCommand> {
    const command: SaunaCommand = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      ...data,
    };
    const all = (await this.storage.get<SaunaCommand[]>(COMMANDS_KEY)) ?? [];
    await this.storage.set(COMMANDS_KEY, [...all, command]);
    return command;
  }
}
