import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { DataStorage } from '../data/data-storage';
import { HistoryTrigger, Sauna, SaunaHistoryRecord } from '../data/sauna.model';
import { SaunaRepository } from '../data/sauna.repository';
import { SaunaCommand, SaunaCommandAction } from '../data/sauna-command.model';
import { SaunaCommandRepository } from '../data/sauna-command.repository';
import { SaunaSchedule } from '../data/sauna-schedule.model';
import { SaunaScheduleRepository } from '../data/sauna-schedule.repository';
import { AuthService } from './auth.service';

const SELECTED_KEY = 'selected_sauna_id';
const DEFAULT_SAUNA_NAME = 'My sauna';
const DEFAULT_MAX_TEMP_C = 65;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface ControlUpdateOptions {
  trigger?: HistoryTrigger;
  triggerDetail?: string;
}

@Injectable({ providedIn: 'root' })
export class SaunaService {
  private readonly repo = inject(SaunaRepository);
  private readonly commandRepo = inject(SaunaCommandRepository);
  private readonly scheduleRepo = inject(SaunaScheduleRepository);
  private readonly storage = inject(DataStorage);
  private readonly auth = inject(AuthService);

  readonly saunas = signal<Sauna[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly selected = computed(() => this.saunas().find((s) => s.id === this.selectedId()));

  private readonly schedules = signal<SaunaSchedule[]>([]);
  readonly selectedSchedules = computed(() =>
    this.schedules().filter((s) => s.saunaId === this.selectedId()),
  );

  private ticking = false;
  private readonly firedSchedules = new Set<string>();

  constructor() {
    // Při přihlášení / přepnutí uživatele načte jeho data; při odhlášení stav vyčistí.
    effect(() => {
      const user = this.auth.user();
      if (user) {
        this.load().catch((e) => console.error('Failed to load saunas.', e));
      } else {
        this.saunas.set([]);
        this.schedules.set([]);
        this.selectedId.set(null);
      }
    });

    setInterval(() => this.tick(), 2000);
  }

  private async tick(): Promise<void> {
    if (this.ticking || this.saunas().length === 0 || !this.auth.isAuthenticated()) return;
    this.ticking = true;
    try {
      await this.refreshTemperatures();
      await this.runAutoOff();
      await this.runDueCommands();
      await this.runSchedules();
    } catch (e) {
      console.error('Sauna tick failed.', e);
    } finally {
      this.ticking = false;
    }
  }

  private async refreshTemperatures(): Promise<void> {
    const temps = new Map((await this.repo.getAll()).map((s) => [s.id, s.currentTemp]));
    this.saunas.update((list) =>
      list.map((s) =>
        temps.has(s.id) && temps.get(s.id) !== s.currentTemp
          ? { ...s, currentTemp: temps.get(s.id) }
          : s,
      ),
    );
  }

  autoOffAt(sauna: Sauna): number | null {
    if (sauna.power !== 'on' || !sauna.turnedOnAt || !sauna.autoOffMinutes) return null;
    return Date.parse(sauna.turnedOnAt) + sauna.autoOffMinutes * 60_000;
  }

  /** Vypne sauny, kterým vypršel auto turn off, a zapíše událost timeru do historie. */
  private async runAutoOff(): Promise<void> {
    const now = Date.now();
    for (const sauna of this.saunas()) {
      const offAt = this.autoOffAt(sauna);
      if (offAt !== null && offAt <= now) {
        await this.updateControls(
          sauna.id,
          { power: 'off' },
          { trigger: 'timer', triggerDetail: 'Auto turn off' },
        );
      }
    }
  }

  /** Provede Once timery, jejichž čas nastal, a zapíše událost timeru do historie. */
  private async runDueCommands(): Promise<void> {
    const now = Date.now();
    const due = (await this.commandRepo.getAll()).filter((c) => Date.parse(c.executeAt) <= now);
    for (const command of due) {
      await this.commandRepo.delete(command.id);
      if (this.saunas().some((s) => s.id === command.saunaId)) {
        await this.updateControls(
          command.saunaId,
          { power: command.action === 'turnOn' ? 'on' : 'off' },
          { trigger: 'timer', triggerDetail: 'Once timer' },
        );
      }
    }
  }

  /** Zapne sauny podle Weekly rutiny a zapíše událost timeru do historie. */
  private async runSchedules(): Promise<void> {
    const now = new Date();
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const minuteKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${time}`;

    for (const schedule of this.schedules()) {
      if (schedule.time !== time || !schedule.days.includes(now.getDay())) continue;
      const key = `${schedule.id}@${minuteKey}`;
      if (this.firedSchedules.has(key)) continue;

      this.firedSchedules.add(key);
      if (this.saunas().some((s) => s.id === schedule.saunaId)) {
        await this.updateControls(
          schedule.saunaId,
          { power: 'on' },
          { trigger: 'timer', triggerDetail: 'Weekly schedule' },
        );
      }
    }
  }

  private async load(): Promise<void> {
    let saunas = await this.repo.getAll();
    const savedId = await this.storage.get<string>(SELECTED_KEY);

    // Výchozí saunu vytvoříme jen při úplně prvním spuštění účtu (když ještě nebyla žádná vybrána).
    if (saunas.length === 0 && savedId === null) {
      saunas = [await this.repo.create({ name: DEFAULT_SAUNA_NAME, maxTemp: DEFAULT_MAX_TEMP_C })];
    }

    this.saunas.set(saunas);
    this.schedules.set(await this.scheduleRepo.getAll());

    if (saunas.length === 0) {
      this.selectedId.set(null);
    } else {
      this.selectedId.set(saunas.some((s) => s.id === savedId) ? savedId : saunas[0].id);
    }
  }

  async select(id: string | null): Promise<void> {
    this.selectedId.set(id);
    await this.storage.set(SELECTED_KEY, id ?? '');
  }

  /** Vytvoří novou saunu s vlastním teplotním maximem (°C) a rovnou ji vybere. */
  async add(name: string, maxTemp = DEFAULT_MAX_TEMP_C): Promise<Sauna> {
    const trimmed = this.validateName(name);
    const validMax = this.validateMaxTemp(maxTemp);
    const sauna = await this.repo.create({ name: trimmed, maxTemp: validMax });
    this.saunas.update((list) => [...list, sauna]);
    await this.select(sauna.id);
    return sauna;
  }

  /** Upraví název i teplotní maximum sauny. */
  async updateSauna(id: string, name: string, maxTemp: number): Promise<Sauna> {
    const sauna = this.saunas().find((s) => s.id === id);
    if (!sauna) throw new Error('Sauna not found.');

    const trimmed = this.validateName(name, id);
    const validMax = this.validateMaxTemp(maxTemp);

    // Pokud se snížilo maximum pod aktuální targetTemp, ořízneme targetTemp.
    let targetTemp = sauna.targetTemp;
    if (targetTemp !== undefined) {
      const unit = sauna.tempUnit ?? 'c';
      const maxInUnit = unit === 'c' ? validMax : Math.round((validMax * 9) / 5 + 32);
      if (targetTemp > maxInUnit) {
        targetTemp = maxInUnit;
      }
    }

    const updated = await this.repo.update({
      ...sauna,
      name: trimmed,
      maxTemp: validMax,
      targetTemp,
    });
    this.saunas.update((list) => list.map((s) => (s.id === id ? updated : s)));
    return updated;
  }

  /** Aktualizuje stav ovládání sauny a zapíše změnu do její historie. */
  async updateControls(
    id: string,
    changes: Partial<Pick<Sauna, 'power' | 'tempUnit' | 'targetTemp' | 'autoOffMinutes'>>,
    options: ControlUpdateOptions = {},
  ): Promise<Sauna> {
    const sauna = this.saunas().find((s) => s.id === id);
    if (!sauna) throw new Error('Sauna not found.');

    const nextPower = changes.power ?? sauna.power ?? 'off';
    const nextUnit = changes.tempUnit ?? sauna.tempUnit ?? 'c';
    const nextTemp = changes.targetTemp ?? sauna.targetTemp ?? (nextUnit === 'c' ? 40 : 104);
    const nextAutoOff =
      changes.autoOffMinutes !== undefined ? changes.autoOffMinutes : sauna.autoOffMinutes;

    const record = this.createHistoryRecord(
      sauna,
      {
        power: nextPower,
        tempUnit: nextUnit,
        targetTemp: nextTemp,
        autoOffMinutes: nextAutoOff,
      },
      options,
    );

    const history = record
      ? [record, ...(sauna.history ?? [])].slice(0, 100)
      : (sauna.history ?? []);

    const powerChanged = nextPower !== (sauna.power ?? 'off');
    const turnedOnAt = powerChanged
      ? nextPower === 'on'
        ? new Date().toISOString()
        : null
      : sauna.turnedOnAt;

    const updated = await this.repo.update({
      ...sauna,
      ...changes,
      turnedOnAt,
      history,
    });

    this.saunas.update((list) => list.map((s) => (s.id === id ? updated : s)));
    return updated;
  }

  async clearHistory(id: string): Promise<void> {
    const sauna = this.saunas().find((s) => s.id === id);
    if (!sauna) throw new Error('Sauna not found.');

    const updated = await this.repo.update({ ...sauna, history: [] });
    this.saunas.update((list) => list.map((s) => (s.id === id ? updated : s)));
  }

  private createHistoryRecord(
    previous: Sauna,
    current: {
      power: 'on' | 'off';
      tempUnit: 'c' | 'f';
      targetTemp: number;
      autoOffMinutes?: number | null;
    },
    options: ControlUpdateOptions,
  ): SaunaHistoryRecord | null {
    const prevPower = previous.power ?? 'off';
    const prevUnit = previous.tempUnit ?? 'c';
    const prevTemp = previous.targetTemp ?? (prevUnit === 'c' ? 40 : 104);
    const unitLabel = current.tempUnit === 'c' ? '°C' : '°F';
    const trigger: HistoryTrigger = options.trigger ?? 'manual';

    let type: SaunaHistoryRecord['type'] | null = null;
    let message = '';
    let triggerDetail = options.triggerDetail;

    if (current.power !== prevPower) {
      type = 'power';
      if (trigger === 'timer') {
        message =
          current.power === 'on'
            ? 'Automatic turn ON (Timer)'
            : 'Automatic turn OFF (Timer)';
      } else {
        message = current.power === 'on' ? 'Sauna turned ON' : 'Sauna turned OFF';
      }
    } else if (current.tempUnit !== prevUnit) {
      type = 'unit';
      message = `Unit switched to ${unitLabel} (${current.targetTemp} ${unitLabel})`;
    } else if (current.targetTemp !== prevTemp) {
      type = 'temperature';
      message = `Target temperature set to ${current.targetTemp} ${unitLabel}`;
    } else if (current.autoOffMinutes !== previous.autoOffMinutes) {
      type = 'schedule';
      triggerDetail = 'Auto turn off';
      if (current.autoOffMinutes) {
        const h = Math.floor(current.autoOffMinutes / 60);
        const m = current.autoOffMinutes % 60;
        const duration = h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
        message = `Auto turn off enabled (${duration})`;
      } else {
        message = 'Auto turn off disabled';
      }
    }

    if (!type) return null;

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      type,
      message,
      power: current.power,
      targetTemp: current.targetTemp,
      tempUnit: current.tempUnit,
      trigger,
      triggerDetail,
    };
  }

  private async appendHistory(
    id: string,
    entry: Pick<SaunaHistoryRecord, 'type' | 'message' | 'trigger' | 'triggerDetail'>,
  ): Promise<void> {
    const sauna = this.saunas().find((s) => s.id === id);
    if (!sauna) return;

    const unit = sauna.tempUnit ?? 'c';
    const record: SaunaHistoryRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      power: sauna.power ?? 'off',
      targetTemp: sauna.targetTemp ?? (unit === 'c' ? 40 : 104),
      tempUnit: unit,
      ...entry,
    };

    const history = [record, ...(sauna.history ?? [])].slice(0, 100);
    const updated = await this.repo.update({ ...sauna, history });
    this.saunas.update((list) => list.map((s) => (s.id === id ? updated : s)));
  }

  async rename(id: string, name: string): Promise<Sauna> {
    const sauna = this.saunas().find((s) => s.id === id);
    if (!sauna) throw new Error('Sauna not found.');
    return this.updateSauna(id, name, sauna.maxTemp ?? DEFAULT_MAX_TEMP_C);
  }

  /** Smaže saunu včetně jejích rozvrhů a naplánovaných příkazů. */
  async remove(id: string): Promise<void> {
    await this.repo.delete(id);

    for (const schedule of this.schedules().filter((s) => s.saunaId === id)) {
      await this.removeSchedule(schedule.id);
    }
    for (const command of (await this.commandRepo.getAll()).filter((c) => c.saunaId === id)) {
      await this.commandRepo.delete(command.id);
    }

    const rest = this.saunas().filter((s) => s.id !== id);
    this.saunas.set(rest);
    if (this.selectedId() === id) {
      await this.select(rest.length > 0 ? rest[0].id : null);
    }
  }

  async scheduleCommand(
    id: string,
    action: SaunaCommandAction,
    delayMinutes: number,
  ): Promise<SaunaCommand> {
    if (!(delayMinutes > 0)) throw new Error('The delay must be greater than zero.');
    const executeDate = new Date(Date.now() + delayMinutes * 60_000);
    const executeAt = executeDate.toISOString();
    const command = await this.commandRepo.create({ saunaId: id, action, executeAt });

    const timeLabel = `${pad(executeDate.getHours())}:${pad(executeDate.getMinutes())}`;
    const verb = action === 'turnOn' ? 'turn ON' : 'turn OFF';
    await this.appendHistory(id, {
      type: 'schedule',
      message: `Timer scheduled: ${verb} at ${timeLabel}`,
      trigger: 'manual',
      triggerDetail: 'Once timer',
    });

    return command;
  }

  async addSchedule(id: string, days: number[], time: string): Promise<SaunaSchedule> {
    if (days.length === 0) throw new Error('Select at least one day.');
    if (!/^\d{2}:\d{2}$/.test(time)) throw new Error('Select a time.');

    const sortedDays = [...new Set(days)].sort();
    const schedule = await this.scheduleRepo.create({
      saunaId: id,
      days: sortedDays,
      time,
    });
    this.schedules.update((list) => [...list, schedule]);

    const daysLabel =
      sortedDays.length === 7
        ? 'every day'
        : [1, 2, 3, 4, 5, 6, 0]
            .filter((d) => sortedDays.includes(d))
            .map((d) => DAY_NAMES[d])
            .join(', ');

    await this.appendHistory(id, {
      type: 'schedule',
      message: `Weekly scheduler enabled: ${daysLabel} at ${time}`,
      trigger: 'manual',
      triggerDetail: 'Weekly schedule',
    });

    return schedule;
  }

  async removeSchedule(scheduleId: string): Promise<void> {
    await this.scheduleRepo.delete(scheduleId);
    this.schedules.update((list) => list.filter((s) => s.id !== scheduleId));
  }

  exists(name: string, exceptId?: string): boolean {
    const n = name.trim().toLowerCase();
    return this.saunas().some((s) => s.id !== exceptId && s.name.toLowerCase() === n);
  }

  private validateName(name: string, exceptId?: string): string {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Sauna name is required.');
    if (this.exists(trimmed, exceptId)) throw new Error('A sauna with this name already exists.');
    return trimmed;
  }

  private validateMaxTemp(maxTemp: number): number {
    const rounded = Math.round(Number(maxTemp));
    if (!Number.isFinite(rounded) || rounded < 40 || rounded > 120) {
      throw new Error('Max temperature must be between 40 °C and 120 °C.');
    }
    return rounded;
  }
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}