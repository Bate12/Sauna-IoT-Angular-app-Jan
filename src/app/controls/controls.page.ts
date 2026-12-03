import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonModal,
  IonRadio,
  IonRadioGroup,
  IonText,
  IonTitle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { power, timerOutline } from 'ionicons/icons';
import { SaunaPickerComponent } from '../sauna-picker/sauna-picker.component';
import { SaunaService } from '../services/sauna.service';
import { TimeDialComponent } from '../time-dial/time-dial.component';
import { SaunaCommandAction } from '../data/sauna-command.model';

@Component({
  selector: 'app-controls',
  templateUrl: 'controls.page.html',
  styleUrls: ['controls.page.scss'],
  imports: [
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonModal,
    IonRadio,
    IonRadioGroup,
    IonText,
    IonTitle,
    IonToolbar,
    SaunaPickerComponent,
    TimeDialComponent,
  ],
})
export class ControlsPage {
  readonly saunaService = inject(SaunaService);
  private readonly toastCtrl = inject(ToastController);

  readonly sauna = this.saunaService.selected;
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  /** Aktuální čas, tiká každou sekundu → přepočítá timer. */
  private readonly now = signal(Date.now());

  /** Jak dlouho je sauna zapnutá, ve formátu HH:MM:SS. */
  readonly elapsed = computed(() => {
    const turnedOnAt = this.sauna()?.turnedOnAt;
    if (!turnedOnAt) return '00:00:00';
    const seconds = Math.max(0, Math.floor((this.now() - Date.parse(turnedOnAt)) / 1000));
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
  });

  // --- Timer (otočný volič + volba zapnout / vypnout) ---
  readonly isTimerOpen = signal(false);
  readonly scheduling = signal(false);
  readonly timerError = signal<string | null>(null);
  /** Za kolik minut se má příkaz provést. */
  readonly delay = signal(30);
  /** Co se má v daný čas stát – při otevření se předvybere opak aktuálního stavu. */
  readonly action = signal<SaunaCommandAction>('turnOn');

  readonly canSchedule = computed(() => this.delay() > 0 && !this.scheduling());

  /** Kdy se příkaz provede (HH:MM) – pro náhled ve formuláři. */
  readonly executeAtLabel = computed(() =>
    this.formatTime(new Date(this.now() + this.delay() * 60_000)),
  );

  constructor() {
    addIcons({ power, timerOutline });
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  async toggle(): Promise<void> {
    const sauna = this.sauna();
    if (!sauna || this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    try {
      await this.saunaService.setPower(sauna.id, !sauna.isOn);
      this.now.set(Date.now());
    } catch (e) {
      console.error(e);
      this.error.set(sauna.isOn ? 'Failed to turn the sauna off.' : 'Failed to turn the sauna on.');
    } finally {
      this.busy.set(false);
    }
  }

  openTimer(): void {
    this.delay.set(30);
    this.action.set(this.sauna()?.isOn ? 'turnOff' : 'turnOn');
    this.timerError.set(null);
    this.isTimerOpen.set(true);
  }

  closeTimer(): void {
    this.isTimerOpen.set(false);
  }

  async schedule(): Promise<void> {
    const sauna = this.sauna();
    if (!sauna || !this.canSchedule()) return;

    this.scheduling.set(true);
    this.timerError.set(null);
    try {
      const command = await this.saunaService.scheduleCommand(
        sauna.id,
        this.action(),
        this.delay(),
      );
      this.closeTimer();
      const verb = command.action === 'turnOn' ? 'turn on' : 'turn off';
      const toast = await this.toastCtrl.create({
        message: `${sauna.name} will ${verb} at ${this.formatTime(new Date(command.executeAt))}.`,
        duration: 3000,
        position: 'top',
      });
      await toast.present();
    } catch (e) {
      this.timerError.set(e instanceof Error ? e.message : 'Failed to set the timer.');
    } finally {
      this.scheduling.set(false);
    }
  }

  private formatTime(date: Date): string {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}
