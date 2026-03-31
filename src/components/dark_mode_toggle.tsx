import { Button } from "@nextui-org/react";
import { noop } from "functional-utilities";
import React, { useEffect, useState } from "react";
import { DarkModeSwitch } from "react-toggle-dark-mode";

const DarkModeToggle: React.FC = () => {
    const [isDarkMode, setIsDarkMode] = useState(false);

    useEffect(() => {
        const stored = localStorage.getItem("darkMode");
        const enabled = stored === "true";
        setIsDarkMode(enabled);
        document.documentElement.classList.toggle("dark", enabled);
    }, []);

    const toggleDarkMode = () => {
        const next = !isDarkMode;
        document.documentElement.classList.toggle("dark", next);
        localStorage.setItem("darkMode", String(next));
        setIsDarkMode(next);
    };

    return (
        <Button
            className="flex w-fit self-center rounded-md"
            color="secondary"
            onClick={toggleDarkMode}
            variant="shadow"
        >
            <p className="text-sm">
                Turn on {isDarkMode ? "light" : "dark"} mode
            </p>
            <DarkModeSwitch
                size={40}
                onChange={noop}
                checked={isDarkMode}
                sunColor="#ffe666"
            />
        </Button>
    );
};

export default DarkModeToggle;
