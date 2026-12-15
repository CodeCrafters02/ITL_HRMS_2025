import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { setPageTitle } from '../../store/themeConfigSlice';
import { fetchPayslips, Payslip, downloadPayslip } from '../Payroll/payslipApi';
import IconFile from '../../components/Icon/IconFile';
import IconDownload from '../../components/Icon/IconDownload';
import IconEye from '../../components/Icon/IconEye';
import PageHeader from '../../components/Common/PageHeader';

import Button from '../../components/Common/Button';
import { buttonClasses } from '../../components/Common/Button';
import { authFetch } from '../../utils/authFetch';
const MyPayslips = () => {
    const dispatch = useDispatch();
    useEffect(() => {
        dispatch(setPageTitle('My Payslips'));
    }, [dispatch]);

    const [payslips, setPayslips] = useState<Payslip[]>([]);
    const [dobKnown, setDobKnown] = useState<boolean | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadPayslips();
    }, []);

    const loadPayslips = async () => {
        setLoading(true);
        try {
            authFetch(`${import.meta.env.VITE_API_BASE_URL}/app/user-profile/`)
                .then((r) => (r.ok ? r.json() : null))
                .then((p) => setDobKnown(p ? !!p.date_of_birth : null))
                .catch(() => setDobKnown(null));
            const data = await fetchPayslips({ page_size: 100 });
            const results = Array.isArray(data) ? data : (data.results || []);
            setPayslips(results);
        } catch (error) {
            console.error('Failed to load payslips', error);
        } finally {
            setLoading(false);
        }
    };

    const months = [
        '', 'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];

    return (
        <div className="space-y-6">
            <PageHeader
                title="My Payslips"
                subtitle="View and download your monthly salary statements, tax breakdowns, and compensation documents."
                icon={<IconFile />}
                badge="Payroll & Compensation"
                variant="amber"
            />

            {dobKnown !== null && (dobKnown ? (
                <div className="panel flex items-start gap-3 border border-amber-200 bg-amber-50 py-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                    <span className="font-bold whitespace-nowrap">Password-protected:</span>
                    <span>Your date of birth is on record, so your payslip PDFs open with a password: your date of birth in <b>DDMMYYYY</b> format
                        (day, month, year - e.g. 15 Aug 1995 → <code>15081995</code>).</span>
                </div>
            ) : (
                <div className="panel flex items-start gap-3 border border-gray-200 py-3 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
                    <span className="font-bold whitespace-nowrap">Not protected:</span>
                    <span>Your date of birth is not on record, so your payslip PDFs open without a password. Add it under Account Settings (or ask HR) -
                        payslips published after that are protected with your date of birth in <b>DDMMYYYY</b> format (e.g. 15081995).</span>
                </div>
            ))}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {loading ? (
                    <div className="col-span-full flex items-center justify-center py-20">
                        <span className="animate-spin border-4 border-primary border-l-transparent rounded-full w-12 h-12"></span>
                    </div>
                ) : payslips.length === 0 ? (
                    <div className="col-span-full panel flex flex-col items-center justify-center py-20 text-center opacity-60">
                        <IconFile className="w-16 h-16 mb-4 text-gray-400" />
                        <h3 className="text-xl font-bold">No Payslips Yet</h3>
                        <p className="text-gray-500 mt-2">Your payslips will appear here as soon as payroll publishes them.</p>
                    </div>
                ) : (
                    payslips.map((payslip) => (
                        <div key={payslip.id} className="panel p-0 overflow-hidden hover:shadow-xl transition-shadow duration-300 border border-gray-100 dark:border-gray-800 flex flex-col">
                            <div className="bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-800 dark:to-gray-900 p-5 flex items-center justify-between">
                                <div className="p-3 bg-white dark:bg-gray-700 rounded-xl shadow-sm">
                                    <IconFile className="w-8 h-8 text-brand-600 dark:text-brand-400" />
                                </div>
                                <div className="text-right">
                                    <p className="text-[10px] font-black text-brand-600 dark:text-brand-400 uppercase tracking-widest">{months[payslip.month]}</p>
                                    <p className="text-2xl font-black text-gray-800 dark:text-white">{payslip.year}</p>
                                </div>
                            </div>
                            <div className="p-5 flex-1 flex flex-col justify-between">
                                <div className="mb-4">
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Payslip ID</h4>
                                    <p className="font-mono font-bold text-gray-700 dark:text-gray-300 text-sm">{payslip.payslip_id}</p>
                                </div>
                                <div className="grid grid-cols-2 gap-2 mt-auto">
                                    <a 
                                        href={payslip.file ? (payslip.file.startsWith('http') ? payslip.file : `${import.meta.env.VITE_API_BASE_URL}${payslip.file}`) : '#'} 
                                        target="_blank" 
                                        rel="noreferrer"
                                        className={buttonClasses('outline', 'sm', 'flex items-center justify-center gap-2')}
                                    >
                                        <IconEye className="w-4 h-4" />
                                        View
                                    </a>
                                    <Button size="sm" className="!py-2" 
                                        onClick={() => {
                                            const url = payslip.file ? (payslip.file.startsWith('http') ? payslip.file : `${import.meta.env.VITE_API_BASE_URL}${payslip.file}`) : null;
                                            if (url) downloadPayslip(url);
                                        }}
                                        
                                    >
                                        <IconDownload className="w-4 h-4" />
                                        Download
                                    </Button>
                                </div>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

export default MyPayslips;
