/** Employee payslips. They are made in the Payroll system and delivered to the HRMS through payroll_bridge. */
import axios from 'axios';

const API_URL = `${import.meta.env.VITE_API_BASE_URL}/app/`;

const getHeaders = () => {
    const token = localStorage.getItem('access_token');
    return {
        Authorization: `Bearer ${token}`,
    };
};

export interface Payslip {
    id: number;
    payslip_id: string;
    employee: number;
    employee_name: string;
    employee_id_str: string;
    company: number;
    company_name: string;
    month: number;
    year: number;
    file: string | null;
    status: string;
    created_at: string;
}

export interface PaginatedResponse<T> {
    count: number;
    next: string | null;
    previous: string | null;
    results: T[];
}

export const fetchPayslips = async (params?: any): Promise<PaginatedResponse<Payslip>> => {
    const response = await axios.get(`${API_URL}payslips/`, { headers: getHeaders(), params });
    return response.data;
};

export const downloadPayslip = async (fileUrl: string) => {
    try {
        const response = await fetch(fileUrl);
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', fileUrl.split('/').pop() || 'payslip.pdf');
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
    } catch (error) {
        console.error('Download failed:', error);
        // Fallback to direct link if fetch fails (e.g. CORS)
        window.open(fileUrl, '_blank');
    }
};
