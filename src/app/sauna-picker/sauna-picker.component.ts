import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlertController,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonModal,
  IonRange,
  IonText,
  IonTitle,
  IonToolbar, IonNote } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, checkmark, chevronDown, createOutline, trashOutline } from 'ionicons/icons';
import { Sauna } from '../data/sauna.model';
import { SaunaService } from '../services/sauna.service';

@Component({
  selector: 'app-sauna-picker',
  templateUrl: 'sauna-picker.component.html',
  styleUrls: ['sauna-picker.component.scss'],
  imports: [IonNote, 
    FormsModule,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonModal,
    IonRange,
    IonText,
    IonTitle,
    IonToolbar,
  ],
})
export class SaunaPickerComponent {
  readonly saunaService = inject(SaunaService);
  private readonly alertCtrl = inject(AlertController);

  readonly isSheetOpen = signal(false);
  readonly isFormOpen = signal(false);
  readonly editing = signal<Sauna | null>(null);
  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);

  name = '';
  maxTemp = 65;

  constructor() {
    addIcons({ add, checkmark, chevronDown, createOutline, trashOutline });
  }

  get isDuplicate(): boolean {
    return !!this.name.trim() && this.saunaService.exists(this.name, this.editing()?.id);
  }

  get canSave(): boolean {
    const trimmed = this.name.trim();
    const editing = this.editing();
    if (!trimmed || this.isDuplicate || this.saving()) return false;
    if (!editing) return true;

    const currentMax = editing.maxTemp ?? 65;
    return trimmed !== editing.name || this.maxTemp !== currentMax;
  }

  openSheet(): void {
    this.isSheetOpen.set(true);
  }

  async choose(id: string): Promise<void> {
    this.isSheetOpen.set(false);
    await this.saunaService.select(id);
  }

  openAdd(): void {
    this.openForm(null);
  }

  openEdit(sauna: Sauna): void {
    this.openForm(sauna);
  }

  closeForm(): void {
    this.isFormOpen.set(false);
  }

  async save(): Promise<void> {
    if (!this.canSave) return;
    const editing = this.editing();
    await this.run(() =>
      editing
        ? this.saunaService.updateSauna(editing.id, this.name, this.maxTemp)
        : this.saunaService.add(this.name, this.maxTemp),
    );
  }

  async confirmDelete(target?: Sauna, event?: Event): Promise<void> {
    event?.stopPropagation();
    const sauna = target ?? this.editing();
    if (!sauna) return;

    const alert = await this.alertCtrl.create({
      header: 'Delete sauna?',
      message: `"${sauna.name}" will be permanently deleted.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Delete',
          role: 'destructive',
          handler: () => {
            void this.run(() => this.saunaService.remove(sauna.id));
          },
        },
      ],
    });
    await alert.present();
  }

  private openForm(sauna: Sauna | null): void {
    this.editing.set(sauna);
    this.name = sauna?.name ?? '';
    this.maxTemp = sauna?.maxTemp ?? 65;
    this.formError.set(null);
    this.isSheetOpen.set(false);
    this.isFormOpen.set(true);
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    this.saving.set(true);
    this.formError.set(null);
    try {
      await action();
      this.closeForm();
    } catch (e) {
      this.formError.set(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      this.saving.set(false);
    }
  }
}