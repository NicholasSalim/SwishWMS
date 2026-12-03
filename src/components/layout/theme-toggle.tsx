"use client";

import { Moon, Sun } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { theme, toggleTheme, messages } = useAppPreferences();
  const isDark = theme === "dark";

  return (
    <Button
      variant="outline"
      size="icon"
      onClick={toggleTheme}
      aria-label={
        isDark
          ? messages.common.enableLightMode
          : messages.common.enableDarkMode
      }
      title={
        isDark ? messages.common.lightModeTitle : messages.common.darkModeTitle
      }
      className="h-9 w-9 bg-card"
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
