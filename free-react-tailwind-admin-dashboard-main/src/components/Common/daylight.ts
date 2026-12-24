import { useEffect, useState } from 'react';

/** Current time, refreshed on the minute. */
export const useNow = () => {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setTimeout(() => setNow(new Date()), 60_000 - (Date.now() % 60_000) + 50);
        return () => clearTimeout(timer);
    }, [now]);
    return now;
};

/** Light laid over the office photo: clear by day, warm towards sunset, blue at night. */
export const lightAt = (hour: number) => {
    if (hour >= 17 && hour < 19) return 'linear-gradient(to top, rgba(251,146,60,.38), rgba(253,186,116,.16) 60%, transparent)';
    if (hour >= 19 || hour < 6) return 'linear-gradient(to top, rgba(10,28,74,.62), rgba(20,48,110,.5))';
    return '';
};

export const greetingAt = (hour: number) => (hour >= 4 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 17 ? 'Good afternoon' : 'Good evening');
