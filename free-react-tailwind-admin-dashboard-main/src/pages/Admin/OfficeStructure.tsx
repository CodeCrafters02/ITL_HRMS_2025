import { LayoutEditor } from './LayoutEditor';

const OfficeStructure = () => <LayoutEditor pageTitle="Office structure" description="Draw each floor so employees can pick a seat on the map." kinds={['seat', 'zone', 'label', 'door']} />;

export default OfficeStructure;
