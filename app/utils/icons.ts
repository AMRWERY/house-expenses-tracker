/**
 * Every icon in the app is a file in public/svg. An icon's name (what categories store in the database, and what <app-icon name="...">
 * takes) maps to its file name there, without ".svg". The files are full-colour, so they keep their own colours in both themes.
 * Missing ones come from icones.js.org (the "with icons Soft 3D" set); save a new one as public/svg/<name>-icon.svg and add it here.
 */
export const ICONS = {
  // categories (keys match CategoryKey)
  groceries: "groceries-icon",
  bills: "bills-icon",
  transport: "transport-icon",
  health: "health-icon",
  education: "education-icon",
  fun: "fun-icon",
  other: "other-icon",
  savings: "savings-icon",

  // ui
  paperclip: "paperclip-icon",
  alert: "alert-icon",
  bell: "bell-icon",
  repeat: "repeat-icon",
  trendUp: "trendUp-icon",
  search: "search-icon",
  sliders: "filters-icon",
  copy: "copy-icon",
  download: "download-icon",
  upload: "upload-icon",
  plus: "plus-icon",
  user: "user-icon",
  home: "home-icon",
  compare: "analytics-icon",
  arrowUp: "arrowUp-icon",
  arrowDown: "arrowDown-icon",
  x: "x-icon",
  calendar: "calendar-icon",
  settings: "settings-icon",
  chevronRight: "chevronRight-icon",
  chevronLeft: "chevronLeft-icon",
  chevronDown: "chevronDown-icon",
  arrowRight: "arrowRight-icon",
  arrowLeft: "arrowLeft-icon",
  eye: "eye-icon",
  eyeOff: "eyeOff-icon",
  wallet: "wallet-icon",

  // category management + extra category icons
  tag: "tag-icon",
  pencil: "pencil-icon",
  camera: "camera-icon",
  trash: "trash-icon",
  check: "check-icon",
  gift: "gift-icon",
  coffee: "coffee-icon",
  shirt: "shirt-icon",
  plane: "plane-icon",
  cart: "cart-icon",
  phone: "phone-icon",
  sun: "sun-icon",
  moon: "moon-icon",
  play: "play-icon",
  pause: "pause-icon",
} as const

export type IconName = keyof typeof ICONS
