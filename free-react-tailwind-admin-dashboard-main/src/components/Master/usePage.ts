import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { setPageTitle } from '../../store/themeConfigSlice';

/** Sets the browser tab title */
export const usePage = (title: string) => {
    const dispatch = useDispatch();
    useEffect(() => {
        dispatch(setPageTitle(title));
    }, [dispatch, title]);
};
