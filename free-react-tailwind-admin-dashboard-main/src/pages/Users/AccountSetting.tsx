import { ChangeEvent, FormEvent, ReactNode, useState } from 'react';
import { AdminPage, apiRequest, Button, DetailGrid, FilePicker, FormField, formatDate, FormGrid, notifyError, notifySuccess, SectionCard, usePage } from '../../components/Master';
import { Loading, LoadError, useFetch } from '../../components/Performance';
import { DobPasswordHint } from '../../components/Common/PayslipPasswordHint';
import { hasRecord, PROFILE_CHANGED, UserProfile } from './profileData';

type Values = Record<string, string>;
const PUT = '/app/updateusernamepassword/';

const AccountSetting = () => {
    usePage('Account settings');
    const me = useFetch<UserProfile | null>('/app/user-profile/', null);
    if (me.error) return <LoadError message={me.error} onRetry={me.reload} />;
    if (!me.data) return <Loading rows={5} />;
    const user = me.data;
    const saved = () => {
        window.dispatchEvent(new Event(PROFILE_CHANGED));
        me.reload();
    };
    const own = hasRecord(user);
    return (
        <AdminPage description="Each part is saved on its own.">
            <div className="grid items-start gap-4 sm:gap-6 xl:grid-cols-2">
                <Section user={user} onSaved={saved} title="Personal details" done="Personal details saved" keys={['username', 'first_name', 'last_name', ...(own ? ['mobile', 'gender', 'date_of_birth', 'address', 'location'] : [])]}>
                    {(f) => (
                        <>
                            <FormField label="First name" htmlFor="first_name" required>
                                <input {...f('first_name')} className="form-input" required maxLength={100} autoComplete="given-name" />
                            </FormField>
                            <FormField label="Last name" htmlFor="last_name">
                                <input {...f('last_name')} className="form-input" maxLength={100} autoComplete="family-name" />
                            </FormField>
                            <FormField label="Username" htmlFor="username" required hint="You can sign in with it.">
                                <input {...f('username')} className="form-input" required maxLength={150} autoComplete="username" />
                            </FormField>
                            <FormField label="Email" htmlFor="email" hint={own ? 'Only HR can change this.' : 'This cannot be changed here.'}>
                                <input id="email" type="email" value={user.email} disabled className="form-input" />
                            </FormField>
                            {own && (
                                <>
                                    <FormField label="Mobile" htmlFor="mobile">
                                        <input {...f('mobile')} type="tel" className="form-input" maxLength={14} autoComplete="tel-national" />
                                    </FormField>
                                    <FormField label="Gender" htmlFor="gender">
                                        <select {...f('gender')} className="form-select">
                                            {!user.gender && <option value="">Choose</option>}
                                            <option value="male">Male</option>
                                            <option value="female">Female</option>
                                            <option value="other">Other</option>
                                        </select>
                                    </FormField>
                                    <div className="sm:col-span-2">
                                        <FormField label="Date of birth" htmlFor="date_of_birth">
                                            <input {...f('date_of_birth')} type="date" className="form-input" required={!!user.date_of_birth} autoComplete="bday" />
                                        </FormField>
                                        <DobPasswordHint dob={f('date_of_birth').value} />
                                    </div>
                                    <FormField label="Permanent address" htmlFor="address" wide>
                                        <textarea {...f('address')} className="form-textarea min-h-[72px]" maxLength={255} />
                                    </FormField>
                                    <FormField label="Current address" htmlFor="location" wide>
                                        <textarea {...f('location')} className="form-textarea min-h-[72px]" maxLength={255} />
                                    </FormField>
                                </>
                            )}
                        </>
                    )}
                </Section>

                <div className="space-y-4 sm:space-y-6">
                    <Password username={user.username} />
                    {own && (
                        <SectionCard title="Employment" description="HR keeps these up to date. Ask them if something is wrong.">
                            <DetailGrid
                                items={[
                                    ['Employee ID', user.employee_id],
                                    ['Joined on', formatDate(user.date_of_joining)],
                                    ['Department', user.department_name],
                                    ['Designation', user.designation],
                                    ['Reports to', user.reporting_manager_name || 'Nobody'],
                                ]}
                            />
                        </SectionCard>
                    )}
                </div>

                {own && (
                    <>
                        <Section user={user} onSaved={saved} title="Identity and family" done="Identity and family details saved" keys={['aadhar_no', 'pan_no', 'guardian_name', 'guardian_mobile']}>
                            {(f) => (
                                <>
                                    <FormField label="Aadhaar number" htmlFor="aadhar_no" hint="12 digits">
                                        <input {...f('aadhar_no')} className="form-input" inputMode="numeric" maxLength={14} autoComplete="off" />
                                    </FormField>
                                    <FormField label="PAN" htmlFor="pan_no" hint="Like ABCDE1234F">
                                        <input {...f('pan_no')} className="form-input uppercase" maxLength={10} autoComplete="off" />
                                    </FormField>
                                    <FormField label="Guardian name" htmlFor="guardian_name">
                                        <input {...f('guardian_name')} className="form-input" maxLength={100} autoComplete="off" />
                                    </FormField>
                                    <FormField label="Guardian mobile" htmlFor="guardian_mobile">
                                        <input {...f('guardian_mobile')} type="tel" className="form-input" maxLength={16} autoComplete="off" />
                                    </FormField>
                                </>
                            )}
                        </Section>
                        <Section user={user} onSaved={saved} title="Bank account" done="Bank account saved" keys={['bank_name', 'account_no', 'ifsc_code', 'payment_method']}>
                            {(f) => (
                                <>
                                    <FormField label="Bank" htmlFor="bank_name">
                                        <input {...f('bank_name')} className="form-input" maxLength={50} autoComplete="off" />
                                    </FormField>
                                    <FormField label="Account number" htmlFor="account_no">
                                        <input {...f('account_no')} className="form-input" inputMode="numeric" maxLength={24} autoComplete="off" />
                                    </FormField>
                                    <FormField label="IFSC code" htmlFor="ifsc_code" hint="Like HDFC0001234">
                                        <input {...f('ifsc_code')} className="form-input uppercase" maxLength={11} autoComplete="off" />
                                    </FormField>
                                    <FormField label="Salary is paid by" htmlFor="payment_method">
                                        <select {...f('payment_method')} className="form-select">
                                            <option value="">Not chosen</option>
                                            <option value="bank">Bank transfer</option>
                                            <option value="cash">Cash</option>
                                        </select>
                                    </FormField>
                                </>
                            )}
                        </Section>
                        <Files user={user} onSaved={saved} />
                    </>
                )}
            </div>
        </AdminPage>
    );
};

type Field = (name: string) => { id: string; name: string; value: string; onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void };

/** One card with its own save button. Only what was changed is sent. */
const Section = ({ user, keys, title, done, onSaved, children }: { user: UserProfile; keys: string[]; title: string; done: string; onSaved: () => void; children: (f: Field) => ReactNode }) => {
    const [edits, setEdits] = useState<Values>({});
    const [saving, setSaving] = useState(false);
    const stored = (k: string) => String((user as any)[k] ?? '');
    const changed = Object.fromEntries(keys.filter((k) => k in edits && edits[k].trim() !== stored(k)).map((k) => [k, edits[k].trim()]));
    const dirty = Object.keys(changed).length > 0;
    const save = async (e: FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            await apiRequest(PUT, { method: 'PUT', body: changed });
            notifySuccess(done);
            onSaved();
        } catch (err: any) {
            notifyError(err.message, `${title} not saved`);
        } finally {
            setSaving(false);
        }
    };
    return (
        <SectionCard title={title}>
            <form onSubmit={save}>
                <FormGrid>{children((name) => ({ id: name, name, value: edits[name] ?? stored(name), onChange: (e) => setEdits((v) => ({ ...v, [name]: e.target.value })) }))}</FormGrid>
                <Buttons dirty={dirty} saving={saving} onUndo={() => setEdits({})} />
            </form>
        </SectionCard>
    );
};

const Buttons = ({ dirty, saving, onUndo, label = 'Save changes' }: { dirty: boolean; saving: boolean; onUndo: () => void; label?: string }) => (
    <div className="mt-5 flex flex-wrap gap-2.5 max-sm:[&>button]:flex-1">
        <Button type="submit" loading={saving} disabled={!dirty}>
            {label}
        </Button>
        {dirty && !saving && (
            <Button variant="ghost" onClick={onUndo}>
                Undo
            </Button>
        )}
    </div>
);

const Files = ({ user, onSaved }: { user: UserProfile; onSaved: () => void }) => {
    const none = { photo: null, aadhar_card: null, pan_card: null } as Record<string, File | null>;
    const [files, setFiles] = useState(none);
    const [saving, setSaving] = useState(false);
    const save = async (e: FormEvent) => {
        e.preventDefault();
        const body = new FormData();
        Object.entries(files).forEach(([k, f]) => f && body.append(k, f));
        setSaving(true);
        try {
            await apiRequest(PUT, { method: 'PUT', body });
            notifySuccess('Files saved');
            setFiles(none);
            onSaved();
        } catch (err: any) {
            notifyError(err.message, 'The files were not saved');
        } finally {
            setSaving(false);
        }
    };
    const card = (key: 'aadhar_card' | 'pan_card', label: string) => (
        <FormField label={label} htmlFor={key}>
            <FilePicker id={key} accept=".pdf,.png,.jpg,.jpeg" file={files[key]} onPick={(f) => setFiles((v) => ({ ...v, [key]: f }))} hint={user[key] ? 'Saved. Choose a file to replace it.' : 'PDF, PNG or JPG'} />
            {user[key] && (
                <a href={user[key]!} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-[44px] items-center text-[13px] font-bold text-brand hover:underline">
                    Open the saved file
                </a>
            )}
        </FormField>
    );
    return (
        <SectionCard title="Photo and documents" className="xl:col-span-2">
            <form onSubmit={save}>
                <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
                    <FormField label="Photo" htmlFor="photo">
                        <FilePicker id="photo" accept=".png,.jpg,.jpeg,.webp" file={files.photo} onPick={(photo) => setFiles((v) => ({ ...v, photo }))} currentImage={user.photo} hint="PNG, JPG or WebP, up to 5 MB" />
                    </FormField>
                    {card('aadhar_card', 'Aadhaar card')}
                    {card('pan_card', 'PAN card')}
                </div>
                <Buttons dirty={Object.values(files).some(Boolean)} saving={saving} onUndo={() => setFiles(none)} label="Save files" />
            </form>
        </SectionCard>
    );
};

const Password = ({ username }: { username: string }) => {
    const empty = { current_password: '', new_password: '', confirm: '' };
    const [form, setForm] = useState(empty);
    const [show, setShow] = useState(false);
    const [saving, setSaving] = useState(false);
    const mismatch = !!form.confirm && form.confirm !== form.new_password;
    const save = async (e: FormEvent) => {
        e.preventDefault();
        if (form.confirm !== form.new_password) return;
        setSaving(true);
        try {
            await apiRequest(PUT, { method: 'PUT', body: { new_password: form.new_password, current_password: form.current_password } });
            notifySuccess('Password changed');
            setForm(empty);
        } catch (err: any) {
            notifyError(err.message, 'The password was not changed');
        } finally {
            setSaving(false);
        }
    };
    const field = (name: keyof typeof empty, autoComplete: string) => ({
        id: name,
        type: show ? 'text' : 'password',
        value: form[name],
        autoComplete,
        className: 'form-input',
        onChange: (e: ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [name]: e.target.value })),
    });
    return (
        <SectionCard title="Password">
            <form onSubmit={save}>
                <input type="text" autoComplete="username" value={username} readOnly hidden />
                <FormGrid>
                    <FormField label="Current password" htmlFor="current_password" wide hint="Leave it empty if you have only signed in with Microsoft so far.">
                        <input {...field('current_password', 'current-password')} />
                    </FormField>
                    <FormField label="New password" htmlFor="new_password" required hint="At least 8 characters, not only numbers.">
                        <input {...field('new_password', 'new-password')} required minLength={8} />
                    </FormField>
                    <FormField label="Repeat new password" htmlFor="confirm" required>
                        <input {...field('confirm', 'new-password')} required aria-invalid={mismatch} aria-describedby="confirm-error" />
                        <p id="confirm-error" aria-live="polite" className="mt-1.5 text-xs font-semibold text-rose-700">
                            {mismatch ? 'The two passwords are different.' : ''}
                        </p>
                    </FormField>
                </FormGrid>
                <label className="mb-0 mt-1 inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
                    <input type="checkbox" className="form-checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
                    Show passwords
                </label>
                <Buttons dirty={!!form.new_password && !!form.confirm && !mismatch} saving={saving} onUndo={() => setForm(empty)} label="Change password" />
            </form>
        </SectionCard>
    );
};

export default AccountSetting;
