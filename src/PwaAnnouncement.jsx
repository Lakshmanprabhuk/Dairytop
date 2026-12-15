import React, { useEffect, useRef, useState } from 'react';
import './pwa-announcement.css';

const INSTALLED_KEY = 'dairy-dmis:pwa-announcement:installed';
const SNOOZE_KEY = 'dairy-dmis:pwa-announcement:snooze-until';
const LEGACY_KEY = 'dairy-dmis:pwa-announcement:v1:dismissed';
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const rememberInstalled = () => { try { localStorage.setItem(INSTALLED_KEY, '1'); localStorage.removeItem(SNOOZE_KEY); } catch { /* current visit still closes */ } };
const snooze = () => { try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + MONTH_MS)); } catch { /* current visit still closes */ } };
const colors = ['#2da9ff', '#8edaff', '#d5f6ff', '#3975e6', '#126193', '#f4fcff'];
const pieces = Array.from({length: 36}, (_, i) => ({
  '--x': (5 + (i * 37) % 91) + '%',
  '--rise': (110 + (i * 23) % 137) + 'px',
  '--drift': (((i * 43) % 97) - 48) + 'px',
  '--spin': (((i * 131) % 750) - 375) + 'deg',
  '--delay': ((i * 97) % 1500) + 'ms',
  '--width': (5 + (i % 5)) + 'px',
  '--color': colors[i % colors.length],
}));
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const dismissed = () => {
  try {
    if (localStorage.getItem(INSTALLED_KEY) === '1') return true;
    if (localStorage.getItem(LEGACY_KEY) === '1') {
      snooze();
      localStorage.removeItem(LEGACY_KEY);
    }
    return Number(localStorage.getItem(SNOOZE_KEY)) > Date.now();
  } catch { return false; }
};
const getDevice = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop';
const LANGUAGE_KEY = 'dairytop_lang';
const activeLanguage = () => { try { return localStorage.getItem(LANGUAGE_KEY) === 'nl' ? 'nl' : 'en'; } catch { return 'en'; } };
const copy = {
  en: {
    tag: 'NEW · INSTALL ON YOUR DEVICE',
    title: 'DairyTop DMIS is now available as an app',
    body: 'Open DMIS from your home screen or desktop, like any other app. Prefer the browser? That still works.',
    install: 'Install DMIS', help: 'How to install', notNow: 'Not now', close: 'Close install announcement', device: 'Choose your device',
    fallback: 'No install option? You can keep using DMIS in this browser.',
    guide: {
      ios: { name: 'iPhone / iPad', heading: 'Install from Safari', steps: ['Open DMIS in Safari.', 'Tap Share, then Add to Home Screen.', 'Turn on Open as Web App if shown, then tap Add.'] },
      android: { name: 'Android', heading: 'Install from Chrome', steps: ['Open DMIS in Chrome and tap the three-dot menu.', 'Choose Install app or Add to Home screen.', 'Confirm to add DairyTop DMIS to your home screen.'] },
      desktop: { name: 'Desktop', heading: 'Install on your computer', steps: ['In Edge or Chrome, look for the install icon in the address bar.', 'If you don’t see it, open the browser menu and look for Install or Apps.', 'Confirm Install to add DairyTop DMIS to your desktop.', 'Safari on Mac: File → Add to Dock.'] },
    },
  },
  nl: {
    tag: 'NIEUW · INSTALLEER OP JE APPARAAT',
    title: 'DairyTop DMIS is nu beschikbaar als app',
    body: 'Open DMIS vanaf je beginscherm of bureaublad, net als elke andere app. Gebruik je liever de browser? Dat kan nog steeds.',
    install: 'DMIS installeren', help: 'Hoe installeer ik DMIS?', notNow: 'Niet nu', close: 'Installatiemelding sluiten', device: 'Kies je apparaat',
    fallback: 'Geen installatieoptie? Je kunt DMIS gewoon in deze browser blijven gebruiken.',
    guide: {
      ios: { name: 'iPhone / iPad', heading: 'Installeren vanuit Safari', steps: ['Open DMIS in Safari.', 'Tik op Deel en kies Zet op beginscherm.', 'Schakel Open als webapp in als die optie verschijnt en tik op Voeg toe.'] },
      android: { name: 'Android', heading: 'Installeren vanuit Chrome', steps: ['Open DMIS in Chrome en tik op het menu met drie puntjes.', 'Kies App installeren of Toevoegen aan startscherm.', 'Bevestig om DairyTop DMIS aan je startscherm toe te voegen.'] },
      desktop: { name: 'Computer', heading: 'Installeren op je computer', steps: ['Zoek in Edge of Chrome het installatiepictogram in de adresbalk.', 'Zie je het niet? Open het browsermenu en zoek naar Installeren of Apps.', 'Bevestig de installatie om DairyTop DMIS op je bureaublad te zetten.', 'Safari op de Mac: Archief → Voeg toe aan Dock.'] },
    },
  },
};
let pending;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  pending = event;
  window.dispatchEvent(new Event('dmis-install-available'));
});
window.addEventListener('appinstalled', () => { pending = undefined; rememberInstalled(); });

export default function PwaAnnouncement() {
  const dialog = useRef(null);
  const heading = useRef(null);
  const guideTitle = useRef(null);
  const priorFocus = useRef(null);
  const [lang, setLang] = useState(activeLanguage);
  const t = copy[lang];
  const guide = t.guide;
  const [hidden, setHidden] = useState(() => standalone() || dismissed());
  const [celebrating, setCelebrating] = useState(() => !hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [native, setNative] = useState(() => Boolean(pending));
  const [help, setHelp] = useState(false);
  const [platform] = useState(getDevice);
  const [device, setDevice] = useState(platform);
  useEffect(() => { if (standalone()) rememberInstalled(); }, []);
  useEffect(() => {
    if (hidden || !dialog.current) return;
    const el = dialog.current;
    priorFocus.current = document.activeElement;
    el.showModal();
    heading.current?.focus();
    return () => { if (el.open) el.close(); };
  }, [hidden]);
  useEffect(() => { if (help) guideTitle.current?.focus(); }, [help]);
  const close = () => {
    setCelebrating(false);
    dialog.current?.close();
    setHidden(true);
    requestAnimationFrame(() => {
      const target = document.getElementById('login-username') || priorFocus.current;
      if (target?.isConnected) target.focus({ preventScroll: true });
    });
  };
  const dismiss = () => { snooze(); close(); };
  const openHelp = id => { setCelebrating(false); setDevice(id); setHelp(true); };
  const changeLanguage = value => {
    setLang(value);
    try { localStorage.setItem(LANGUAGE_KEY, value); } catch { /* current visit still changes */ }
    window.dispatchEvent(new CustomEvent('dmis-language-request', { detail: value }));
  };
  useEffect(() => {
    const available = () => setNative(Boolean(pending));
    const done = () => close();
    window.addEventListener('dmis-install-available', available);
    window.addEventListener('appinstalled', done);
    const languageChanged = (event) => {
      if (event.type === 'dmis-language-changed') setLang(event.detail === 'nl' ? 'nl' : 'en');
      else if (event.key === LANGUAGE_KEY || event.key === null) setLang(activeLanguage());
    };
    window.addEventListener('dmis-language-changed', languageChanged);
    window.addEventListener('storage', languageChanged);
    available();
    return () => {
      window.removeEventListener('dmis-install-available', available);
      window.removeEventListener('appinstalled', done);
      window.removeEventListener('dmis-language-changed', languageChanged);
      window.removeEventListener('storage', languageChanged);
    };
  }, []);
  const install = async () => {
    if (platform === 'ios' || !pending) { openHelp(platform); return; }
    setCelebrating(false);
    const event = pending;
    pending = undefined;
    setNative(false);
    heading.current?.focus();
    try {
      await event.prompt();
      if ((await event.userChoice).outcome === 'accepted') { rememberInstalled(); close(); }
    } catch { openHelp(platform); }
  };
  if (hidden) return null;
  return <dialog ref={dialog} className="dmis-install no-tr" lang={lang} aria-labelledby="dmis-install-title" aria-describedby="dmis-install-description" aria-modal="true"
    onCancel={event => { event.preventDefault(); dismiss(); }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const items = [...dialog.current.querySelectorAll('button:not(:disabled)')].filter(button => !button.closest('[hidden]'));
      if (!items.length) return;
      const index = items.indexOf(document.activeElement);
      if (index < 0 || (!event.shiftKey && index === items.length - 1) || (event.shiftKey && index === 0)) {
        event.preventDefault();
        items[event.shiftKey ? items.length - 1 : 0].focus();
      }
    }}>
    {celebrating && <span className="dmis-install__confetti" aria-hidden="true">
      {pieces.map((style, i) => <i key={i} style={style} />)}
    </span>}
    <div className="dmis-install__notice">
      <div className="dmis-install__languages" role="group" aria-label="Language / Taal">
        {['en', 'nl'].map(value => <button key={value} type="button" aria-pressed={lang === value} onClick={() => changeLanguage(value)}>{value.toUpperCase()}</button>)}
      </div>
      <div className="dmis-install__icon"><img alt="DairyTop" src={import.meta.env.BASE_URL + 'dmis-icon-192.png'} /></div>
      <div className="dmis-install__copy">
        <span className="dmis-install__tag">{t.tag}</span>
        <h2 ref={heading} tabIndex={-1} id="dmis-install-title">{t.title}</h2>
        <p id="dmis-install-description">{t.body}</p>
      </div>
      <div className="dmis-install__actions">
        {(native || platform === 'ios') && <button type="button" className="dmis-install__cta" aria-expanded={platform === 'ios' ? help : undefined} onClick={install}>{t.install}</button>}
        {platform !== 'ios' && <button type="button" className={native ? 'dmis-install__continue' : 'dmis-install__cta'} aria-expanded={help} aria-controls="dmis-install-help"
          onClick={() => { setCelebrating(false); setHelp(open => !open); }}>{t.help}</button>}
        <button type="button" className="dmis-install__continue" onClick={dismiss}>{t.notNow}</button>
      </div>
      <button type="button" className="dmis-install__close" aria-label={t.close} onClick={dismiss}>×</button>
    </div>
    <div className="dmis-install__help" id="dmis-install-help" hidden={!help}>
      <div className="dmis-install__devices" aria-label={t.device}>
        {Object.entries(guide).map(([id, item]) => <button key={id} type="button" aria-pressed={device === id} onClick={() => setDevice(id)}>{item.name}</button>)}
      </div>
      <strong ref={guideTitle} tabIndex={-1}>{guide[device].heading}</strong>
      <ol>{guide[device].steps.map(step => <li key={step}>{step}</li>)}</ol>
      <p>{t.fallback}</p>
    </div>
  </dialog>;
}

