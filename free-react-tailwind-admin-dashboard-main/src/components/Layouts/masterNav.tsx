import type { TFunction } from 'i18next';
import type { SideNavSection } from '../Common/SideNav';
import IconHome from '../Icon/IconHome';
import IconLockDots from '../Icon/IconLockDots';
import IconServer from '../Icon/IconServer';
import IconSettings from '../Icon/IconSettings';
import IconUsers from '../Icon/IconUsers';
import IconUsersGroup from '../Icon/IconUsersGroup';

export const buildMasterNav = (t: TFunction): SideNavSection[] => [
    {
        title: t('Master console'),
        items: [
            { label: t('Dashboard'), to: '/master/dashboard', end: true, icon: <IconHome /> },
            { label: t('Companies'), to: '/master/company', icon: <IconServer /> },
            { label: t('Employees'), to: '/master/employee', icon: <IconUsers /> },
            { label: t('User management'), to: '/master/user-management', icon: <IconUsersGroup /> },
            { label: t('Administrators'), to: '/master/administration', icon: <IconLockDots /> },
            { label: t('System settings'), to: '/master/system-settings', icon: <IconSettings /> },
        ],
    },
];
