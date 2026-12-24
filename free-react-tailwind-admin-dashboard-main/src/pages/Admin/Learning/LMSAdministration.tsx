import { AdminPage, usePage } from '../../../components/Master';
import CertificateSignature from './CertificateSignature';
import CourseCategory from './CourseCategory';

const LMSAdministration = () => {
    usePage('Learning setup');
    return (
        <AdminPage description="Course categories and the signature on certificates.">
            <CourseCategory />
            <CertificateSignature />
        </AdminPage>
    );
};

export default LMSAdministration;
