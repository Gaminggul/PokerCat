import { noop } from "functional-utilities";
import React, { useEffect, useState } from "react";
import { DarkModeSwitch } from "react-toggle-dark-mode";

function applyTheme(dark: boolean) {
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    root.classList.toggle("light", !dark);
}

const DarkModeToggle: React.FC = () => {
    // Dark ("casino") mode is the default; only an explicit "false" opts out.
    const [isDarkMode, setIsDarkMode] = useState(true);

    useEffect(() => {
        const enabled = localStorage.getItem("darkMode") !== "false";
        setIsDarkMode(enabled);
        applyTheme(enabled);
    }, []);

    const toggleDarkMode = () => {
        const next = !isDarkMode;
        applyTheme(next);
        localStorage.setItem("darkMode", String(next));
        setIsDarkMode(next);
    };

    return (
        <button
            onClick={toggleDarkMode}
            className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-foreground/80 transition hover:bg-white/10"
            aria-label="Toggle dark mode"
        >
            <span className="hidden sm:inline">
                {isDarkMode ? "Dark" : "Light"}
            </span>
            <DarkModeSwitch
                size={22}
                onChange={noop}
                checked={isDarkMode}
                sunColor="#e7b93c"
                moonColor="#e8f0ec"
            />
        </button>
    );
};

export default DarkModeToggle;
