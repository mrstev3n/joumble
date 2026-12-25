import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
type Locale = "fr" | "en";
const Context = createContext<{
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (fr: string, en: string) => string;
}>({ locale: "fr", setLocale: () => {}, t: (fr) => fr });
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, update] = useState<Locale>(
    localStorage.getItem("joumble_locale") === "en" ? "en" : "fr",
  );
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = (l: Locale) => {
    update(l);
    localStorage.setItem("joumble_locale", l);
    document.documentElement.lang = l;
  };
  return (
    <Context.Provider
      value={{ locale, setLocale, t: (fr, en) => (locale === "fr" ? fr : en) }}
    >
      {children}
    </Context.Provider>
  );
}
export const useLocale = () => useContext(Context);
