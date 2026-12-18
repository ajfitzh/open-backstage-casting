"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function ParentThemeColorMeta() {
  const pathname = usePathname();

  useEffect(() => {
    function updateThemeColor() {
      if (typeof document === "undefined") return;
      const hasParentSurface = Boolean(
        document.querySelector('[data-theme-surface="parent"]')
      );
      const isParentDark =
        document.documentElement.dataset.parentTheme === "dark";
      const themeColor =
        hasParentSurface && !isParentDark ? "#f8fafc" : "#09090b";

      const metas = document.querySelectorAll('meta[name="theme-color"]');
      metas.forEach((meta) => {
        meta.setAttribute("content", themeColor);
      });
    }

    updateThemeColor();

    const handleThemeChange = () => {
      updateThemeColor();
    };

    window.addEventListener("obc-parent-theme-change", handleThemeChange);

    return () => {
      window.removeEventListener("obc-parent-theme-change", handleThemeChange);
    };
  }, [pathname]);

  return null;
}

export { ParentThemeColorMeta };
