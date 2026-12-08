import { Injectable, computed, signal } from '@angular/core';
import { FirebaseError, getApp, getApps, initializeApp } from 'firebase/app';
import {
  User,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly app = getApps().length ? getApp() : initializeApp(environment.firebase);
  private readonly auth = getAuth(this.app);

  readonly user = signal<User | null>(null);
  readonly authReady = signal(false);
  readonly isAuthenticated = computed(() => this.user() !== null);

  private readonly readyPromise: Promise<void>;

  constructor() {
    this.readyPromise = new Promise<void>((resolve) => {
      onAuthStateChanged(this.auth, (firebaseUser) => {
        this.user.set(firebaseUser);
        if (!this.authReady()) {
          this.authReady.set(true);
          resolve();
        }
      });
    });
  }

  /** Počká na prvotní ověření stavu přihlášení při startu aplikace. */
  waitUntilReady(): Promise<void> {
    return this.readyPromise;
  }

  async login(email: string, password: string): Promise<void> {
    try {
      await signInWithEmailAndPassword(this.auth, email.trim(), password);
    } catch (error) {
      throw new Error(this.mapError(error));
    }
  }

  async register(email: string, password: string): Promise<void> {
    try {
      await createUserWithEmailAndPassword(this.auth, email.trim(), password);
    } catch (error) {
      throw new Error(this.mapError(error));
    }
  }

  async logout(): Promise<void> {
    await signOut(this.auth);
  }

  private mapError(error: unknown): string {
    if (error instanceof FirebaseError) {
      switch (error.code) {
        case 'auth/invalid-email':
          return 'Invalid email address format.';
        case 'auth/invalid-credential':
        case 'auth/user-not-found':
        case 'auth/wrong-password':
          return 'Incorrect email or password.';
        case 'auth/email-already-in-use':
          return 'An account with this email already exists.';
        case 'auth/weak-password':
          return 'Password must be at least 6 characters long.';
        case 'auth/too-many-requests':
          return 'Too many attempts. Please try again later.';
        case 'auth/network-request-failed':
          return 'Network error. Check your internet connection.';
      }
    }
    return 'Authentication failed. Please try again.';
  }
}