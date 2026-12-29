// Hub App — Modern Arabic Fintech Launcher (Zero innerHTML, strict CSP safe)
import { CryptoVault, IndexedDBVaultStore, isBiometricAvailable, isBiometricEnabled } from '../../../packages/crypto-vault/src/index.mjs';
import { el, svgIcon, initTheme, attachThemeToggle, renderBottomNav } from '../../../packages/ui-kit/src/ui.mjs';

initTheme();
attachThemeToggle(document.getElementById('themeBtn'));
document.getElementById('brandIcon').appendChild(svgIcon('shield', 'svg-icon'));
renderBottomNav('hub');

const store = new IndexedDBVaultStore();
const vault = new CryptoVault(store);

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
  try {
    const hasV = await vault.hasVault();
    vaultChip.textContent = hasV ? 'الخزنة جاهزة ومقفلة' : 'لا توجد خزنة بعد';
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
