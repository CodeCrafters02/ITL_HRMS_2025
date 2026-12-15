/** Payslips come from the Payroll system as PDFs protected with the employee's date of birth (DDMMYYYY).
 *  Shown under date-of-birth fields and on My Payslips. */

/** "1995-08-15" -> "15081995" (the payslip PDF password), or '' for an empty / invalid date. */
export const payslipPassword = (dob?: string | null): string => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dob || '');
    return m ? `${m[3]}${m[2]}${m[1]}` : '';
};

/** Small hint for a date-of-birth input: explains the password and shows it for the date entered. */
export const DobPasswordHint = ({ dob }: { dob?: string | null }) => {
    const pwd = payslipPassword(dob);
    return (
        <p className="mt-1 text-xs text-white-dark">
            Also the payslip PDF password, in <b>DDMMYYYY</b> format
            {pwd ? <> - for this date: <code className="font-semibold">{pwd}</code></> : <> (e.g. 15 Aug 1995 → <code>15081995</code>). Without a date of birth, payslips are not password-protected.</>}
        </p>
    );
};
