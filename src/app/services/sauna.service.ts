import { Injectable, computed, inject, signal } from '@angular/core';
import { DataStorage } from '../data/data-storage';
import { Sauna, SaunaHistoryRecord } from '../data/sauna.model';
import { SaunaRepository } from '../data/sauna.repository';
import { SaunaCommand, SaunaCommandAction } from '../data/sauna-command.model';
import { SaunaCommandRepository } from '../data/sauna-command.repository';
import { SaunaSchedule } from '../data/sauna-schedule.model';
import { SaunaScheduleRepository } from '../data/sauna-schedule.repository';

/** Vybraná sauna je nastavení zařízení – zůstává lokální i ve verzi s backendem. */
const SELECTED_KEY = 'selected_sauna_id';
const DEFAULT_SAUNA_NAME = 'My sauna';

/** Stav saun pro UI. Data čte a ukládá výhradně přes SaunaRepository. */
@Injectable({ providedIn: 'root' })
export class SaunaService {
  private readonly repo = inject(SaunaRepository);
  private readonly commandRepo = inject(SaunaCommandRepository);
  private readonly scheduleRepo = inject(SaunaScheduleRepository);
  private readonly storage = inject(DataStorage);

  readonly saunas = signal<Sauna[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly selected = computed(() => this.saunas().find((s) => s.id === this.selectedId()));
  /** Vždy musí existovat alespoň jedna sauna. */
  readonly canDelete = computed(() => this.saunas().length > 1);

  /** Pravidelná zapnutí všech saun; UI používá jen ta pro vybranou saunu. */
  private readonly schedules = signal<SaunaSchedule[]>([]);
  readonly selectedSchedules = computed(() =>
    this.schedules().filter((s) => s.saunaId === this.selectedId()),
  );

  /** Běží právě tick? (ať se akce nespouštějí dvakrát přes sebe) */
  private ticking = false;
  /** Rutiny už spuštěné v danou minutu ("id@YYYY-MM-DD HH:MM"), ať se nespustí znovu. */
  private readonly firedSchedules = new Set<string>();

  constructor() {
    this.load().catch((e) => console.error('Failed to load saunas.', e));
    // Každé 2 s: načte aktuální teploty z repository (v1 simulace, v2 backend/čidlo)
    // a provede vše naplánované – auto turn off, Once timery a Weekly rutiny.
    setInterval(() => this.tick(), 2000);
  }

  private async tick(): Promise<void> {
    if (this.ticking || this.saunas().length === 0) return;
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

  /** Převezme z repository jen currentTemp – ostatní stav spravuje aplikace sama. */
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

  /** Kdy se sauna sama vypne (ms od epochy); null, když se automaticky nevypíná. */
  autoOffAt(sauna: Sauna): number | null {
    if (sauna.power !== 'on' || !sauna.turnedOnAt || !sauna.autoOffMinutes) return null;
    return Date.parse(sauna.turnedOnAt) + sauna.autoOffMinutes * 60_000;
  }

  /** Vypne sauny, kterým vypršel auto turn off (i ty, kterým vypršel, když aplikace neběžela). */
  private async runAutoOff(): Promise<void> {
    const now = Date.now();
    for (const sauna of this.saunas()) {
      const offAt = this.autoOffAt(sauna);
      if (offAt !== null && offAt <= now) {
        await this.updateControls(sauna.id, { power: 'off' });
      }
    }
  }

  /** Provede Once timery, jejichž čas nastal, a smaže je. */
  private async runDueCommands(): Promise<void> {
    const now = Date.now();
    const due = (await this.commandRepo.getAll()).filter((c) => Date.parse(c.executeAt) <= now);
    for (const command of due) {
      // Nejdřív smazat – i příkaz smazané sauny, ať se nezkouší pořád dokola.
      await this.commandRepo.delete(command.id);
      if (this.saunas().some((s) => s.id === command.saunaId)) {
        await this.updateControls(command.saunaId, {
          power: command.action === 'turnOn' ? 'on' : 'off',
        });
      }
    }
  }

  /** Zapne sauny, jejichž Weekly rutina má dnes a právě teď (HH:MM) naplánované zapnutí. */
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
        await this.updateControls(schedule.saunaId, { power: 'on' });
      }
    }
  }

  private async load(): Promise<void> {
    let saunas = await this.repo.getAll();
    if (saunas.length === 0) {
      saunas = [await this.repo.create({ name: DEFAULT_SAUNA_NAME })];
    }
    this.saunas.set(saunas);
    this.schedules.set(await this.scheduleRepo.getAll());

    const savedId = await this.storage.get<string>(SELECTED_KEY);
    this.selectedId.set(saunas.some((s) => s.id === savedId) ? savedId : saunas[0].id);
  }

  async select(id: string): Promise<void> {
    this.selectedId.set(id);
    await this.storage.set(SELECTED_KEY, id);
  }

  /** Vytvoří novou saunu a rovnou ji vybere. Při chybě vyhodí výjimku (zobrazí ji formulář). */
  async add(name: string): Promise<Sauna> {
    const trimmed = this.validateName(name);
    const sauna = await this.repo.create({ name: trimmed });
    this.saunas.update((list) => [...list, sauna]);
    await this.select(sauna.id);
    return sauna;
  }

  /** Aktualizuje stav ovládání sauny a zapíše změnu do její historie přes SaunaRepository. */
  async updateControls(
    id: string,
    changes: Partial<Pick<Sauna, 'power' | 'tempUnit' | 'targetTemp' | 'autoOffMinutes'>>,
  ): Promise<Sauna> {
    const sauna = this.saunas().find((s) => s.id === id);
    if (!sauna) throw new Error('Sauna not found.');

    const nextPower = changes.power ?? sauna.power ?? 'off';
    const nextUnit = changes.tempUnit ?? sauna.tempUnit ?? 'c';
    const nextTemp = changes.targetTemp ?? sauna.targetTemp ?? (nextUnit === 'c' ? 40 : 104);

    const record = this.createHistoryRecord(sauna, {
      power: nextPower,
      tempUnit: nextUnit,
      targetTemp: nextTemp,
    });

    const history = record
      ? [record, ...(sauna.history ?? [])].slice(0, 100)
      : (sauna.history ?? []);

    // Čas zapnutí pro timer na Controls: nastaví se při zapnutí, smaže při vypnutí.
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

  /** Vymaže historii vybrané sauny přes SaunaRepository. */
  async clearHistory(id: string): Promise<void> {
    const sauna = this.saunas().find((s) => s.id === id);
    if (!sauna) throw new Error('Sauna not found.');

    const updated = await this.repo.update({ ...sauna, history: [] });
    this.saunas.update((list) => list.map((s) => (s.id === id ? updated : s)));
  }

  private createHistoryRecord(
    previous: Sauna,
    current: { power: 'on' | 'off'; tempUnit: 'c' | 'f'; targetTemp: number },
  ): SaunaHistoryRecord | null {
    const prevPower = previous.power ?? 'off';
    const prevUnit = previous.tempUnit ?? 'c';
    const prevTemp = previous.targetTemp ?? (prevUnit === 'c' ? 40 : 104);
    const unitLabel = current.tempUnit === 'c' ? '°C' : '°F';

    let type: SaunaHistoryRecord['type'] | null = null;
    let message = '';

    if (current.power !== prevPower) {
      type = 'power';
      message = current.power === 'on' ? 'Sauna turned ON' : 'Sauna turned OFF';
    } else if (current.tempUnit !== prevUnit) {
      type = 'unit';
      message = `Unit switched to ${unitLabel} (${current.targetTemp} ${unitLabel})`;
    } else if (current.targetTemp !== prevTemp) {
      type = 'temperature';
      message = `Target temperature set to ${current.targetTemp} ${unitLabel}`;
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
    };
  }

  /** Přejmenuje saunu. */
  async rename(id: string, name: string): Promise<Sauna> {
    const sauna = this.saunas().find((s) => s.id === id);
    if (!sauna) throw new Error('Sauna not found.');

    const updated = await this.repo.update({ ...sauna, name: this.validateName(name, id) });
    this.saunas.update((list) => list.map((s) => (s.id === id ? updated : s)));
    return updated;
  }

  /** Smaže saunu. Poslední saunu smazat nejde; pokud byla vybraná, vybere se jiná. */
  async remove(id: string): Promise<void> {
    if (!this.canDelete()) throw new Error('At least one sauna must exist.');

    await this.repo.delete(id);
    // Rutiny smazané sauny už nemají smysl.
    for (const schedule of this.schedules().filter((s) => s.saunaId === id)) {
      await this.removeSchedule(schedule.id);
    }
    const rest = this.saunas().filter((s) => s.id !== id);
    this.saunas.set(rest);
    if (this.selectedId() === id) await this.select(rest[0].id);
  }

  /** Naplánuje zapnutí / vypnutí sauny za `delayMinutes` minut. */
  async scheduleCommand(
    id: string,
    action: SaunaCommandAction,
    delayMinutes: number,
  ): Promise<SaunaCommand> {
    if (!(delayMinutes > 0)) throw new Error('The delay must be greater than zero.');
    const executeAt = new Date(Date.now() + delayMinutes * 60_000).toISOString();
    return this.commandRepo.create({ saunaId: id, action, executeAt });
  }

  /** Přidá pravidelné zapnutí sauny ve vybrané dny v daný čas ("HH:MM"). */
  async addSchedule(id: string, days: number[], time: string): Promise<SaunaSchedule> {
    if (days.length === 0) throw new Error('Select at least one day.');
    if (!/^\d{2}:\d{2}$/.test(time)) throw new Error('Select a time.');

    const schedule = await this.scheduleRepo.create({
      saunaId: id,
      days: [...new Set(days)].sort(),
      time,
    });
    this.schedules.update((list) => [...list, schedule]);
    return schedule;
  }

  async removeSchedule(scheduleId: string): Promise<void> {
    await this.scheduleRepo.delete(scheduleId);
    this.schedules.update((list) => list.filter((s) => s.id !== scheduleId));
  }

  /** Je název už použitý? `exceptId` = sauna, kterou právě přejmenováváme. */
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
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
