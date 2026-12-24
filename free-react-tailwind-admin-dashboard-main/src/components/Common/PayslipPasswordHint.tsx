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
        <p className="mt-1.5 text-xs text-slate-600">
            {pwd ? (
                <>
                    Payslip PDFs open with this date as the password: <b>{pwd}</b>
                </>
            ) : (
                'Payslip PDFs use this date as their password, day first: 15 Aug 1995 is 15081995. Without a date, they open without a password.'
            )}
        </p>
    );
};
