export interface UserProfile {
    id: number;
    username: string;
    email: string;
    role: string;
    company: number | null;
    company_name: string | null;
    first_name: string | null;
    last_name: string | null;
    designation: string | null;
    department_name: string | null;
    employee_id: string | null;
    reporting_manager_name: string | null;
    date_of_joining: string | null;
    mobile: string | null;
    address: string | null;
    location: string | null;
    photo: string | null;
    gender: string | null;
    date_of_birth: string | null;
    guardian_name: string | null;
    guardian_mobile: string | null;
    aadhar_no: string | null;
    pan_no: string | null;
    aadhar_card: string | null;
    pan_card: string | null;
    bank_name: string | null;
    account_no: string | null;
    ifsc_code: string | null;
    payment_method: string | null;
}

/** Sent after a change, so the photo and name in the top bar follow */
export const PROFILE_CHANGED = 'hrms:profile-changed';

/** Contact details, documents and a photo are kept on the employee record. A master belongs to no company and has none. */
export const hasRecord = (u: UserProfile) => !!u.employee_id || (u.role !== 'master' && !!u.company);

/** "123456789012" as "•••• 9012" */
export const last4 = (v?: string | null) => (v ? (v.length > 4 ? `•••• ${v.slice(-4)}` : '••••') : '');
