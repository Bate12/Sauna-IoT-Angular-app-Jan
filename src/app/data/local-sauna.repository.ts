import { Injectable, inject } from '@angular/core';
import { DataStorage } from './data-storage';
import { NewSauna, Sauna } from './sauna.model';
import { SaunaRepository } from './sauna.repository';

const SAUNAS_KEY = 'saunas';

/*
 * Simulace skutečné teploty (currentTemp). Ve verzi s backendem ji posílá čidlo v sauně;
 * tady ji „vyrábí“ lokální repository místo backendu.
 *  - nová sauna má pokojovou teplotu (ROOM_TEMP_C)
 *  - zapnutá sauna se ohřívá až na target temperature
 *  - vypnutá sauna chladne zpět na pokojovou teplotu
 * Rychlosti jsou zrychlené, aby bylo změnu vidět hned (23 → 65 °C zhruba za 1,5 minuty).
 */
const ROOM_TEMP_C = 23;
const HEAT_RATE_C_PER_SEC = 0.5;
const COOL_RATE_C_PER_SEC = 0.25;

/** Jak je sauna uložená lokálně: navíc čas, ke kterému platí uložená currentTemp. */
interface StoredSauna extends Sauna {
  tempUpdatedAt?: string;
}

/** Verze 1: sauny se ukládají lokálně v zařízení přes DataStorage. */
@Injectable()
export class LocalSaunaRepository extends SaunaRepository {
  private readonly storage = inject(DataStorage);

  async getAll(): Promise<Sauna[]> {
    const now = Date.now();
    return (await this.load()).map((s) => toSauna(s, now));
  }

  async create(data: NewSauna): Promise<Sauna> {
    const now = new Date().toISOString();
    const sauna: StoredSauna = {
      id: crypto.randomUUID(),
      createdAt: now,
      currentTemp: ROOM_TEMP_C,
      tempUpdatedAt: now,
      ...data,
    };
    await this.saveAll([...(await this.load()), sauna]);
    return toSauna(sauna, Date.parse(now));
  }

  /**
   * Uloží změny sauny. currentTemp si repository určuje samo (jako backend):
   * dopočítá ji k „teď“ podle předchozího stavu a od teď simuluje podle nového stavu.
   */
  async update(sauna: Sauna): Promise<Sauna> {
    const now = Date.now();
    const stored = await this.load();
    const previous = stored.find((s) => s.id === sauna.id);

    const next: StoredSauna = {
      ...sauna,
      currentTemp: previous ? simulateTemp(previous, now) : ROOM_TEMP_C,
      tempUpdatedAt: new Date(now).toISOString(),
    };
    await this.saveAll(stored.map((s) => (s.id === sauna.id ? next : s)));
    return toSauna(next, now);
  }

  async delete(id: string): Promise<void> {
    await this.saveAll((await this.load()).filter((s) => s.id !== id));
  }

  private async load(): Promise<StoredSauna[]> {
    return (await this.storage.get<StoredSauna[]>(SAUNAS_KEY)) ?? [];
  }

  private saveAll(saunas: StoredSauna[]): Promise<void> {
    return this.storage.set(SAUNAS_KEY, saunas);
  }
}

/** Převede uloženou saunu na model pro aplikaci – s teplotou dopočítanou k času `now`. */
function toSauna(stored: StoredSauna, now: number): Sauna {
  const sauna: StoredSauna = { ...stored, currentTemp: simulateTemp(stored, now) };
  delete sauna.tempUpdatedAt; // interní údaj simulace, do aplikace nepatří
  return sauna;
}

/** Teplota sauny ve °C v čase `now`: od uložené hodnoty se posouvá k cíli danou rychlostí. */
function simulateTemp(sauna: StoredSauna, now: number): number {
  const start = sauna.currentTemp ?? ROOM_TEMP_C;
  // Sauny uložené před simulací nemají čas – zapnutá se ohřívá od svého zapnutí.
  const since = sauna.tempUpdatedAt ?? (sauna.power === 'on' ? sauna.turnedOnAt : null);
  if (!since) return start;

  const seconds = Math.max(0, (now - Date.parse(since)) / 1000);
  // Kamna umí jen topit: když je target pod pokojovou teplotou, zůstane sauna na pokojové.
  const goal =
    sauna.power === 'on' ? Math.max(targetCelsius(sauna), ROOM_TEMP_C) : ROOM_TEMP_C;

  if (goal > start) return Math.min(goal, start + HEAT_RATE_C_PER_SEC * seconds);
  return Math.max(goal, start - COOL_RATE_C_PER_SEC * seconds);
}

/** Target temperature ve °C (target je uložená v jednotce, kterou si uživatel zvolil). */
function targetCelsius(sauna: Sauna): number {
  const unit = sauna.tempUnit ?? 'c';
  const target = sauna.targetTemp ?? (unit === 'c' ? 40 : 104);
  return unit === 'f' ? ((target - 32) * 5) / 9 : target;
}
