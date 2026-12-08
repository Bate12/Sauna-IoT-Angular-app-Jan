import { Injectable, inject } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { AuthService } from '../services/auth.service';
import { DataStorage } from './data-storage';

@Injectable()
export class PreferencesDataStorage extends DataStorage {
  private readonly auth = inject(AuthService);

  private scopedKey(key: string): string {
    const uid = this.auth.user()?.uid;
    return uid ? `${uid}:${key}` : key;
  }

  async get<T>(key: string): Promise<T | null> {
    const { value } = await Preferences.get({ key: this.scopedKey(key) });
    if (value === null) return null;
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }

  async set<T>(key: string, value: T): Promise<void> {
    await Preferences.set({ key: this.scopedKey(key), value: JSON.stringify(value) });
  }
}