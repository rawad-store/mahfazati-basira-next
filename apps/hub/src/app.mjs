// Hub App — Modern Arabic Fintech Launcher (Zero innerHTML, strict CSP safe)
import { CryptoVault, IndexedDBVaultStore, IndexedDBSessionCache, isBiometricAvailable, isBiometricEnabled, createTabSync } from '../../../packages/crypto-vault/src/index.mjs';
import { APP_VERSION } from '../../../packages/ui-kit/src/version.mjs';
import { el, svgIcon, initTheme, attachThemeToggle, renderBottomNav } from '../../../packages/ui-kit/src/ui.mjs';

initTheme();
attachThemeToggle(document.getElementById('themeBtn'));
document.getElementById('brandIcon').appendChild(svgIcon('shield', 'svg-icon'));
renderBottomNav('hub');

const store = new IndexedDBVaultStore();
const sessionCache = new IndexedDBSessionCache();
const vault = new CryptoVault(store, { sessionCache });

const grid = document.getElementById('launcherGrid');
const apps = [
  {
    href: '../mahfazati/index.html',
    icon: 'wallet',
    cls: 'li-emerald',
    title: 'محفظتي',
    desc: 'إجمالي الثروة، الذهب، الدولار، الزكاة والمطابقة اليومية'
  },
  {
    href: '../basira/index.html',
    icon: 'chart',
    cls: 'li-indigo',
    title: 'بصيرة',
    desc: 'تحليل محفظة البورصة، توزيع الأسهم، التركّز وتدفقات السوق'
  },
  {
    href: '../daily/index.html',
    icon: 'spark',
    cls: 'li-gold',
    title: 'المستشار اليومي',
    desc: 'ملخصات وتنبيهات الذكاء الاصطناعي ومراقبة حداثة المزامنة'
  }
];

for (const app of apps) {
  const card = el('a', 'launcher-card');
  card.href = app.href;
  const iconBox = el('div', `launcher-icon ${app.cls}`);
  iconBox.appendChild(svgIcon(app.icon, 'svg-icon-lg'));
  const body = el('div', 'launcher-body');
  body.append(el('h2', 'launcher-title', app.title), el('p', 'launcher-desc', app.desc));
  card.append(iconBox, body, el('span', 'launcher-arrow', '‹'));
  grid.appendChild(card);
}

(async () => {
  const vaultChip = document.getElementById('vaultChip');
  const bioChip = document.getElementById('bioChip');
  const chipsWrap = document.querySelector('#hubHero .hero-chips');
  if (chipsWrap && !document.getElementById('hubVerChip')) {
    const verChip = el('span', 'hero-chip mb-ver-pill', APP_VERSION);
    verChip.id = 'hubVerChip';
    chipsWrap.appendChild(verChip);
  }
  try {
    const hasV = await vault.hasVault();
    const active = hasV ? await vault.tryRestoreSession() : null;
    vaultChip.textContent = !hasV ? 'لا توجد خزنة بعد' : (active ? 'الخزنة مفتوحة ✓' : 'الخزنة جاهزة ومقفلة');
    vaultChip.className = hasV ? 'hero-chip hero-chip-ok' : 'hero-chip hero-chip-gold';
  } catch {
    vaultChip.textContent = 'تخزين محلي';
  }

  try {
    const avail = await isBiometricAvailable();
    const enabled = avail ? await isBiometricEnabled(store) : false;
    if (enabled) {
      bioChip.textContent = 'البصمة مفعّلة ✓';
      bioChip.className = 'hero-chip hero-chip-ok';
    } else if (avail) {
      bioChip.textContent = 'البصمة متاحة للتفعيل';
      bioChip.className = 'hero-chip hero-chip-gold';
    } else {
      bioChip.textContent = 'قفل بكلمة مرور';
      bioChip.className = 'hero-chip';
    }
  } catch {
    bioChip.textContent = 'قفل بكلمة مرور';
  }
})();

createTabSync({
  onEvent: async (ev) => {
    if (ev.type === 'vault-locked') {
      await vault.lock();
      const vc = document.getElementById('vaultChip');
      if (vc) { vc.textContent = 'الخزنة جاهزة ومقفلة'; vc.className = 'hero-chip hero-chip-ok'; }
    }
  }
});
