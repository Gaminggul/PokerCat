import { useCallback, useState } from "react";

export function useRerender(): () => void {
    const [, setCount] = useState(0);
    // Memoized so the returned function is referentially stable across
    // renders - callers can safely list it in a dependency array.
    return useCallback(() => setCount((count) => count + 1), []);
}
