# Sauna-IoT-Angular-app-Jan
Final project for school project making a mobile app using Angular, TS/JS, Ionic

# Sauna IoT – Aplikace pro ovládání saunového systému

Mobilní, webová a hybridní aplikace vytvořená ve frameworku **Ionic Angular** (Angular 22, TypeScript, Signals) s využitím **Ionic Capacitor 8** a **Firebase Authentication**. Slouží k ovládání, časovému plánování a sledování provozu více saun s ukládáním dat odděleně pro každého přihlášeného uživatele.

## Hlavní funkce

- **Registrace a přihlášení přes Firebase:**
  - Vytvoření účtu a přihlášení pomocí e-mailu a hesla (`Firebase Authentication`).
  - Ochrana stránek pomocí routovacích guardů (`authGuard`, `guestGuard`) a oddělení uložených saun, rozvrhů a historie podle `uid` přihlášeného uživatele.
- **Správa více saun a nastavitelné teplotní maximum:**
  - Přepínání mezi saunami přes výběrový panel v horní liště.
  - Vytvoření nové sauny s vlastním názvem (včetně kontroly duplicit) a **nastavitelným teplotním maximem** v rozsahu $40\text{–}110\,^\circ\text{C}$ (výchozí $65\,^\circ\text{C}$).
  - Možnost upravit název i teplotní limit existující sauny nebo saunu **trvale smazat** (včetně jejích naplánovaných časovačů a rutin).
- **Ovládání teploty a jednotek:**
  - Zapnutí a vypnutí sauny s živým odpočtem doby běhu (`HH:MM:SS`).
  - Sledování skutečné teploty v sauně (`Actual temperature` – včetně simulace ohřevu a chladnutí v lokální datové vrstvě) a nastavení cílové teploty posuvníkem omezeným maximem dané sauny.
  - Přepínání jednotek mezi stupni Celsia ($^\circ\text{C}$) a Fahrenheita ($^\circ\text{F}$) s automatickým přepočtem.
- **Časové plánování a automatizace:**
  - **Once timer (jednorázový časovač):** Otočný kruhový volič pro naplánování zapnutí nebo vypnutí sauny za zvolený počet minut (až 12 hodin).
  - **Weekly scheduler (týdenní rutiny):** Výběr dnů v týdnu a přesného času pro pravidelné automatické zapínání sauny s možností kdykoliv rutinu zastavit.
  - **Auto turn off:** Automatické vypnutí sauny po uplynutí nastavené doby od zapnutí.
- **Historie provozu a filtrování:**
  - Automatické zaznamenávání manuálních akcí i událostí z časovačů (nastavení timeru/plánovače i samotné automatické zapnutí a vypnutí sauny).
  - Filtrování záznamů podle kategorií (**All**, **Power**, **Temp**, **Timer**) a možnost promazání historie.

## Struktura aplikace

Aplikace využívá samostatnou přihlašovací obrazovku (`/login`) a hlavní navigaci rozdělenou do **3 záložek (Tabs)**:

1. **Controls (`/tabs/controls`):** Hlavní ovládací panel vybrané sauny – výběr/správa saun v hlavičce, tlačítko **ON / OFF** se stopkami běhu, nastavení časovače (*Once* / *Weekly*), ukazatel aktuální teploty, slider cílové teploty ($^\circ\text{C}$ / $^\circ\text{F}$) a nastavení *Auto turn off*.
2. **History (`/tabs/history`):** Chronologický přehled událostí vybrané sauny s časovým razítkem, stavem (ON/OFF, cílová teplota), štítky časovačů a filtrem podle typu události.
3. **Info (`/tabs/info`):** Správa přihlášeného účtu (zobrazení e-mailu uživatele a tlačítko **Log out**), popis fungování aplikace, přehled statistik a kontaktní údaje.

## Architektura, bezpečnost a ukládání dat

- **Firebase Authentication:** O bezpečnou registraci, ověřování přihlašovacích údajů a správu uživatelské relace se stará Firebase SDK.
- **Oddělená datová vrstva (Repository pattern):** Komponenty pracují přes abstraktní repozitáře (`SaunaRepository`, `SaunaCommandRepository`, `SaunaScheduleRepository`), takže aplikaci lze snadno přepnout z lokálního úložiště na vzdálené REST API.
- **Lokální úložiště vázané na uživatele:** Data jsou ukládána přes nativní **Capacitor Preferences** (`@capacitor/preferences`) pod klíči oddělenými podle `uid` přihlášeného uživatele.
- **Validace vstupů:** Aplikace kontroluje duplicitní názvy saun, rozsah povolených teplot ($40\text{–}110\,^\circ\text{C}$) i platnost časových plánů.

## Jak projekt spustit na svém zařízení

### Požadavky
- Nainstalovaný **Node.js** (doporučena verze LTS) a **npm**
- **Ionic CLI** (volitelně, lze nainstalovat příkazem `npm install -g @ionic/cli`)
- Vlastní projekt ve **Firebase Console** se zapnutou metodou přihlášení **Email/Password** (*Authentication → Sign-in method*)

### Postup spuštění

1. **Naklonujte repozitář z GitHubu:**
   ```bash
   git clone [https://github.com/Bate12/Sauna-IoT-Angular-app-Jan.git](https://github.com/Bate12/Sauna-IoT-Angular-app-Jan.git)
   cd Sauna-IoT-Angular-app-Jan
   ```

2. **Nainstalujte potřebné balíčky:**
   ```bash
   npm install
   ```

3. **Nastavte konfiguraci Firebase:**
   V souboru `src/environments/environment.ts` (a případně `environment.prod.ts`) doplňte údaje ze svého Firebase projektu:
   ```typescript
   export const environment = {
     production: false,
     firebase: {
       apiKey: 'YOUR_API_KEY',
       authDomain: 'YOUR_PROJECT.firebaseapp.com',
       projectId: 'YOUR_PROJECT',
       storageBucket: 'YOUR_PROJECT.firebasestorage.app',
       messagingSenderId: 'YOUR_SENDER_ID',
       appId: 'YOUR_APP_ID',
     },
   };
   ```

4. **Spusťte aplikaci v prohlížeči (vývojový režim):**
   ```bash
   npm start
   ```
   *(nebo `ionic serve`)* – aplikace se otevře na adrese `http://localhost:4200` (resp. `http://localhost:8100`).

5. *(Volitelné)* **Spuštění na mobilním zařízení přes Ionic Capacitor:**
   ```bash
   npm run build
   npx cap sync
   npx cap open android
   ```