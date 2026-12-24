// Private files (Aadhaar / PAN cards, payslips, photos, attachments...) are served from the API at /files/<token>/<name>
// and open only for a signed-in user who may see them. So that the address bar never shows that API address - nothing a
// user could copy and pass on - links to such files are opened here instead: the file is downloaded with the user's
// login and shown from a private blob: address that only works inside this browser tab.

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const rawOpen = window.open.bind(window);

const isPrivateFile = (href: string | URL | undefined | null): href is string | URL => {
    if (!href) return false;
    try {
        const url = new URL(String(href), window.location.href);
        return url.origin === new URL(API_BASE_URL).origin && url.pathname.startsWith('/files/');
    } catch {
        return false;
    }
};

const fileName = (href: string) => {
    try {
        return decodeURIComponent(new URL(href).pathname.split('/').pop() || 'document');
    } catch {
        return 'document';
    }
};

const fetchFile = async (href: string): Promise<Blob> => {
    const token = localStorage.getItem('access_token');
    const res = await fetch(href, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) {
        throw new Error(res.status === 403 ? 'You do not have access to this file.' : 'This file could not be opened. Please sign in again and retry.');
    }
    return res.blob();
};

const showLoading = (win: Window) => {
    try {
        win.document.title = 'Opening file…';
        win.document.body.innerHTML =
            '<p style="font:15px system-ui;color:#475569;margin:3rem auto;max-width:28rem;text-align:center">Opening file…</p>';
    } catch {
        /* the new tab may not be scriptable; it still receives the file */
    }
};

/** Opens a private file in a new tab from a blob: address. */
export const openPrivateFile = async (href: string | URL) => {
    const target = String(href);
    const win = rawOpen('', '_blank'); // opened now, inside the click, so popup blockers allow it
    if (win) showLoading(win);
    try {
        const blob = await fetchFile(target);
        const url = URL.createObjectURL(blob);
        if (win) win.location.href = url;
        else window.location.assign(url);
        setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
    } catch (err) {
        win?.close();
        window.alert(err instanceof Error ? err.message : 'This file could not be opened.');
    }
};

/** Saves a private file under its own name. */
export const downloadPrivateFile = async (href: string | URL, name?: string) => {
    try {
        const blob = await fetchFile(String(href));
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name || fileName(String(href));
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
        window.alert(err instanceof Error ? err.message : 'This file could not be downloaded.');
    }
};

/**
 * Pictures load with a cookie. Where the browser blocks it (inside Microsoft Teams, Safari), the picture fails;
 * it is then fetched with the login itself. Pages only hear about the failure when that does not work either.
 */
const retryPictureWithLogin = (event: Event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    const href = img.currentSrc || img.src;
    if (!isPrivateFile(href) || img.dataset.retried === href) return;
    event.stopImmediatePropagation();
    img.dataset.retried = href;
    fetchFile(href)
        .then((blob) => {
            if (img.src !== href) return;
            const url = URL.createObjectURL(blob);
            img.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
            img.src = url;
        })
        .catch(() => img.dispatchEvent(new Event('error')));
};

let installed = false;

/** Routes every link and window.open() to a private file through openPrivateFile / downloadPrivateFile. */
export const installSecureFileLinks = () => {
    if (installed) return;
    installed = true;

    document.addEventListener('error', retryPictureWithLogin, true);

    document.addEventListener(
        'click',
        (event) => {
            if (event.defaultPrevented || event.button !== 0) return;
            const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
            if (!anchor || !isPrivateFile(anchor.href)) return;
            event.preventDefault();
            if (anchor.hasAttribute('download')) downloadPrivateFile(anchor.href, anchor.getAttribute('download') || undefined);
            else openPrivateFile(anchor.href);
        },
        true,
    );

    // Middle-click / ctrl-click would open the API address directly: open it the same private way.
    document.addEventListener(
        'auxclick',
        (event) => {
            const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
            if (!anchor || !isPrivateFile(anchor.href) || event.button !== 1) return;
            event.preventDefault();
            openPrivateFile(anchor.href);
        },
        true,
    );

    window.open = ((url?: string | URL, target?: string, features?: string) => {
        if (isPrivateFile(url)) {
            openPrivateFile(url);
            return null;
        }
        return rawOpen(url, target, features);
    }) as typeof window.open;
};
