"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type ThemeMode = "day" | "night";

interface ThemeCtx {
  theme: ThemeMode;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeCtx>({
  theme: "day",
  toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>("day");

  useEffect(() => {
    const saved = localStorage.getItem("shoppulse_theme") as ThemeMode | null;
    const initial: ThemeMode = saved === "night" ? "night" : "day";
    setTheme(initial);
    document.documentElement.classList.toggle("dark", initial === "night");
  }, []);

  const toggleTheme = () => {
    const next: ThemeMode = theme === "day" ? "night" : "day";
    setTheme(next);
    localStorage.setItem("shoppulse_theme", next);
    document.documentElement.classList.toggle("dark", next === "night");
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeToggle({ dark = false }: { dark?: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const isNight = theme === "night";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isNight ? "Switch to Day Mode" : "Switch to Night Mode"}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition border ${
        dark
          ? "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
      }`}
    >
      {isNight ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-indigo-600" />}
      <span>{isNight ? "Day" : "Night"}</span>
    </button>
  );
}
