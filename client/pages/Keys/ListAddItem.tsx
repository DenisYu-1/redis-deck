import { useState } from 'react';
import { FormModal } from '@/components/ui/FormModal';
import { editItem } from '@/services/apiService';
import { useAppStore } from '@/store/useAppStore';

interface Props {
    keyName: string;
    disabled: boolean;
    onAdded: () => void;
}

/** "Add item" button for a list Key: appends at the tail (RPUSH). */
export function ListAddItem({ keyName, disabled, onAdded }: Props) {
    const env = useAppStore((s) => s.currentEnvironment) ?? '';
    const [open, setOpen] = useState(false);
    return (
        <>
            <button
                type="button"
                className="btn xs"
                disabled={disabled}
                title={disabled ? 'This connection is read-only' : undefined}
                onClick={() => setOpen(true)}
            >
                Add item
            </button>
            {open && (
                <FormModal
                    title="Add list item"
                    submitLabel="Add"
                    onClose={() => setOpen(false)}
                    fields={[
                        {
                            name: 'value',
                            label: 'Value',
                            mono: true,
                            multiline: true,
                            hint: 'Appended at the end of the list.'
                        }
                    ]}
                    onSubmit={async ({ value = '' }) => {
                        await editItem(keyName, 'add', { value }, env);
                        onAdded();
                        return undefined;
                    }}
                />
            )}
        </>
    );
}
