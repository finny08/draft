// Theme palettes. A small set of calm, low-glare palettes: warm paper and dusk
// (in the spirit of the Claude app), a neutral graphite (in the spirit of T3
// Code), sepia for long sessions, and true black for OLED screens.
//
// Tokens:
//   bg      writing surface            side    sidebar / side panel
//   raised  menus, popovers, palette   hover   row hover fill
//   active  selected row fill          text / text2 / text3  three text strengths
//   line    hairlines                  line2   stronger borders, inputs
//   accent  links, focus rings         mark    ==highlight== fill
export const THEMES = {
  paper: {
    label: 'Paper', dark: false,
    bg: '#faf9f5', side: '#f3f1ea', raised: '#ffffff', hover: '#eae7de', active: '#e4e0d5',
    text: '#2b2a26', text2: '#5f5d55', text3: '#857f74', line: '#e6e2d8', line2: '#d3cec2',
    accent: '#b85a36', selection: '#f0d3c2', mark: '#f8e3a3',
  },
  sepia: {
    label: 'Sepia', dark: false,
    bg: '#f6efdf', side: '#ede4cf', raised: '#fbf7ec', hover: '#e5dac2', active: '#ded1b6',
    text: '#3a2f22', text2: '#66573f', text3: '#85765d', line: '#e2d6bc', line2: '#cdbd9b',
    accent: '#9c5430', selection: '#e9caa8', mark: '#f1d98a',
  },
  dusk: {
    label: 'Dusk', dark: true,
    bg: '#262624', side: '#1f1e1d', raised: '#30302e', hover: '#2e2e2b', active: '#363632',
    text: '#dedbd2', text2: '#aeaba1', text3: '#85827a', line: '#363531', line2: '#4a4944',
    accent: '#e08a68', selection: '#5a3e32', mark: '#6b5a2a',
  },
  graphite: {
    label: 'Graphite', dark: true,
    bg: '#161616', side: '#101010', raised: '#1e1e1e', hover: '#1f1f1f', active: '#272727',
    text: '#dcdcd8', text2: '#a3a3a0', text3: '#757572', line: '#232323', line2: '#353535',
    accent: '#9db7f5', selection: '#2c3a5c', mark: '#5c5226',
  },
  midnight: {
    label: 'Midnight', dark: true,
    bg: '#000000', side: '#000000', raised: '#121212', hover: '#141414', active: '#1b1b1b',
    text: '#cbcbc6', text2: '#9a9a96', text3: '#6b6b68', line: '#1a1a1a', line2: '#2c2c2c',
    accent: '#9db7f5', selection: '#26324f', mark: '#4f4620',
  },
};

// Older Quire theme ids map onto the new set.
const LEGACY = { light: 'paper', dark: 'dusk', ultraDark: 'graphite' };

export function resolveTheme(id) {
  const key = LEGACY[id] || id;
  if (key === 'system' || !THEMES[key]) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dusk' : 'paper';
  }
  return key;
}

export function applyTheme(id) {
  const key = resolveTheme(id);
  const t = THEMES[key];
  const root = document.documentElement;
  for (const [k, v] of Object.entries(t)) {
    if (k === 'label' || k === 'dark') continue;
    root.style.setProperty(`--${k}`, v);
  }
  root.dataset.theme = key;
  root.dataset.mode = t.dark ? 'dark' : 'light';
  window.api?.setNativeTheme(t.dark ? 'dark' : 'light', t.bg).catch(() => {});
}

export const EDITOR_FONTS = [
  { id: 'Literata', stack: "'Literata', Georgia, serif" },
  { id: 'Newsreader', stack: "'Newsreader', Georgia, serif" },
  { id: 'EB Garamond', stack: "'EB Garamond', Garamond, serif" },
  { id: 'Lora', stack: "'Lora', Georgia, serif" },
  { id: 'Crimson Pro', stack: "'Crimson Pro', Georgia, serif" },
  { id: 'Charter', stack: "Charter, 'Bitstream Charter', Georgia, serif" },
  { id: 'New York', stack: "ui-serif, 'New York', Georgia, serif" },
  { id: 'SF Pro', stack: "-apple-system, BlinkMacSystemFont, 'Inter', system-ui, sans-serif" },
  { id: 'Inter', stack: "'Inter', system-ui, sans-serif" },
  { id: 'Atkinson Hyperlegible', stack: "'Atkinson Hyperlegible', system-ui, sans-serif" },
  { id: 'Courier Prime', stack: "'Courier Prime', 'Courier New', monospace" },
  { id: 'Roboto Mono', stack: "'Roboto Mono', ui-monospace, monospace" },
];
export const fontStack = (id) => (EDITOR_FONTS.find((f) => f.id === id) || EDITOR_FONTS[0]).stack;
