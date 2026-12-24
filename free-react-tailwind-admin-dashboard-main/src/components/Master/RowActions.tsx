import { ReactNode } from 'react';
import IconPencil from '../Icon/IconPencil';
import IconTrashLines from '../Icon/IconTrashLines';
import Button from './Button';
import { IconButton } from './Bits';
import { MasterModal, ModalBody, ModalFooter } from './Modal';

export const EditDelete = ({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) => (
    <div className="flex justify-end">
        <IconButton label={`Edit ${name}`} onClick={onEdit}>
            <IconPencil />
        </IconButton>
        <IconButton label={`Delete ${name}`} tone="danger" onClick={onDelete}>
            <IconTrashLines />
        </IconButton>
    </div>
);

/** Approve and reject buttons for a row that waits for a decision */
export const Decide = ({ busy, onApprove, onReject, approve = 'Approve', reject = 'Reject' }: { busy?: boolean; onApprove: () => void; onReject: () => void; approve?: string; reject?: string }) => (
    <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline-danger" disabled={busy} onClick={onReject}>
            {reject}
        </Button>
        <Button size="sm" loading={busy} onClick={onApprove}>
            {approve}
        </Button>
    </div>
);

interface FormModalProps {
    open: boolean;
    onClose: () => void;
    title: string;
    description?: string;
    icon?: ReactNode;
    size?: 'md' | 'lg' | 'xl';
    saving?: boolean;
    submitLabel: string;
    onSubmit: () => void;
    children: ReactNode;
}

/** Dialog holding one form with Cancel and Save always in view */
export const FormModal = ({ open, onClose, title, description, icon, size = 'md', saving, submitLabel, onSubmit, children }: FormModalProps) => (
    <MasterModal open={open} onClose={onClose} title={title} description={description} icon={icon} size={size}>
        <form
            onSubmit={(e) => {
                e.preventDefault();
                onSubmit();
            }}
        >
            <ModalBody>{children}</ModalBody>
            <ModalFooter>
                <Button variant="secondary" onClick={onClose}>
                    Cancel
                </Button>
                <Button type="submit" loading={saving}>
                    {submitLabel}
                </Button>
            </ModalFooter>
        </form>
    </MasterModal>
);
