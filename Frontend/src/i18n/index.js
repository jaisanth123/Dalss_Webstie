import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './en.json'
import ta from './ta.json'

export const LANG_KEY = 'dalss.lang'

const saved = localStorage.getItem(LANG_KEY)

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ta: { translation: ta } },
  lng: saved === 'ta' || saved === 'en' ? saved : 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnObjects: false,
})

const applyHtmlLang = (lng) => {
  document.documentElement.lang = lng
}
applyHtmlLang(i18n.language)
i18n.on('languageChanged', (lng) => {
  applyHtmlLang(lng)
  localStorage.setItem(LANG_KEY, lng)
})

/** Pick the right bilingual name for the current language */
export const pickName = (name, lng = i18n.language) => {
  if (!name) return ''
  if (typeof name === 'string') return name
  return (lng === 'ta' ? name.ta : name.en) || name.en || name.ta || ''
}

export default i18n
