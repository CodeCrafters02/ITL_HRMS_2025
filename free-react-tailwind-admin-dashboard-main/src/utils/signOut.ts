import Swal from 'sweetalert2';
import { confirmDanger } from '../components/Master/api';
import { clearAllSessionData } from './sessionManager';

/** Asks for confirmation, then clears the session. Resolves to true when the user was signed out. */
export const confirmSignOut = async (): Promise<boolean> => {
    const isMaster = localStorage.getItem('user_role') === 'master';
    const text = 'You will need to sign in again to continue.';
    const result = isMaster ? { isConfirmed: await confirmDanger('Sign out?', text, 'Sign out') } : await Swal.fire({
        icon: 'question',
        title: 'Sign out?',
        text,
        showCancelButton: true,
        confirmButtonText: 'Sign out',
        cancelButtonText: 'Cancel',
        reverseButtons: true,
        customClass: { popup: 'sweet-alerts' },
        padding: '2em',
    });
    if (!result.isConfirmed) return false;
    clearAllSessionData();
    try {
        localStorage.removeItem('company_theme_vars');
        localStorage.removeItem('company_name');
    } catch {
        /* storage unavailable */
    }
    return true;
};
